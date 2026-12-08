import {assets,roles,type Document,type Entity,type SourceBook,type Window} from './model.js';
import {body,day,int,label,list,mapBy,need,options,order,ref,shape,unique} from './value.js';

export function fragment(document:Document,start:number,end:number){
  need(Number.isInteger(start)&&Number.isInteger(end)&&start>=0&&start<end&&end<=document.body.length,
    'offset','原文位置超出正文');
  return {document:document.id,start,end,quote:document.body.slice(start,end)};
}
export function checkFragment(document:Document,raw:unknown){
  const row=shape(raw,['start','end','quote']);
  const result=fragment(document,int(row.start,0,document.body.length,'起点'),
    int(row.end,0,document.body.length,'终点'));
  need(result.quote===row.quote,'excerpt','引文与原文位置不符');
  return result;
}
function entity(raw:unknown):Entity{
  const row=shape(raw,['id','kind','site','name','aliases']);
  const name=label(row.name,'资源名称',40);
  const aliases=unique(list(row.aliases,0,32,v=>label(v,'资源简称',40)),v=>v.toLowerCase());
  need(aliases.every(v=>v.toLowerCase()!==name.toLowerCase()),'alias','简称重复于资源名称');
  return {
    id:ref(row.id,'资源编号'),
    kind:options(row.kind,assets,'资源类型'),
    site:ref(row.site,'场站'),
    name,
    aliases
  };
}
function document(raw:unknown):Document{
  const row=shape(raw,['id','version','role','site','parent','day','removed','body']);
  need(typeof row.removed==='boolean','withdrawn','撤回字段须为布尔值');
  return {
    id:ref(row.id,'文档编号'),
    version:ref(row.version,'消息系列'),
    role:options(row.role,roles,'文档类型'),
    site:row.site===null?null:ref(row.site,'场站'),
    parent:row.parent===null?null:ref(row.parent,'上一版'),
    day:day(row.day),
    removed:row.removed,
    body:body(row.body,'正文')
  };
}
function validateVersion(docs:Document[]){
  const byId=mapBy(docs,row=>row.id);
  const successors=new Map<string,string>();
  const roots=new Set<string>();
  for (const doc of docs){
    if (!doc.parent){
      need(!roots.has(doc.version)&&!doc.removed,'versions','文档系列需有唯一的有效首版');
      roots.add(doc.version);
      continue;
    }
    const old=byId.get(doc.parent);
    need(old&&old.version===doc.version&&old.role===doc.role&&old.site===doc.site,
      'parent','上一版不属于同一文档系列');
    need(old.day<=doc.day,'revision-date','新文档日期早于上一版');
    need(!successors.has(old.id),'revision-fork','同一文档版本有多个直接后继');
    successors.set(old.id,doc.id);
  }
  const reached=new Set<string>();
  for (const doc of docs.filter(row=>row.parent===null)){
    let next:string|undefined=doc.id;
    while (next){
      need(!reached.has(next),'revision-loop','文档系列有回路');
      reached.add(next);
      next=successors.get(next);
    }
  }
  need(reached.size===docs.length,'revision-loop','存在无法回溯至首版的文档');
}
export function parseBook(raw:unknown):SourceBook{
  const data=shape(raw,['caseId','entities','documents','zone']);
  const entities=unique(list(data.entities,1,900,entity),v=>v.id).sort((a,b)=>order(a.id,b.id));
  const documents=unique(list(data.documents,1,600,document),v=>v.id).sort((a,b)=>order(a.id,b.id));
  const sites=new Set(entities.map(row=>row.site));
  for (const doc of documents){
    need(doc.site===null||sites.has(doc.site),'unknown-site','文档所在场站未登记');
  }
  validateVersion(documents);
  return {caseId:ref(data.caseId,'资料册'),zone:int(data.zone,-720,840,'UTC 偏移分钟'),entities,documents};
}
export function activeAt(book:SourceBook,on?:string){
  const cut=on===undefined?null:day(on);
  const available=book.documents.filter(doc=>cut===null||doc.day<=cut);
  const previous=new Set(available.map(row=>row.parent));
  return available.filter(row=>!row.removed&&!previous.has(row.id));
}
export function window(raw:unknown):Window{
  const value=shape(raw,['from','through']);
  const from=int(value.from,0,1439,'起点');
  return {from,through:int(value.through,from+1,1440,'终点')};
}
export function overlap(a:Window,b:Window):Window|null{
  const from=Math.max(a.from,b.from);
  const through=Math.min(a.through,b.through);
  return from<through?{from,through}:null;
}
export function fullyIn(inner:Window,outer:Window){
  return outer.from<=inner.from&&inner.through<=outer.through;
}
