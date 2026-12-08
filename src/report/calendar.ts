import {day,digest,int,list,need,order,ref,shape,unique} from '../core/value.js';
import {activeAt,overlap,window} from '../core/input.js';
import type {Analysis,Document,Requirement,Window} from '../core/model.js';
import {atDate} from '../matching/case.js';

function chronology(documents:Document[],key:string){
  const rows=documents.filter(row=>row.version===key);
  const child=new Map(rows.map(row=>[row.parent,row]));
  let entry=child.get(null);
  const chain=[];
  while (entry){
    chain.push(entry);
    entry=child.get(entry.id);
  }
  return chain;
}
function difference(before:Analysis,after:Analysis,entities:Set<string>){
  const keep=(row:Requirement)=>!entities.size||entities.has(row.entity);
  const former=new Map(before.facts.filter(keep).map(row=>[row.id,row]));
  const current=new Map(after.facts.filter(keep).map(row=>[row.id,row]));
  const lost=[...former.values()].filter(row=>!current.has(row.id));
  const appeared=[...current.values()].filter(row=>!former.has(row.id));
  const retired=before.decisions.filter(row=>!after.decisions.some(v=>v.id===row.id)&&former.has(row.request));
  const newly=after.decisions.filter(row=>!before.decisions.some(v=>v.id===row.id)&&current.has(row.request));
  return {lost,appeared,retired,newly};
}
export function dayChange(base:Analysis,raw:unknown){
  const q=shape(raw,['before','after'],['entities']);
  const beforeDate=day(q.before);
  const afterDate=day(q.after);
  need(beforeDate<=afterDate,'chronology','起始日期应该早于截止日期');
  const keys=unique(list(q.entities??[],0,300,v=>ref(v,'限定资源')),v=>v);
  const scope=new Set(keys);
  need(keys.every(id=>base.book.entities.some(v=>v.id===id)),'entity','变更查询含未知资源');
  const before=atDate(base.book,beforeDate);
  const after=atDate(base.book,afterDate);
  const old=new Set(before.active);
  const next=new Set(after.active);
  return {before:beforeDate,after:afterDate,former:before.evidence,current:after.evidence,
    documents:{becameActive:[...next].filter(id=>!old.has(id)),left:[...old].filter(id=>!next.has(id))},
    ...difference(before,after,scope)};
}

export function versions(data:Analysis,raw:unknown){
  const q=shape(raw,['version'],['through']);
  const key=ref(q.version,'文档系列');
  const limit=q.through===undefined?null:day(q.through);
  const rows=chronology(data.book.documents,key).filter(row=>!limit||row.day<=limit);
  need(rows.length,'version','未找到该文档系列');
  const top=activeAt(data.book,limit??undefined).find(row=>row.version===key);
  return {version:key,active:top?.id??null,history:rows.map(item=>({
    id:item.id,day:item.day,sourceHash:digest(item.body),supersededBy:rows.find(row=>row.parent===item.id)?.id??null,
    businessState:top?.id===item.id?'active':item.removed?'withdrawal':'past',
    body:item.body
  }))};
}

export function calendar(data:Analysis,raw:unknown){
  const q=shape(raw,['on','window'],['entities','limit']);
  const on=day(q.on);
  const scope=window(q.window);
  const limit=int(q.limit??80,1,200,'资源数量');
  const ids=unique(list(q.entities??[],0,400,v=>ref(v,'限定资源')),v=>v);
  need(ids.every(id=>data.book.entities.some(v=>v.id===id)),'entity','日历查询含未知资源');
  const view=atDate(data.book,on);
  const rows=new Map<string,Array<{fact:Requirement;shown:Window}>>();
  for (const item of view.facts){
    if (ids.length&&!ids.includes(item.entity)) continue;
    const shown=overlap(scope,item.window);
    if (!shown) continue;
    const list=rows.get(item.entity)??[];
    list.push({fact:item,shown});
    rows.set(item.entity,list);
  }
  const groups=[...rows].sort(([a],[b])=>order(a,b));
  return {on,scope,snapshot:view.evidence,zone:data.book.zone,total:groups.length,
    entities:groups.slice(0,limit).map(([id,rows])=>({id,rows:rows.sort((a,b)=>a.shown.from-b.shown.from||
      order(a.fact.id,b.fact.id))}))};
}
