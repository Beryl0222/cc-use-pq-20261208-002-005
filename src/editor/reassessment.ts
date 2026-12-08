import type {Analysis,Decision,Requirement} from '../core/model.js';
import {digest,need,order} from '../core/value.js';
import {applyReviews,evidence,reviewState} from '../matching/case.js';

function basic(row:Requirement){
  return [row.entity,row.role,row.action,row.stance,row.window.from,row.window.through,
    row.amount?.relation??'',row.amount?.watts??''].join('/');
}
function join(data:Analysis){
  const notices=new Map(data.facts.map(row=>[row.id,row]));
  const docs=new Map(data.book.documents.map(row=>[row.id,row]));
  const groups=new Map<string,Decision[]>();
  for (const row of data.decisions){
    const request=notices.get(row.request)!;
    const doc=docs.get(request.document)!;
    const key=doc.version+'/'+basic(request);
    const list=groups.get(key)??[];
    list.push(row);
    groups.set(key,list);
  }
  return groups;
}

function changes(before:Analysis,after:Analysis){
  const a=join(before);
  const b=join(after);
  const inserted=[];
  const lost=[];
  const ambiguous=[];
  const matched=[];
  for (const key of new Set([...a.keys(),...b.keys()])){
    const previous=a.get(key)??[];
    const current=b.get(key)??[];
    if (previous.length>1||current.length>1){
      ambiguous.push({key,before:previous.map(v=>v.id),after:current.map(v=>v.id)});
    } else if (!previous.length){
      inserted.push({key,id:current[0].id,stage:current[0].stage});
    } else if (!current.length){
      lost.push({key,id:previous[0].id,stage:previous[0].stage});
    } else {
      const [was]=previous;
      const [now]=current;
      const stable=evidence(before,was)===evidence(after,now);
      matched.push({key,before:was.id,after:now.id,stage:[was.stage,now.stage],
        review:reviewState(before,was),eligible:stable,reason:stable?'same-evidence':'source-or-join-changed'});
    }
  }
  return {inserted,lost,ambiguous,matched};
}

export function reassess(before:Analysis,after:Analysis){
  need(before.book.caseId===after.book.caseId,'case','无法比较不同资料册');
  const report=changes(before,after);
  const history=report.matched.filter(row=>row.eligible).flatMap(row=>{
    const item=before.reviews.find(r=>r.target===row.before);
    return item?[item]:[];
  });
  const current=after.reviews.filter(row=>history.some(r=>r.target===row.target));
  const conflict=current.filter(row=>history.some(r=>r.target===row.target&&digest(row)!==digest(r)));
  need(!conflict.length,'review-conflict','新台账已有冲突的核对意见');
  const review=applyReviews(after,history);
  return {
    before:before.evidence,
    after:after.evidence,
    report,
    carried:history.map(row=>row.target).sort(order),
    reopened:report.matched.filter(row=>!row.eligible&&['held','confirmed'].includes(row.review)).map(row=>row.after),
    analysis:review
  };
}
