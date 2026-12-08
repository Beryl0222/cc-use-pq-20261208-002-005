import type {Analysis} from '../core/model.js';
import {digest,int,list,need,order,ref,shape,unique} from '../core/value.js';
import {labels,type Label} from './labels.js';
import {measure} from './measure.js';

function semantic(a:Label,b:Label){
  return a.entity===b.entity&&a.action===b.action&&a.stance===b.stance&&a.watts===b.watts&&
    a.window.from===b.window.from&&a.window.through===b.window.through;
}
type Collected=ReturnType<typeof measure>;
type Pair={before:string;after:string};
function checkPairs(raw:unknown,left:Label[],right:Label[]){
  const a=new Map(left.map(row=>[row.id,row]));
  const b=new Map(right.map(row=>[row.id,row]));
  const accepted=unique(list(raw,1,4000,value=>{
    const item=shape(value,['before','after']);
    const first=ref(item.before,'原标注');
    const second=ref(item.after,'新标注');
    const old=a.get(first);
    const next=b.get(second);
    need(old&&next&&semantic(old,next),'regression-pair','配对必须指向同一事实语义');
    return {before:first,after:second};
  }),v=>v.before);
  return unique(accepted,v=>v.after).sort((a,b)=>order(a.before,b.before));
}
function outcome(pairs:Pair[],before:Collected,after:Collected){
  const found=(row:Collected)=>new Map(row.score.pairs.map(v=>[v.label,v.prediction]));
  const misses=(row:Collected)=>new Map(row.score.missing.map(v=>[v.id,v.candidates]));
  const a=found(before);
  const b=found(after);
  const first=misses(before);
  const second=misses(after);
  const count={preserved:0,regressed:0,improved:0,unmatched:0};
  const rows=pairs.map(pair=>{
    const previous=a.get(pair.before)??null;
    const current=b.get(pair.after)??null;
    const status=previous?(current?'preserved':'regressed'):(current?'improved':'unmatched');
    count[status]++;
    return {...pair,previous,current,status,beforeCandidates:first.get(pair.before)??[],
      afterCandidates:second.get(pair.after)??[]};
  });
  return {count,rows};
}
export function regression(before:Analysis,after:Analysis,leftRaw:unknown,rightRaw:unknown,raw:unknown){
  need(before.book.caseId===after.book.caseId,'regression-case','比较需使用同一资料册');
  const q=shape(raw,['pairs'],['allowed','minimum']);
  const allowed=int(q.allowed??0,0,4000,'允许退步数');
  const minimum=int(q.minimum??1,1,4000,'最少比较标注');
  const left=labels(before,leftRaw);
  const right=labels(after,rightRaw);
  const pairs=checkPairs(q.pairs,left.entries,right.entries);
  const first=measure(before,leftRaw);
  const next=measure(after,rightRaw);
  const {count,rows}=outcome(pairs,first,next);
  const notCompared=(entries:Label[],slots:string[])=>{
    const keys=new Set(slots);
    return entries.filter(item=>!keys.has(item.id)).map(item=>item.id);
  };
  const limits=[];
  if (count.regressed>allowed) limits.push('regressed');
  if (rows.length<minimum) limits.push('low-support');
  if (first.partial.length||next.partial.length) limits.push('partial');
  const result={case:before.book.caseId,from:first.source,to:next.source,count,rows,limits,passed:limits.length===0,
    sample:{size:rows.length,before:(count.preserved+count.regressed)/rows.length,
      after:(count.preserved+count.improved)/rows.length},
    notCompared:{before:notCompared(left.entries,pairs.map(v=>v.before)),
      after:notCompared(right.entries,pairs.map(v=>v.after))}};
  return {...result,fingerprint:digest(result)};
}
