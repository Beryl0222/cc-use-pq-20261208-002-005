import type {Analysis,Decision} from '../core/model.js';
import {int,order,ref,shape,need} from '../core/value.js';
import {reviewState} from '../matching/case.js';

function stats(rows:Decision[],data:Analysis){
  const sum={covered:0,conflict:0,partial:0,unanswered:0};
  let confirmed=0;
  let held=0;
  for (const item of rows){
    sum[item.stage]++;
    const state=reviewState(data,item);
    if (state==='confirmed') confirmed++;
    if (state==='held') held++;
  }
  return {analysis:sum,confirmed,held,total:rows.length};
}

export function workload(data:Analysis,raw:unknown){
  const input=shape(raw,[],['limit','site']);
  const amount=int(input.limit??100,1,200,'页长');
  const site=input.site===undefined?null:ref(input.site,'场站');
  const entities=new Map(data.book.entities.map(row=>[row.id,row]));
  need(site===null||data.book.entities.some(row=>row.site===site),'site','不存在的场站');
  const facts=new Map(data.facts.map(row=>[row.id,row]));
  const sites=new Map<string,Decision[]>();
  for (const row of data.decisions){
    const asset=entities.get(facts.get(row.request)!.entity)!;
    if (site!==null&&asset.site!==site) continue;
    const group=sites.get(asset.site)??[];
    group.push(row);
    sites.set(asset.site,group);
  }
  const docs=new Map(data.book.documents.map(row=>[row.id,row]));
  const warnings=new Map<string,number>();
  for (const alert of data.alerts){
    const document=docs.get(alert.document)!;
    if (site!==null&&document.site!==site) continue;
    warnings.set(alert.code,(warnings.get(alert.code)??0)+1);
  }
  const groups=[...sites].sort(([a],[b])=>order(a,b));
  const represented=groups.flatMap(([,rows])=>rows);
  return {source:data.evidence,count:groups.length,total:stats(represented,data),alerts:Object.fromEntries(warnings),
    sites:groups.slice(0,amount).map(([site,rows])=>({site,...stats(rows,data)}))};
}
