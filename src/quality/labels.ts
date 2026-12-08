import {actions,stances,type Analysis,type Document,type Fragment,type Window} from '../core/model.js';
import {checkFragment,window} from '../core/input.js';
import {digest,hash,int,list,mapBy,need,options,order,ref,shape,unique} from '../core/value.js';

export interface Coverage {
  document:string;
  range:Fragment;
}
export interface Label extends Coverage {
  id:string;
  entity:string;
  action:typeof actions[number];
  stance:typeof stances[number];
  window:Window;
  watts:number|null;
}
const key=(row:Coverage)=>[row.document,row.range.start,row.range.end].join('/');
export function contains(a:Coverage,b:Coverage){
  return a.document===b.document&&a.range.start<=b.range.start&&b.range.end<=a.range.end;
}
export function intersects(a:Coverage,b:Coverage){
  return a.document===b.document&&a.range.start<b.range.end&&b.range.start<a.range.end;
}
function scope(raw:unknown,docs:Map<string,Document>):Coverage{
  const data=shape(raw,['document','range']);
  const id=ref(data.document,'文档');
  const doc=docs.get(id);
  need(doc,'label-document','人工标注应使用当前版本文档');
  return {document:id,range:checkFragment(doc,data.range)};
}
function annotation(data:Analysis,raw:unknown,docs:Map<string,Document>):Label{
  const row=shape(raw,['id','location','entity','action','stance','window','watts']);
  const entity=ref(row.entity,'资源');
  need(data.book.entities.some(item=>item.id===entity),'label-entity','人工标注引用未知资源');
  return {
    id:ref(row.id,'标注'),
    ...scope(row.location,docs),
    entity,
    action:options(row.action,actions,'动作'),
    stance:options(row.stance,stances,'立场'),
    window:window(row.window),
    watts:row.watts===null?null:int(row.watts,1,1e9,'功率')
  };
}
export function labels(data:Analysis,raw:unknown){
  const q=shape(raw,['id','caseId','source','coverage','labels']);
  const id=ref(q.id,'标注册');
  need(q.caseId===data.book.caseId&&hash(q.source)===data.evidence,'label-source','标注册对应另一个台账');
  const docs=mapBy(data.book.documents.filter(doc=>data.active.includes(doc.id)),row=>row.id);
  const coverage=unique(list(q.coverage,1,4000,v=>scope(v,docs)),key)
    .sort((a,b)=>order(a.document,b.document)||a.range.start-b.range.start||a.range.end-b.range.end);
  for (let i=1;i<coverage.length;i++){
    need(!intersects(coverage[i-1],coverage[i]),'label-overlap','人工检查范围不可互相重叠');
  }
  const entries=unique(list(q.labels,0,5000,v=>annotation(data,v,docs)),v=>v.id);
  unique(entries,v=>[key(v),v.entity,v.action,v.stance,v.window.from,v.window.through,v.watts].join('/'));
  need(entries.every(v=>coverage.some(c=>contains(c,v))),'label-scope','关系标注超出人工覆盖范围');
  const book={id,caseId:data.book.caseId,source:data.evidence,coverage,entries:entries.sort((a,b)=>order(a.id,b.id))};
  return {...book,fingerprint:digest(book)};
}
