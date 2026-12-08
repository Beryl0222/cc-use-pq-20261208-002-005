import type {Analysis,Decision,Requirement,Window} from '../core/model.js';
import {overlap,window} from '../core/input.js';
import {int,need,options,order,ref,shape} from '../core/value.js';
import {describeWindow} from '../language/expressions.js';
import {reviewState} from './case.js';

function boundaries(scope:Window,rows:Requirement[]){
  const points=new Set<number>([scope.from,scope.through]);
  for (const row of rows){
    const part=overlap(scope,row.window);
    if (!part) continue;
    points.add(part.from);
    points.add(part.through);
  }
  return [...points].sort((a,b)=>a-b);
}
function flags(entries:Requirement[]){
  const result:Record<string,number>={request:0,offer:0,refusal:0,uncertain:0,quoted:0};
  for (const entry of entries) result[entry.stance]++;
  return result;
}
function rowView(claim:Requirement,decision:Decision|undefined,data:Analysis){
  return {id:claim.id,notice:claim.document,action:claim.action,stance:claim.stance,
    amount:claim.amount?.watts??null,range:claim.source,
    review:decision?reviewState(data,decision):null};
}
export function intervalReport(data:Analysis,raw:unknown){
  const q=shape(raw,['entity','window'],['include','max']);
  const key=ref(q.entity,'资源');
  const entity=data.book.entities.find(v=>v.id===key);
  need(entity,'entity','资源未登记');
  const range=window(q.window);
  const include=options(q.include??'touched',['touched','all'],'时间线范围');
  const max=int(q.max??100,1,300,'最多时间段');
  const facts=data.facts.filter(row=>row.entity===key&&overlap(row.window,range));
  const decisions=new Map(data.decisions.map(row=>[row.request,row]));
  const points=boundaries(range,facts);
  const slices=[];
  for (let i=0;i<points.length-1;i++){
    const slot={from:points[i],through:points[i+1]};
    const active=facts.filter(row=>overlap(row.window,slot));
    if (!active.length&&include==='touched') continue;
    slices.push({slot,text:describeWindow(slot),flags:flags(active),
      rows:active.map(row=>rowView(row,decisions.get(row.id),data))});
  }
  return {source:data.evidence,entity,range,total:slices.length,segments:slices.slice(0,max)};
}

function groupKey(row:Requirement){
  return [row.entity,row.document,row.action].join('/');
}
export function overlapRegister(data:Analysis,raw:unknown){
  const q=shape(raw,[],['entity','window','max']);
  const key=q.entity===undefined?null:ref(q.entity,'资源');
  need(key===null||data.book.entities.some(row=>row.id===key),'entity','资源未登记');
  const period=q.window===undefined?{from:0,through:1440}:window(q.window);
  const max=int(q.max??100,1,300,'最多冲突组');
  const groups=new Map<string,Requirement[]>();
  for (const row of data.facts){
    if (key&&row.entity!==key||!overlap(period,row.window)) continue;
    const id=groupKey(row);
    const entries=groups.get(id)??[];
    entries.push(row);
    groups.set(id,entries);
  }
  const result=[];
  for (const [key,values] of groups){
    const rows=values.sort((a,b)=>a.window.from-b.window.from||order(a.id,b.id));
    for (const [i,a] of rows.entries()){
      for (const b of rows.slice(i+1)){
        if (b.window.from>=a.window.through) break;
        const between=overlap(a.window,b.window);
        const inside=between&&overlap(between,period);
        if (!inside) continue;
        result.push({key,inside,left:rowView(a,undefined,data),right:rowView(b,undefined,data)});
      }
    }
  }
  return {source:data.evidence,period,total:result.length,items:result.slice(0,max)};
}
