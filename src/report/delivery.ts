import type {Analysis,Fragment,Requirement} from '../core/model.js';
import {checkFragment,window} from '../core/input.js';
import {digest,hash,iso,list,mapBy,need,options,order,ref,shape,unique} from '../core/value.js';
import {reviewState} from '../matching/case.js';
import {describeWindow} from '../language/expressions.js';

type Attachment={id:string;version:string;digest:string;passages:Fragment[]};
function line(claim:Requirement){
  return {id:claim.id,window:claim.window,period:describeWindow(claim.window),
    amount:claim.amount?{watts:claim.amount.watts,relation:claim.amount.relation}:null,
    direction:claim.action,location:claim.source};
}
function grammar(action:Requirement['action']){
  return action==='increase'?'增加用电':'降低用电';
}
function collect(data:Analysis,ids:string[]){
  const claims=mapBy(data.facts,row=>row.id);
  const decisions=mapBy(data.decisions,row=>row.id);
  const entities=mapBy(data.book.entities,row=>row.id);
  const passages=new Map<string,Map<string,Fragment>>();
  const rows=ids.map(id=>{
    const choice=decisions.get(id);
    need(choice&&reviewState(data,choice)==='confirmed'&&choice.reply&&choice.comparable,
      'export-state','只有已核对且覆盖完整的通知与答复可以归档');
    const request=claims.get(choice.request)!;
    const response=claims.get(choice.reply)!;
    const asset=entities.get(request.entity)!;
    for (const claim of [request,response]){
      const found=passages.get(claim.document)??new Map<string,Fragment>();
      const p=claim.source;
      found.set(p.start+'/'+p.end,p);
      passages.set(claim.document,found);
    }
    const note=asset.name+'在'+describeWindow(request.window)+'的'+grammar(request.action)+'要求已有回函，已完成文书核对。';
    return {id,site:asset.site,entity:asset.id,name:asset.name,note,request:line(request),reply:line(response)};
  });
  const sources:Attachment[]=data.book.documents.filter(doc=>passages.has(doc.id)).map(doc=>({
    id:doc.id,version:doc.version,digest:digest(doc.body),
    passages:[...passages.get(doc.id)!.values()].sort((a,b)=>a.start-b.start)
  }));
  return {rows,sources};
}

export function delivery(data:Analysis,raw:unknown){
  const q=shape(raw,['edition','issued','items']);
  const edition=ref(q.edition,'资料编号');
  const issued=iso(q.issued);
  const ids=unique(list(q.items,1,300,v=>ref(v,'已确认条目')),v=>v).sort(order);
  const {rows,sources}=collect(data,ids);
  const payload={schema:1,caseId:data.book.caseId,edition,issued,analysis:data.evidence,
    readyFor:'document-review',rows,sources};
  return {...payload,seal:digest(payload)};
}

function readRange(raw:unknown,data:Analysis){
  const q=shape(raw,['document','start','end','quote']);
  const document=data.book.documents.find(v=>v.id===q.document);
  need(document,'archive-source','材料中的文档不在台账中');
  return checkFragment(document,{start:q.start,end:q.end,quote:q.quote});
}
function readLine(raw:unknown,data:Analysis){
  const q=shape(raw,['id','window','period','amount','direction','location']);
  ref(q.id,'陈述编号');
  const range=window(q.window);
  need(q.period===describeWindow(range),'archive-period','保存的时段解释与原始数值不一致');
  options(q.direction,['increase','reduce'],'方向');
  return readRange(q.location,data);
}

export function verifyDelivery(data:Analysis,raw:unknown){
  const p=shape(raw,['schema','caseId','edition','issued','analysis','readyFor','rows','sources','seal']);
  const {seal,...payload}=p;
  need(p.schema===1&&p.caseId===data.book.caseId&&p.readyFor==='document-review'&&
    hash(seal)===digest(payload),'archive-integrity','归档内容不完整或用法错误');
  ref(p.edition,'资料编号');
  iso(p.issued);
  hash(p.analysis);
  const docs=mapBy(data.book.documents,row=>row.id);
  const sources=unique(list(p.sources,1,600,v=>{
    const q=shape(v,['id','version','digest','passages']);
    const id=ref(q.id,'文档');
    const recorded=docs.get(id);
    need(recorded&&recorded.version===q.version&&digest(recorded.body)===q.digest,'archive-edition','源文档摘要已变化');
    const passages=list(q.passages,1,600,raw=>{
      const cite=readRange(raw,data);
      need(cite.document===id,'archive-location','归档引文归属与文档不一致');
      return cite;
    });
    return {id,passages,active:data.active.includes(id)};
  }),v=>v.id);
  const keys=new Set(sources.flatMap(doc=>doc.passages.map(s=>[doc.id,s.start,s.end].join('/'))));
  const declared=unique(list(p.rows,1,300,raw=>{
    const v=shape(raw,['id','site','entity','name','note','request','reply']);
    const source=readLine(v.request,data);
    const response=readLine(v.reply,data);
    for (const cite of [source,response]){
      need(keys.has([cite.document,cite.start,cite.end].join('/')),'archive-location','条目原文未登记在附录');
    }
    return ref(v.id,'核对结论');
  }),v=>v);
  const current=data.evidence===p.analysis;
  if (current){
    const result=delivery(data,{edition:p.edition,issued:p.issued,items:declared});
    need(result.seal===seal,'archive-state','归档内容与已确认的台账不一致');
  }
  return {edition:p.edition,seal,documentCount:sources.length,items:declared.length,
    current,sources:sources.map(({passages,...doc})=>({...doc,passages:passages.length}))};
}
