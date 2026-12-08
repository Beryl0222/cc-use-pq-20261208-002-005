import type {Analysis} from '../core/model.js';
import {int,need,options,ref,shape} from '../core/value.js';
import {amounts,times} from './expressions.js';
import {segments,spanFor} from './segments.js';

export function readings(data:Analysis,raw:unknown){
  const q=shape(raw,['document'],['mode','max']);
  const id=ref(q.document,'文档');
  const source=data.book.documents.find(row=>row.id===id);
  need(source,'document','找不到文档');
  const mode=options(q.mode??'all',['all','unresolved'],'范围');
  const max=int(q.max??120,1,300,'最多段数');
  const issues=data.alerts.filter(row=>row.document===id);
  const facts=data.facts.filter(row=>row.document===id);
  const rows=segments(source).flatMap(segment=>{
    const power=amounts(source,segment);
    const periods=times(source,segment);
    const energy=[...segment.masked.matchAll(/\d+(?:\.\d+)?\s*(?:兆瓦时|千瓦时|瓦时|[mMkK]?[wW][hH])/g)]
      .map(hit=>spanFor(source,segment,hit.index!,hit[0].length));
    if (!power.length&&!periods.length&&!energy.length) return [];
    const notes=issues.filter(row=>row.at.start<segment.at.end&&segment.at.start<row.at.end);
    if (mode==='unresolved'&&!notes.length&&energy.length===0) return [];
    return [{at:segment.at,power,periods,energy,notes,
      accepted:facts.filter(row=>row.source.start===segment.at.start).map(row=>row.id)}];
  });
  return {document:id,active:data.active.includes(id),rows:rows.slice(0,max),total:rows.length};
}
