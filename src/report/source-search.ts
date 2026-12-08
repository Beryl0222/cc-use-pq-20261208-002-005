import type {Analysis,Document,Fragment} from '../core/model.js';
import {fragment} from '../core/input.js';
import {body,digest,int,list,need,options,order,ref,shape,unique} from '../core/value.js';
import {folded} from '../language/segments.js';

function mapped(input:string,normalized:boolean){
  const tokens:string[]=[];
  const coords:number[]=[];
  let priorSpace=false;
  for (let p=0;p<input.length;p++){
    const c=normalized?folded(input[p]).toLowerCase():input[p];
    if (normalized&&/\s/.test(c)){
      if (!priorSpace){
        tokens.push(' ');
        coords.push(p);
      }
      priorSpace=true;
      continue;
    }
    priorSpace=false;
    for (const letter of c.split('')){
      tokens.push(letter);
      coords.push(p);
    }
  }
  return {string:tokens.join(''),coords};
}

function find(doc:Document,term:string,normalized:boolean,limit:number){
  const source=mapped(doc.body,normalized);
  const needle=mapped(term,normalized).string;
  const found:Fragment[]=[];
  for (let from=0;from<source.string.length&&found.length<limit;){
    const at=source.string.indexOf(needle,from);
    if (at<0) break;
    found.push(fragment(doc,source.coords[at],source.coords[at+needle.length-1]+1));
    from=at+1;
  }
  return found;
}

function around(doc:Document,located:Fragment,radius:number){
  return fragment(doc,Math.max(0,located.start-radius),Math.min(doc.body.length,located.end+radius));
}
function associations(data:Analysis,doc:Document,span:Fragment){
  return data.facts.filter(row=>row.document===doc.id&&row.source.start<span.end&&span.start<row.source.end)
    .map(row=>({id:row.id,entity:row.entity,action:row.action,stance:row.stance}));
}
export function search(data:Analysis,raw:unknown){
  const v=shape(raw,['terms'],['scope','normalization','radius','limit']);
  const terms=unique(list(v.terms,1,10,x=>body(x,'检索词',100).trim()),v=>v);
  const scope=options(v.scope??'active',['active','all'],'查找范围');
  const mode=options(v.normalization??'exact',['exact','spacing'],'文字查找规则');
  const max=int(v.limit??20,1,100,'每文档条数');
  const radius=int(v.radius??0,0,300,'上下文');
  const active=new Set(data.active);
  const documents=data.book.documents.filter(row=>scope==='all'||active.has(row.id));
  const matches=documents.flatMap(doc=>{
    const selected=terms.flatMap(term=>find(doc,term,mode==='spacing',max).map(at=>({term,at})))
      .sort((a,b)=>a.at.start-b.at.start||order(a.term,b.term)).slice(0,max);
    return selected.length?[{
      document:doc.id,version:doc.version,digest:digest(doc.body),active:active.has(doc.id),
      matches:selected.map(row=>({...row,context:around(doc,row.at,radius),links:associations(data,doc,row.at)}))
    }]:[];
  });
  return {source:data.evidence,scope,mode,matches};
}

export function trace(data:Analysis,raw:unknown){
  const q=shape(raw,['document'],['offset','radius']);
  const key=ref(q.document,'文档');
  const doc=data.book.documents.find(row=>row.id===key);
  need(doc,'document','指定资料不存在');
  const offset=q.offset===undefined?null:int(q.offset,0,doc.body.length-1,'文字位置');
  const margin=int(q.radius??24,0,300,'上下文');
  const factList=data.facts.filter(row=>row.document===key&&
    (offset===null||row.source.start<=offset&&offset<row.source.end));
  const alertList=data.alerts.filter(row=>row.document===key&&
    (offset===null||row.at.start<=offset&&offset<row.at.end));
  return {document:doc,
    active:data.active.includes(key),digest:digest(doc.body),
    excerpt:offset===null?null:fragment(doc,Math.max(0,offset-margin),Math.min(doc.body.length,offset+margin+1)),
    facts:factList,
    alerts:alertList,
    affected:data.decisions.filter(row=>factList.some(v=>v.id===row.request||v.id===row.reply)).map(v=>v.id)};
}
