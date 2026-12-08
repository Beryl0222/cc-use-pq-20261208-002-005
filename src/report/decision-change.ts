import type {Analysis,Decision,Requirement} from '../core/model.js';
import {digest,int,need,options,order,ref,shape} from '../core/value.js';
import {reviewState} from '../matching/case.js';

function bySeries(data:Analysis){
  const docs=new Map(data.book.documents.map(doc=>[doc.id,doc]));
  const facts=new Map(data.facts.map(row=>[row.id,row]));
  const result=new Map<string,{decision:Decision;request:Requirement;reply:Requirement|null}[]>();
  for (const decision of data.decisions){
    const request=facts.get(decision.request)!;
    const reply=decision.reply?facts.get(decision.reply)!:null;
    const key=[docs.get(request.document)!.version,request.entity,request.action].join('/');
    const group=result.get(key)??[];
    group.push({decision,request,reply});
    result.set(key,group);
  }
  return result;
}

function item(data:Analysis,row:ReturnType<typeof bySeries> extends Map<string,(infer T)[]>?T:never){
  return {id:row.decision.id,
    window:row.request.window,quantity:row.request.amount?.watts??null,stage:row.decision.stage,
    state:reviewState(data,row.decision),requested:row.request.source,answered:row.reply?.source??null};
}

export function decisionChange(before:Analysis,after:Analysis,raw:unknown){
  need(before.book.caseId===after.book.caseId,'decision-case','应对比同一资料册');
  const q=shape(raw,[],['scope','mode','limit','offset']);
  const scope=q.scope===undefined?null:ref(q.scope,'文档系列');
  const mode=options(q.mode??'changed',['changed','all'],'变更范围');
  const limit=int(q.limit??80,1,200,'页长');
  const offset=int(q.offset??0,0,10000,'起点');
  const left=bySeries(before);
  const right=bySeries(after);
  const sequence=[...new Set([...left.keys(),...right.keys()])].sort(order);
  const result=[];
  for (const key of sequence){
    if (scope&&!key.startsWith(scope+'/')) continue;
    const old=(left.get(key)??[]).map(row=>item(before,row));
    const current=(right.get(key)??[]).map(row=>item(after,row));
    const status=old.length===0?'added':current.length===0?'removed':
      digest(old)===digest(current)?'stable':'changed';
    if (status==='stable'&&mode==='changed') continue;
    result.push({key,status,previous:old,current});
  }
  const page=result.slice(offset,offset+limit);
  return {base:before.evidence,current:after.evidence,total:result.length,items:page,
    next:offset+page.length<result.length?offset+page.length:null};
}
