import type {Alert,AlertCode,Document,Fragment,Requirement,SourceBook,Stance} from '../core/model.js';
import {digest} from '../core/value.js';
import {amounts,dictionary,mentions,operations,quoteHasAction,times} from './expressions.js';
import {segments,type Segment} from './segments.js';

function stance(doc:Document,segment:Segment,offset:number):Stance{
  const text=segment.masked;
  const prefix=text.slice(0,offset);
  if (doc.role==='memo'||/援引|转述|摘录|复述/.test(prefix)) return 'quoted';
  if (/[？?]/.test(segment.ending)||/如果|若能|或许|也许|可能|大概|待确认|能否/.test(text)) return 'uncertain';
  if (/拒绝|无法|不能|不会|未同意|不接受/.test(prefix)) return 'refusal';
  if (doc.role==='notice'&&/请|需要|要求|拟征集/.test(prefix)) return 'request';
  if (doc.role==='reply'&&/可|同意|确认|愿意/.test(prefix)) return 'offer';
  return 'uncertain';
}
function issue(doc:Document,code:AlertCode,at:Fragment,detail:string):Alert{
  return {id:digest([doc.id,code,at.start,at.end]).slice(0,28),document:doc.id,code,at,detail};
}
function parse(doc:Document,segment:Segment,index:ReturnType<typeof dictionary>){
  const alerts:Alert[]=[];
  const reject=(kind:AlertCode,message:string,at=segment.at)=>alerts.push(issue(doc,kind,at,message));
  if (segment.broken){
    reject('broken-quote','请核对未配对的引号或括号');
    return {alerts};
  }
  const action=operations(doc,segment);
  if (quoteHasAction(segment)){
    for (const at of segment.interior) reject('quoted-claim','内引属于转述材料，交由编辑核对',at);
  }
  if (!action.length) return {alerts};
  if (action.length>1){
    reject('complex-scope','同句有数个动作，需确认作用对象和约束的范围');
    return {alerts};
  }
  const [signal]=action;
  const state=stance(doc,segment,signal.index);
  const subjects=mentions(doc,segment,index);
  const resources=new Set(subjects.flatMap(hit=>hit.options.map(v=>v.id)));
  if (resources.size!==1||subjects.some(hit=>hit.options.length===0)){
    reject('unknown-resource','资源缺失、跨场站或存在多个可能的资源');
    return {alerts};
  }
  const time=times(doc,segment);
  if (!time.length||time.length>1){
    reject('unknown-window','句中未给出唯一明确的时段');
    return {alerts};
  }
  const [chosen]=time;
  if (!chosen.value){
    reject('invalid-range','不支持反向、跨日或无效的时段',chosen.at);
    return {alerts};
  }
  const quantities=amounts(doc,segment);
  if (quantities.length>1||quantities.some(v=>!v.value)){
    reject('ambiguous-amount','功率数值无效或不止一个，需编辑确定范围');
    return {alerts};
  }
  if (!quantities.length&&(state==='offer'||state==='request')){
    reject('missing-quantity','请区分千瓦等功率与千瓦时等电量');
  }
  const entity=[...resources][0];
  const entityEvidence=subjects.find(hit=>hit.options.some(x=>x.id===entity))!.at;
  const value:Omit<Requirement,'id'>={
    document:doc.id,role:doc.role,stance:state,source:segment.at,
    entity,entityEvidence,action:signal.action,actionEvidence:signal.at,
    window:chosen.value,windowEvidence:chosen.at,amount:quantities[0]?.value??null
  };
  return {alerts,fact:{...value,id:digest(value).slice(0,28)}};
}
export function recognize(book:SourceBook,documents:Document[]){
  const index=dictionary(book.entities);
  const facts:Requirement[]=[];
  const alerts:Alert[]=[];
  for (const doc of documents){
    for (const segment of segments(doc)){
      const result=parse(doc,segment,index);
      if (result.fact) facts.push(result.fact);
      alerts.push(...result.alerts);
    }
  }
  return {facts,alerts};
}
