import type {Analysis,Review} from '../core/model.js';
import {digest,hash,iso,list,need,ref,shape,unique} from '../core/value.js';

type Event={id:string;after:string|null;action:Review['action'];reviewer:string;target:string;
  at:string;evidence:string;digest:string};
function checked(events:Event[],caseId:string){
  let prior:string|null=null;
  let latest='';
  for (const row of events){
    const {digest:seal,...details}=row;
    need(row.after===prior&&row.at>=latest&&digest({caseId,...details})===seal,
      'review-chain','历史的前后关系、时序或摘要不一致');
    prior=seal;
    latest=row.at;
  }
  return {caseId,head:prior,events};
}
function load(data:Analysis,raw:unknown){
  const d=shape(raw,['caseId','head','events']);
  need(d.caseId===data.book.caseId,'journal-case','审阅历史来自另一个资料册');
  const events=unique(list(d.events,0,25000,raw=>{
    const v=shape(raw,['id','after','action','reviewer','target','at','evidence','digest']);
    need(v.action==='hold'||v.action==='confirm','journal-action','审阅操作不在支持范围');
    return {id:ref(v.id,'历史编号'),after:v.after===null?null:hash(v.after),
      action:v.action,reviewer:ref(v.reviewer,'审阅人'),target:ref(v.target,'审阅结论'),
      at:iso(v.at),evidence:hash(v.evidence),digest:hash(v.digest)} satisfies Event;
  }),v=>v.id);
  const prior=checked(events,data.book.caseId);
  need(prior.head===d.head,'journal-head','最后一条审阅结果与登记不符');
  return prior;
}
export function append(data:Analysis,raw:unknown,query:unknown){
  const controls=shape(query,['expected','target','id']);
  const track=raw===null?checked([],data.book.caseId):load(data,raw);
  const target=ref(controls.target,'审阅结论');
  const id=ref(controls.id,'历史编号');
  const row=data.reviews.find(v=>v.target===target);
  need(row,'journal-review','此条目未核对');
  const position=track.events.find(event=>event.id===id);
  if (position){
    need(position.target===target&&position.evidence===row.evidence&&position.reviewer===row.reviewer&&
      position.action===row.action&&position.at===row.at,'journal-replay','历史编号已用于不同决定');
    return track;
  }
  need(track.head===controls.expected,'journal-stale','审阅历史已变化，请用当前版本');
  need(!track.events.some(v=>v.target===target&&v.evidence===row.evidence),'journal-duplicate','相同核对已登记');
  const next={id,after:track.head,action:row.action,reviewer:row.reviewer,target,at:row.at,evidence:row.evidence};
  return checked([...track.events,{...next,digest:digest({caseId:track.caseId,...next})}],track.caseId);
}
export function journal(data:Analysis,raw:unknown,query:unknown){
  const current=load(data,raw);
  const q=shape(query,[],['target','reviewer']);
  const target=q.target===undefined?null:ref(q.target,'结论');
  const reviewer=q.reviewer===undefined?null:ref(q.reviewer,'核对人');
  const review=new Map(data.reviews.map(v=>[v.target,v]));
  return {caseId:current.caseId,head:current.head,events:current.events
    .filter(v=>(target===null||v.target===target)&&(reviewer===null||v.reviewer===reviewer))
    .map(v=>({...v,stillReviewed:review.get(v.target)?.evidence===v.evidence}))};
}
