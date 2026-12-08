import type {Alert,Analysis,Decision,Document,Requirement} from '../core/model.js';
import {digest,hash,int,mapBy,need,options,order,ref,shape} from '../core/value.js';
import {reviewState} from '../matching/case.js';

type Question={
  id:string;
  site:string|null;
  document:string;
  priority:number;
  category:'wording'|'reply'|'hold';
  reason:string;
  excerpt:Alert['at'];
  target:string|null
};

function wording(data:Analysis,docs:Map<string,Document>):Question[]{
  return data.alerts.map(v=>({
    id:v.id,document:v.document,site:docs.get(v.document)!.site,
    priority:['broken-quote','unknown-resource','unknown-window'].includes(v.code)?1:2,
    category:'wording',reason:v.code,excerpt:v.at,target:null
  }));
}
function lack(data:Analysis,entry:Decision,facts:Map<string,Requirement>):Question[]{
  const claim=facts.get(entry.request)!;
  const stage=reviewState(data,entry);
  if (stage==='confirmed'||stage==='reviewable') return [];
  const site=data.book.entities.find(row=>row.id===claim.entity)!.site;
  return [{
    id:entry.id,document:claim.document,site,priority:entry.stage==='conflict'?0:stage==='held'?1:2,
    category:stage==='held'?'hold':'reply',reason:entry.reason,excerpt:claim.source,target:entry.id
  }];
}
export function questions(data:Analysis,raw:unknown){
  const q=shape(raw,[],['site','kind','limit','cursor']);
  const site=q.site===undefined?null:ref(q.site,'场站');
  need(site===null||data.book.entities.some(row=>row.site===site),'site','指定场站未登记');
  const kind=options(q.kind??'all',['all','wording','reply','hold'],'待办类别');
  const limit=int(q.limit??30,1,160,'页长');
  const docs=mapBy(data.book.documents,row=>row.id);
  const facts=mapBy(data.facts,row=>row.id);
  const items=[...wording(data,docs),...data.decisions.flatMap(row=>lack(data,row,facts))]
    .filter(row=>(site===null||site===row.site)&&(kind==='all'||kind===row.category))
    .sort((a,b)=>a.priority-b.priority||order(a.document,b.document)||a.excerpt.start-b.excerpt.start||order(a.id,b.id));
  const key=digest({source:data.evidence,review:data.reviews,site,kind});
  let start=0;
  if (q.cursor!==undefined){
    const value=shape(q.cursor,['key','after']);
    need(hash(value.key)===key,'questions-cursor','待办快照已改变');
    start=items.findIndex(row=>row.id===value.after)+1;
    need(start>0,'questions-cursor','上页待办不存在');
  }
  const page=items.slice(start,start+limit);
  return {key,total:items.length,items:page,cursor:start+page.length<items.length?{key,after:page.at(-1)!.id}:null};
}
