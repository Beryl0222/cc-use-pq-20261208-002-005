import type {Analysis,Requirement} from '../core/model.js';
import {int,need,shape} from '../core/value.js';
import {contains,intersects,labels,type Coverage,type Label} from './labels.js';

function location(fact:Requirement):Coverage{
  return {document:fact.document,range:fact.source};
}
function compare(a:Label,b:Requirement){
  if (a.entity!==b.entity) return 'entity';
  if (a.action!==b.action) return 'action';
  if (a.stance!==b.stance) return 'stance';
  if (a.window.from!==b.window.from||a.window.through!==b.window.through) return 'window';
  if (a.watts!==(b.amount?.watts??null)) return 'quantity';
  if (a.range.start!==b.source.start||a.range.end!==b.source.end) return 'range';
  return null;
}
function ratio(hit:number,total:number){
  return total===0?null:hit/total;
}
function match(entries:Label[],facts:Requirement[]){
  const used=new Set<string>();
  const pairs:Array<{label:string;prediction:string}>=[];
  const missing:Array<{id:string;candidates:Array<{id:string;because:string}>}>=[];
  for (const expected of entries){
    const near=facts.filter(v=>intersects(expected,location(v)));
    const same=near.find(v=>!used.has(v.id)&&compare(expected,v)===null);
    if (!same){
      missing.push({id:expected.id,candidates:near.map(v=>({id:v.id,because:compare(expected,v)??'already-used'}))});
      continue;
    }
    used.add(same.id);
    pairs.push({label:expected.id,prediction:same.id});
  }
  const found=pairs.length;
  const extra=facts.filter(v=>!used.has(v.id)).map(v=>v.id);
  const precision=ratio(found,facts.length);
  const recall=ratio(found,entries.length);
  const score=precision===null||recall===null?null:(precision+recall===0?0:2*precision*recall/(precision+recall));
  return {pairs,missing,extra,total:entries.length,predicted:facts.length,found,precision,recall,f1:score};
}

function split(coverage:Coverage[],facts:Requirement[]){
  const counted:Requirement[]=[];
  const partial:Requirement[]=[];
  let outside=0;
  for (const fact of facts){
    const located=location(fact);
    if (coverage.some(part=>contains(part,located))) counted.push(fact);
    else if (coverage.some(part=>intersects(part,located))) partial.push(fact);
    else outside++;
  }
  return {counted,partial:partial.map(row=>({id:row.id,...location(row)})),outside};
}
export function measure(data:Analysis,raw:unknown){
  const reviewed=labels(data,raw);
  const locations=split(reviewed.coverage,data.facts);
  const considered=data.book.documents.filter(row=>data.active.includes(row.id));
  const roles=new Map(considered.map(row=>[row.id,row.role]));
  const byRole=['notice','reply','memo'].map(role=>({
    role,
    score:match(reviewed.entries.filter(row=>roles.get(row.document)===role),
      locations.counted.filter(row=>row.role===role))
  }));
  return {
    source:data.evidence,labels:reviewed.fingerprint,coverage:reviewed.coverage,
    score:match(reviewed.entries,locations.counted),byRole,
    partial:locations.partial,outside:locations.outside
  };
}
function threshold(raw:unknown){
  need(typeof raw==='number'&&Number.isFinite(raw)&&raw>=0&&raw<=1,'threshold','指标阈值须在 0 到 1');
  return raw;
}
export function gate(data:Analysis,book:unknown,raw:unknown){
  const q=shape(raw,['sampleMinimum','noticeRecall','replyPrecision']);
  const report=measure(data,book);
  const checks=[
    {type:'noticeRecall',expected:threshold(q.noticeRecall),actual:report.byRole[0].score.recall},
    {type:'replyPrecision',expected:threshold(q.replyPrecision),actual:report.byRole[1].score.precision},
    {type:'sampleMinimum',expected:int(q.sampleMinimum,1,5000,'最少样本量'),actual:report.score.total}
  ];
  const failed=checks.filter(item=>item.actual===null||item.actual<item.expected).map(row=>row.type);
  if (report.partial.length) failed.push('partial');
  return {checks,failed,passed:failed.length===0,report};
}
