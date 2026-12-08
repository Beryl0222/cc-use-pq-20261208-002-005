import type {Analysis,Decision,Requirement} from '../core/model.js';
import {overlap,window} from '../core/input.js';
import {int,need,options,order,ref,shape} from '../core/value.js';
import {reviewState} from '../matching/case.js';

function direction(row:Requirement){
  return row.action==='increase'?'增用电':'减用电';
}
function caption(row:Requirement){
  return {id:row.id,entity:row.entity,at:row.source,window:row.window,
    stance:row.stance,direction:direction(row),amount:row.amount};
}
function useRows(decisions:Decision[],candidate:Requirement){
  return decisions.filter(row=>row.reply===candidate.id);
}
export function replyRegister(data:Analysis,raw:unknown){
  const q=shape(raw,[],['entity','period','site','scope','size','offset']);
  const entity=q.entity===undefined?null:ref(q.entity,'限定资源');
  const horizon=q.period===undefined?null:window(q.period);
  const site=q.site===undefined?null:ref(q.site,'限定场站');
  const scope=options(q.scope??'all',['all','linked','unused'],'答复类型');
  const offset=int(q.offset??0,0,10000,'起始位置');
  const size=int(q.size??50,1,200,'页长');
  const bank=new Map(data.book.entities.map(v=>[v.id,v]));
  need(!entity||bank.has(entity),'entity','找不到限定资源');
  need(!site||data.book.entities.some(row=>row.site===site),'site','找不到限定场站');
  const notices=data.facts.filter(row=>row.role==='notice'&&row.stance==='request');
  const choices=data.facts.filter(row=>row.role==='reply'&&(!entity||row.entity===entity)&&
    (!horizon||overlap(row.window,horizon))&&(!site||bank.get(row.entity)!.site===site));
  const rows=choices.map(row=>{
    const assigned=useRows(data.decisions,row);
    const potential=notices.filter(v=>v.entity===row.entity&&overlap(v.window,row.window));
    return {
      ...caption(row),site:bank.get(row.entity)!.site,
      assigned:assigned.map(decision=>({id:decision.id,request:decision.request,state:reviewState(data,decision)})),
      unassigned:potential.filter(item=>!assigned.some(v=>v.request===item.id)).map(caption)
    };
  }).filter(row=>scope==='all'||(scope==='linked')===(row.assigned.length>0))
    .sort((a,b)=>order(a.site,b.site)||a.window.from-b.window.from||order(a.id,b.id));
  const visible=rows.slice(offset,offset+size);
  return {source:data.evidence,scope,total:rows.length,items:visible,
    next:offset+visible.length<rows.length?offset+visible.length:null};
}

function timeline(data:Analysis,entity:string){
  const parts=data.facts.filter(v=>v.entity===entity);
  const map=new Map<string,Requirement[]>();
  for (const row of parts){
    const list=map.get(row.document)??[];
    list.push(row);
    map.set(row.document,list);
  }
  const entries=data.book.documents.filter(row=>map.has(row.id)).map(doc=>({
    id:doc.id,series:doc.version,day:doc.day,role:doc.role,
    statements:map.get(doc.id)!.map(caption)
  })).sort((a,b)=>order(a.day,b.day)||order(a.id,b.id));
  return entries;
}
export function partySummary(data:Analysis,raw:unknown){
  const q=shape(raw,['entity'],['limit']);
  const name=ref(q.entity,'资源编号');
  const asset=data.book.entities.find(row=>row.id===name);
  need(asset,'entity','找不到指定资源');
  const length=int(q.limit??50,1,200,'文档数量');
  const entries=timeline(data,name);
  const counts={asked:0,offered:0,declined:0,uncertain:0,quoted:0};
  for (const row of entries.flatMap(v=>v.statements)){
    switch (row.stance){
      case 'request': counts.asked++; break;
      case 'offer': counts.offered++; break;
      case 'refusal': counts.declined++; break;
      case 'uncertain': counts.uncertain++; break;
      case 'quoted': counts.quoted++; break;
    }
  }
  return {asset,source:data.evidence,counts,total:entries.length,documents:entries.slice(0,length)};
}
