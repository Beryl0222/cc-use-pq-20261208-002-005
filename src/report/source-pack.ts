import type {Analysis,Fragment} from '../core/model.js';
import {fragment} from '../core/input.js';
import {digest,int,list,mapBy,need,order,ref,shape,unique} from '../core/value.js';

function cite(data:Analysis,raw:unknown){
  const q=shape(raw,['document','start','end']);
  const id=ref(q.document,'文档');
  const doc=data.book.documents.find(row=>row.id===id);
  need(doc,'source','无法找到引文文档');
  const start=int(q.start,0,doc.body.length-1,'引文起点');
  const end=int(q.end,start+1,doc.body.length,'引文终点');
  return fragment(doc,start,end);
}
function key(a:Fragment){
  return [a.document,a.start,a.end].join('/');
}
function roles(data:Analysis,cite:Fragment){
  const found=[];
  for (const row of data.facts){
    if (row.document!==cite.document||cite.start>=row.source.end||cite.end<=row.source.start) continue;
    const range=[['source',row.source],['time',row.windowEvidence],['entity',row.entityEvidence],
      ['action',row.actionEvidence],['power',row.amount?.evidence]] as const;
    const fields=range.flatMap(([field,p])=>p&&p.start<cite.end&&cite.start<p.end?
      [{field,covered:cite.start<=p.start&&cite.end>=p.end}]:[]);
    found.push({id:row.id,fields});
  }
  return found;
}
export function sourcePack(data:Analysis,raw:unknown){
  const q=shape(raw,['id','quotes'],['radius']);
  const id=ref(q.id,'材料包');
  const radius=int(q.radius??8,0,100,'引文周围字数');
  const chosen=unique(list(q.quotes,1,350,row=>cite(data,row)),key)
    .sort((a,b)=>order(a.document,b.document)||a.start-b.start||a.end-b.end);
  const bank=mapBy(data.book.documents,row=>row.id);
  const rows=chosen.map(at=>{
    const doc=bank.get(at.document)!;
    const start=Math.max(0,at.start-radius);
    const end=Math.min(doc.body.length,at.end+radius);
    return {at,context:fragment(doc,start,end),docKind:doc.role,
      sourceDigest:digest(doc.body),available:data.active.includes(doc.id),links:roles(data,at)};
  });
  const result={caseId:data.book.caseId,id,source:data.evidence,rows};
  return {...result,signature:digest(result)};
}
