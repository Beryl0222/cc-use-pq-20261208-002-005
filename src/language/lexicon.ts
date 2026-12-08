import type {Analysis,Entity} from '../core/model.js';
import {body,digest,hash,int,list,need,options,order,ref,shape,unique} from '../core/value.js';
import {dictionary,mentions} from './expressions.js';
import {folded,segments} from './segments.js';

function entry(raw:unknown){
  const q=shape(raw,['term'],['site']);
  return {term:body(q.term,'候选简称',40).trim(),site:q.site===undefined?null:ref(q.site,'场站')};
}
function aliases(entity:Entity){
  return [entity.name,...entity.aliases].map(term=>({raw:term,folded:folded(term).toLowerCase(),owner:entity}));
}
export function lexicon(data:Analysis,raw:unknown){
  const q=shape(raw,['terms'],['match']);
  const terms=unique(list(q.terms,1,80,entry),row=>JSON.stringify(row));
  const mode=options(q.match??'exact',['exact','prefix'],'检索方式');
  const declared=data.book.entities.flatMap(aliases);
  const rows=terms.map(query=>{
    const term=folded(query.term).toLowerCase();
    const matches=declared.filter(row=>(query.site===null||row.owner.site===query.site)&&
      (mode==='exact'?row.folded===term:row.folded.startsWith(term)));
    const names=matches.map(({raw,owner})=>({name:raw,id:owner.id,site:owner.site,kind:owner.kind}));
    return {query,ambiguous:new Set(names.map(row=>row.id)).size>1,names};
  });
  return {source:data.evidence,rows};
}

export function inspectTerms(data:Analysis,raw:unknown){
  const q=shape(raw,[],['site','scope','limit','cursor']);
  const site=q.site===undefined?null:ref(q.site,'场站');
  const scope=options(q.scope??'multiple',['multiple','unresolved','all'],'词表检索');
  const limit=int(q.limit??50,1,150,'页长');
  const index=dictionary(data.book.entities);
  const rows=[];
  for (const doc of data.book.documents){
    if (!data.active.includes(doc.id)||site!==null&&doc.site!==site) continue;
    for (const segment of segments(doc)){
      for (const hit of mentions(doc,segment,index)){
        const count=hit.options.length;
        if (scope==='multiple'&&count<2||scope==='unresolved'&&count!==0) continue;
        rows.push({id:digest(hit.at).slice(0,28),at:hit.at,site:doc.site,choices:hit.options.map(row=>({
          id:row.id,site:row.site,kind:row.kind,name:row.name
        }))});
      }
    }
  }
  rows.sort((a,b)=>order(a.at.document,b.at.document)||a.at.start-b.at.start);
  const key=digest({analysis:data.evidence,site,scope});
  let start=0;
  if (q.cursor!==undefined){
    const c=shape(q.cursor,['key','id']);
    need(hash(c.key)===key,'terms-cursor','词表或范围已经变化');
    start=rows.findIndex(row=>row.id===c.id)+1;
    need(start>0,'terms-cursor','无法找到上页词条');
  }
  const items=rows.slice(start,start+limit);
  return {key,total:rows.length,items,
    next:start+items.length<rows.length?{key,id:items.at(-1)!.id}:null};
}
