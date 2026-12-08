import type {Analysis} from './model.js';
import {activeAt} from './input.js';
import {day,int,need,order,ref,shape} from './value.js';

function dates(from:string,count:number){
  const start=Date.parse(from+'T00:00:00Z');
  return Array.from({length:count},(_,i)=>new Date(start+86400000*i).toISOString().slice(0,10));
}
function roleCount(rows:Array<{role:string}>){
  const count:Record<string,number>={notice:0,reply:0,memo:0};
  for (const row of rows) count[row.role]++;
  return count;
}
export function sourceCalendar(data:Analysis,raw:unknown){
  const q=shape(raw,['from','count'],['site']);
  const start=day(q.from);
  const count=int(q.count,1,90,'天数');
  const site=q.site===undefined?null:ref(q.site,'场站');
  need(site===null||data.book.entities.some(row=>row.site===site),'site','没有指定场站');
  const rows=dates(start,count);
  need(rows.at(-1)!.startsWith('20'),'date-range','查询超出业务日期上限');
  const allowed=(value:{site:string|null})=>site===null||value.site===site;
  const samples=rows.map(on=>{
    const published=data.book.documents.filter(row=>row.day===on&&allowed(row));
    const visible=activeAt(data.book,on).filter(allowed);
    return {on,declared:roleCount(published),available:roleCount(visible),
      revised:published.filter(row=>row.parent!==null&&!row.removed).map(row=>row.id).sort(order),
      withdrawals:published.filter(row=>row.removed).map(row=>row.id).sort(order)};
  });
  return {caseId:data.book.caseId,source:data.evidence,site,days:samples};
}

export function sourceDates(data:Analysis,raw:unknown){
  const q=shape(raw,['version']);
  const version=ref(q.version,'文书系列');
  const docs=data.book.documents.filter(row=>row.version===version);
  need(docs.length>0,'version','找不到文书系列');
  const byParent=new Map(docs.map(doc=>[doc.parent,doc]));
  const result=[];
  let current=byParent.get(null);
  while (current){
    const next=byParent.get(current.id);
    result.push({
      id:current.id,
      from:current.day,
      through:next?.day??null,
      withdrawn:current.removed,
      previous:current.parent,
      successor:next?.id??null,
      visibleForHistoricalDates:!current.removed&&(!next||next.day>current.day)
    });
    current=next;
  }
  return {version,source:data.evidence,rows:result};
}
