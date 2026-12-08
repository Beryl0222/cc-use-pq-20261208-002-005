import {activeAt,parseBook} from '../core/input.js';
import type {Analysis,Decision,Review,SourceBook} from '../core/model.js';
import {digest,hash,iso,label,list,mapBy,need,options,order,ref,shape,unique} from '../core/value.js';
import {recognize} from '../language/recognize.js';
import {coverage} from './coverage.js';

export function analyze(raw:unknown,on?:string):Analysis{
  return atDate(parseBook(raw),on);
}
export function atDate(book:SourceBook,on?:string):Analysis{
  const documents=activeAt(book,on);
  const {facts,alerts}=recognize(book,documents);
  const decisions=coverage(facts);
  const value={book,active:documents.map(doc=>doc.id),facts,alerts,decisions};
  return {...value,evidence:digest(value),reviews:[]};
}
export function evidence(analysis:Analysis,entry:Decision){
  const bank=mapBy(analysis.facts,row=>row.id);
  const notice=bank.get(entry.request)!;
  const replies=analysis.facts.filter(fact=>fact.role==='reply'&&fact.entity===notice.entity&&
    ['offer','refusal'].includes(fact.stance));
  const sources=mapBy(analysis.book.documents,row=>row.id);
  const binding=[notice,...replies].map(fact=>({fact,document:digest(sources.get(fact.document))}));
  return digest({decision:entry,caseId:analysis.book.caseId,zone:analysis.book.zone,binding});
}

function review(raw:unknown):Review{
  const d=shape(raw,['target','evidence','reviewer','action','note','at']);
  return {
    target:ref(d.target,'答复判定'),
    evidence:hash(d.evidence),
    reviewer:ref(d.reviewer,'核对人'),
    action:options(d.action,['confirm','hold'],'决定'),
    note:label(d.note,'核对意见',800),
    at:iso(d.at)
  };
}
export function applyReviews(base:Analysis,raw:unknown){
  const input=unique(list(raw,0,5000,review),row=>row.target);
  const known=mapBy(base.decisions,row=>row.id);
  const old=mapBy(base.reviews,row=>row.target);
  for (const proposed of input){
    const entry=known.get(proposed.target);
    need(entry&&evidence(base,entry)===proposed.evidence,'stale','核对对象或出处已改变');
    need(proposed.action==='hold'||entry.stage==='covered','scope','只有完整答复可确认，其他结论可以暂扣');
    const prior=old.get(proposed.target);
    need(!prior||digest(prior)===digest(proposed),'conflicting-review','同一结论已有不同核对意见');
    old.set(proposed.target,proposed);
  }
  return {...base,reviews:[...old.values()].sort((a,b)=>order(a.target,b.target))};
}
export function readAnalysis(raw:unknown){
  const data=shape(raw,['book','active','facts','alerts','decisions','evidence','reviews']);
  const rebuilt=analyze(data.book);
  const actual={...rebuilt,reviews:data.reviews};
  need(digest(actual)===digest(data),'integrity','台账的派生结果与文档不一致');
  return applyReviews(rebuilt,data.reviews);
}
export function reviewState(data:Analysis,entry:Decision){
  const decision=data.reviews.find(row=>row.target===entry.id);
  if (decision?.action==='confirm') return 'confirmed';
  if (decision?.action==='hold') return 'held';
  return entry.stage==='covered'?'reviewable':'unresolved';
}
