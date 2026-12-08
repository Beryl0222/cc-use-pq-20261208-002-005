import type {Analysis,Decision} from '../core/model.js';
import {digest,hash,int,iso,label,list,mapBy,need,options,ref,shape,unique} from '../core/value.js';
import {applyReviews,evidence,reviewState} from '../matching/case.js';

function task(base:Analysis,row:Decision){
  const facts=mapBy(base.facts,v=>v.id);
  const source=facts.get(row.request)!;
  const reply=row.reply?facts.get(row.reply)!:null;
  return {
    request:row.request,
    reply:row.reply,
    target:row.id,
    evidence:evidence(base,row),
    entity:source.entity,
    source:source.source,
    answer:reply?.source??null,
    state:row.stage,
    reason:row.reason
  };
}
export function makeTicket(base:Analysis,raw:unknown){
  const query=shape(raw,['ticket'],['entity','size','scope']);
  const ticket=ref(query.ticket,'交接编号');
  const scope=options(query.scope??'open',['open','all'],'范围');
  const size=int(query.size??50,1,300,'分配条数');
  const entity=query.entity===undefined?null:ref(query.entity,'限定资源');
  need(entity===null||base.book.entities.some(item=>item.id===entity),'entity','不存在指定资源');
  const list=base.decisions.filter(row=>scope==='all'||!base.reviews.some(review=>review.target===row.id))
    .map(row=>task(base,row)).filter(row=>entity===null||row.entity===entity);
  const data={schema:1,caseId:base.book.caseId,snapshot:base.evidence,ticket,rows:list.slice(0,size)};
  return {...data,fingerprint:digest(data)};
}

function readTicket(base:Analysis,raw:unknown){
  const ticket=shape(raw,['schema','caseId','snapshot','ticket','rows','fingerprint']);
  need(ticket.schema===1&&ticket.caseId===base.book.caseId&&ticket.snapshot===base.evidence,
    'stale-ticket','交接单不属于当前台账快照');
  const decisions=mapBy(base.decisions,row=>row.id);
  const rows=unique(list(ticket.rows,0,300,raw=>{
    const suggested=shape(raw,['request','reply','target','evidence','entity','source','answer','state','reason']);
    const entry=decisions.get(ref(suggested.target,'决定'));
    need(entry,'ticket-item','交接单包含不存在的结论');
    const expected=task(base,entry);
    need(digest(expected)===digest(suggested),'ticket-item','交接单原始条目有改动');
    return expected;
  }),row=>row.target);
  const data={schema:1,caseId:base.book.caseId,snapshot:base.evidence,ticket:ref(ticket.ticket,'交接编号'),rows};
  const fingerprint=hash(ticket.fingerprint);
  need(fingerprint===digest(data),'ticket-hash','交接单摘要不一致');
  return {...data,fingerprint};
}

export function receive(base:Analysis,rawTicket:unknown,rawAnswer:unknown){
  const sheet=readTicket(base,rawTicket);
  const form=shape(rawAnswer,['ticket','fingerprint','reviewer','at','answers']);
  need(form.ticket===sheet.ticket&&form.fingerprint===sheet.fingerprint,'wrong-form','回答不属于这张核对单');
  const reviewer=ref(form.reviewer,'核对人');
  const at=iso(form.at);
  const bank=mapBy(sheet.rows,row=>row.target);
  const rows=unique(list(form.answers,0,sheet.rows.length,raw=>{
    const d=shape(raw,['target','action','note']);
    const item=bank.get(ref(d.target,'结论'));
    need(item,'out-of-scope','核对项没有分配在此单');
    return {target:item.target,evidence:item.evidence,reviewer,at,
      action:options(d.action,['confirm','hold'],'决定'),note:label(d.note,'依据',800)};
  }),row=>row.target);
  const next=applyReviews(base,rows);
  const returned=new Set(rows.map(row=>row.target));
  return {analysis:next,ticket:sheet.ticket,applied:next.reviews.length-base.reviews.length,
    pending:sheet.rows.filter(row=>!returned.has(row.target)).map(row=>row.target)};
}

export function inbox(base:Analysis,raw:unknown){
  const select=shape(raw,[],['reviewer','state','limit','after']);
  const reviewer=select.reviewer===undefined?null:ref(select.reviewer,'核对人');
  const state=options(select.state??'all',['all','unresolved','confirmed','held','reviewable'],'核对阶段');
  const limit=int(select.limit??25,1,200,'页长');
  const cursor=select.after;
  const report=base.decisions.map(entry=>({
    entry,
    state:reviewState(base,entry),
    current:base.reviews.find(review=>review.target===entry.id)??null
  })).filter(row=>(state==='all'||state===row.state)&&(!reviewer||row.current?.reviewer===reviewer));
  const from=cursor===undefined?0:report.findIndex(row=>row.entry.id===cursor)+1;
  need(cursor===undefined||from>0,'inbox-cursor','上一条不在当前待办中');
  const items=report.slice(from,from+limit);
  return {total:report.length,items,next:from+items.length<report.length?items.at(-1)!.entry.id:null};
}
