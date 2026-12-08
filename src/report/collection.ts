import type {Analysis,Requirement} from '../core/model.js';
import {overlap,window} from '../core/input.js';
import {int,list,mapBy,need,options,order,ref,shape,unique} from '../core/value.js';
import {describeWindow} from '../language/expressions.js';
import {reviewState} from '../matching/case.js';

function describe(claim:Requirement){
  return {id:claim.id,from:claim.document,period:describeWindow(claim.window),action:claim.action,
    stance:claim.stance,source:claim.source,entityEvidence:claim.entityEvidence,amount:claim.amount};
}
function reliable(desk:Analysis,all:Requirement[]){
  const decisions=mapBy(desk.decisions,row=>row.request);
  return all.flatMap(claim=>{
    const d=decisions.get(claim.id);
    if (!d) return [];
    return [{
      notice:describe(claim),decision:d.id,reply:d.reply,research:reviewState(desk,d),
      resolution:d.stage,comparable:d.comparable,reason:d.reason
    }];
  });
}

export function collection(desk:Analysis,raw:unknown){
  const q=shape(raw,['sites'],['period','include','maxEach']);
  const sites=unique(list(q.sites,1,100,row=>ref(row,'场站')),v=>v).sort(order);
  const known=new Set(desk.book.entities.map(row=>row.site));
  need(sites.every(site=>known.has(site)),'sites','场站列表有未登记的场站');
  const scope=q.period===undefined?null:window(q.period);
  const include=options(q.include??'all',['all','requests','nonbinding'],'查询内容');
  const limit=int(q.maxEach??60,1,200,'每场站最多事实');
  const entities=mapBy(desk.book.entities,row=>row.id);
  const rows=sites.map(site=>{
    const all=desk.facts.filter(claim=>entities.get(claim.entity)!.site===site&&
      (scope===null||overlap(claim.window,scope)!==null));
    const pending=desk.alerts.filter(v=>desk.book.documents.some(d=>d.id===v.document&&d.site===site))
      .map(v=>({id:v.id,reason:v.code,source:v.at}));
    const requests=all.filter(v=>v.stance==='request');
    const nonbinding=all.filter(v=>v.stance==='uncertain'||v.stance==='quoted');
    return {site,openItems:pending,counts:{statements:all.length,requests:requests.length,nonbinding:nonbinding.length},
      requests:include==='nonbinding'?[]:reliable(desk,requests.slice(0,limit)),
      nonbinding:include==='requests'?[]:nonbinding.slice(0,limit).map(describe)};
  });
  return {source:desk.evidence,scope,rows};
}

export function sharedWording(desk:Analysis,raw:unknown){
  const q=shape(raw,['entity','role'],['limit']);
  const entity=ref(q.entity,'资源');
  need(desk.book.entities.some(v=>v.id===entity),'entity','找不到资源词条');
  const role=options(q.role,['notice','reply','memo'],'文档类型');
  const max=int(q.limit??50,1,200,'结果上限');
  const groups=new Map<string,Requirement[]>();
  for (const row of desk.facts){
    if (row.role!==role||row.entity!==entity) continue;
    const key=row.action+'/'+row.stance+'/'+describeWindow(row.window)+'/'+(row.amount?.watts??'-');
    const list=groups.get(key)??[];
    list.push(row);
    groups.set(key,list);
  }
  const repeated=[...groups].filter(([,rows])=>rows.length>1).sort(([a],[b])=>order(a,b));
  return {entity,role,source:desk.evidence,total:repeated.length,
    groups:repeated.slice(0,max).map(([key,rows])=>({
      key,documents:[...new Set(rows.map(row=>row.document))],statements:rows.map(describe)
    }))};
}
