import type {Decision,Requirement} from '../core/model.js';
import {fullyIn,overlap} from '../core/input.js';
import {digest,order} from '../core/value.js';

function decision(request:Requirement,reply:Requirement|null,rest:Omit<Decision,'id'|'request'|'reply'>):Decision{
  const value={request:request.id,reply:reply?.id??null,...rest};
  return {...value,id:digest(value).slice(0,28)};
}
function cannot(request:Requirement,reply:Requirement|null,reason:Decision['reason'],stage:Decision['stage']='unanswered'){
  return decision(request,reply,{stage,comparable:reply?overlap(request.window,reply.window):null,watts:null,reason});
}
function guaranteed(claim:Requirement){
  const value=claim.amount;
  if (!value||value.relation==='maximum') return null;
  return value.watts;
}
function acceptable(request:Requirement,reply:Requirement,watts:number){
  const target=request.amount;
  if (!target) return false;
  if (target.relation==='minimum') return watts>=target.watts;
  if (target.relation==='maximum') return reply.amount?.relation==='exact'&&watts<=target.watts;
  return reply.amount?.relation==='exact'&&watts===target.watts;
}
function cover(request:Requirement,candidates:Requirement[]){
  if (!candidates.length) return cannot(request,null,'no-reply');
  if (candidates.length>1) return cannot(request,null,'several-replies','conflict');
  const [reply]=candidates;
  if (reply.action!==request.action) return cannot(request,reply,'other-direction','conflict');
  if (reply.stance==='refusal') return cannot(request,reply,'refused','conflict');
  const supplied=guaranteed(reply);
  if (supplied===null||!request.amount) return cannot(request,reply,'no-explicit-quantity','partial');
  const time=fullyIn(request.window,reply.window);
  const quantity=acceptable(request,reply,supplied);
  return decision(request,reply,{stage:time&&quantity?'covered':'partial',
    comparable:overlap(request.window,reply.window),watts:supplied,
    reason:!time?'window':!quantity?'quantity':'exact'});
}

export function coverage(facts:Requirement[]){
  const replies=new Map<string,Requirement[]>();
  for (const statement of facts){
    if (statement.role!=='reply'||!['offer','refusal'].includes(statement.stance)) continue;
    const rows=replies.get(statement.entity)??[];
    rows.push(statement);
    replies.set(statement.entity,rows);
  }
  return facts.filter(row=>row.role==='notice'&&row.stance==='request').map(request=>{
    const candidates=(replies.get(request.entity)??[]).filter(reply=>overlap(request.window,reply.window))
      .sort((a,b)=>order(a.id,b.id));
    return cover(request,candidates);
  });
}

export function competing(request:Requirement,replies:Requirement[]){
  const related=replies.filter(row=>row.role==='reply'&&row.entity===request.entity);
  return related.map(row=>({
    reply:row.id,
    at:row.source,
    direction:row.action===request.action?'same':'opposite',
    overlap:overlap(request.window,row.window),
    stance:row.stance,
    quantity:row.amount,
    considered:['offer','refusal'].includes(row.stance)&&overlap(request.window,row.window)!==null
  }));
}
