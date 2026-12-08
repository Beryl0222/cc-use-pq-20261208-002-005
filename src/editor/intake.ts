import type {Analysis,Document,Entity,SourceBook} from '../core/model.js';
import {analyze} from '../matching/case.js';
import {digest,hash,list,need,object,order,ref,shape,unique} from '../core/value.js';

function itemId(raw:unknown){
  return ref(object(raw).id,'登记号');
}
function conflict(key:string,detail:string){
  return {key,detail};
}
function insertDocuments(book:SourceBook,raw:unknown[]){
  const original=new Map(book.documents.map(v=>[v.id,v]));
  const conflicts=[];
  const kept=[];
  const appended=[];
  for (const row of raw){
    const key=itemId(row);
    const prior=original.get(key);
    if (!prior){
      appended.push(row);
      continue;
    }
    if (digest(prior)===digest(row)) kept.push(key);
    else conflicts.push(conflict(key,'该文档编号已经登记，改稿需要独立编号和上一版指向'));
  }
  return {conflicts,kept,appended};
}

function references(docs:Document[],additions:unknown[]){
  const recorded=new Set(docs.map(row=>row.id));
  const given=new Set(additions.map(itemId));
  const blocked=[];
  for (const raw of additions){
    const row=object(raw);
    if (row.parent===null) continue;
    const target=ref(row.parent,'上一版');
    if (!recorded.has(target)&&!given.has(target)){
      blocked.push({document:itemId(raw),missingParent:target});
    }
  }
  return blocked;
}

export function propose(data:Analysis,raw:unknown){
  const q=shape(raw,['caseId','base','id','documents']);
  const id=ref(q.id,'导入批号');
  need(q.caseId===data.book.caseId&&hash(q.base)===data.evidence,'intake-edition','导入批次针对另一版资料册');
  const target=unique(list(q.documents,1,300,row=>row),itemId);
  const result=insertDocuments(data.book,target);
  const waiting=references(data.book.documents,result.appended);
  if (result.conflicts.length||waiting.length){
    return {id,accepted:false,conflicts:result.conflicts,waiting,kept:result.kept,appended:[],analysis:data};
  }
  const value={...data.book,documents:[...data.book.documents,...result.appended]};
  const analysis=analyze(value);
  return {id,accepted:true,conflicts:[],waiting,kept:result.kept,appended:result.appended.map(itemId),analysis};
}

function entries(row:Entity){
  return [row.name,...row.aliases];
}

export function entityChanges(before:Analysis,after:Analysis){
  need(before.book.caseId===after.book.caseId,'case','只能对比同一资料册的资源词表');
  const former=new Map(before.book.entities.map(row=>[row.id,row]));
  const current=new Map(after.book.entities.map(row=>[row.id,row]));
  const memberships=new Map<string,string[]>();
  for (const row of after.book.entities){
    for (const term of entries(row)){
      const key=term.trim().toLowerCase();
      const values=memberships.get(key)??[];
      values.push(row.id);
      memberships.set(key,values);
    }
  }
  const liveFacts=new Map<string,string[]>();
  for (const row of before.facts){
    const list=liveFacts.get(row.entity)??[];
    list.push(row.id);
    liveFacts.set(row.entity,list);
  }
  const updates=[];
  for (const id of [...new Set([...former.keys(),...current.keys()])].sort(order)){
    const left=former.get(id);
    const right=current.get(id);
    if (left&&right&&digest(left)===digest(right)) continue;
    const was=left?entries(left):[];
    const now=right?entries(right):[];
    const introduced=now.filter(key=>!was.includes(key));
    updates.push({id,prior:left??null,current:right??null,introduced,retired:was.filter(key=>!now.includes(key)),
      ambiguity:introduced.flatMap(key=>{
        const matches=memberships.get(key.trim().toLowerCase())??[];
        return matches.length>1?[{key,matches}]:[];
      }),
      previouslyLinked:liveFacts.get(id)??[]});
  }
  return {caseId:before.book.caseId,from:before.evidence,to:after.evidence,updates};
}
