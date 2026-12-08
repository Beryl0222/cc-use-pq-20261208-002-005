import {digest,hash,int,list,mapBy,need,options,order,ref,shape,unique} from '../core/value.js';
import {overlap,window} from '../core/input.js';
import type {Analysis,Decision,Document,Requirement} from '../core/model.js';
import {competing} from '../matching/coverage.js';
import {evidence,reviewState} from '../matching/case.js';
import {describeWindow} from '../language/expressions.js';

function material(book:Map<string,Document>,term:Requirement){
  const source=book.get(term.document)!;
  return {
    document:source.id,
    version:source.version,
    capturedOn:source.day,
    extract:term.source,
    entityWords:term.entityEvidence,
    actionWords:term.actionEvidence,
    timeWords:term.windowEvidence,
    quantityWords:term.amount?.evidence??null,
    interpretedWindow:describeWindow(term.window),
    watts:term.amount?.watts??null,
    stance:term.stance
  };
}
function item(data:Analysis,entry:Decision,docs:Map<string,Document>,facts:Map<string,Requirement>){
  const notice=facts.get(entry.request)!;
  const answer=entry.reply?facts.get(entry.reply):null;
  const decision=data.reviews.find(v=>v.target===entry.id)??null;
  return {
    state:reviewState(data,entry),
    conclusion:entry,
    notice:material(docs,notice),
    answer:answer?material(docs,answer):null,
    decision,
    evidence:evidence(data,entry)
  };
}

export function explain(data:Analysis,raw:unknown){
  const q=shape(raw,['id']);
  const id=ref(q.id,'结论');
  const row=data.decisions.find(d=>d.id===id);
  need(row,'decision','找不到结论');
  const docs=mapBy(data.book.documents,v=>v.id);
  const facts=mapBy(data.facts,v=>v.id);
  const included=item(data,row,docs,facts);
  return {...included,
    alternatives:competing(facts.get(row.request)!,data.facts)};
}

function readQuery(raw:unknown){
  const q=shape(raw,['title'],['entities','window','mode','size','cursor']);
  const title=ref(q.title,'简报编号');
  const entities=unique(list(q.entities??[],0,200,value=>ref(value,'资源')),v=>v).sort(order);
  const mode=options(q.mode??'confirmed',['confirmed','internal'],'简报用途');
  const selected=q.window===undefined?null:window(q.window);
  const size=int(q.size??50,1,200,'页长');
  return {query:{title,entities,mode,window:selected},size,cursor:q.cursor};
}
export function brief(data:Analysis,raw:unknown){
  const {query,size,cursor}=readQuery(raw);
  const docs=mapBy(data.book.documents,row=>row.id);
  const facts=mapBy(data.facts,row=>row.id);
  need(query.entities.every(id=>data.book.entities.some(row=>row.id===id)),
    'missing-entity','简报包含未登记的资源');
  const all=data.decisions.filter(row=>{
    const claim=facts.get(row.request)!;
    return (!query.entities.length||query.entities.includes(claim.entity))&&
      (!query.window||overlap(claim.window,query.window)!==null);
  });
  const admissible=all.filter(row=>query.mode==='internal'||reviewState(data,row)==='confirmed');
  const marker=digest({query,source:data.evidence,review:data.reviews});
  let start=0;
  if (cursor!==undefined){
    const value=shape(cursor,['marker','after']);
    need(hash(value.marker)===marker,'brief-cursor','简报快照或筛选已变化');
    start=admissible.findIndex(row=>row.id===value.after)+1;
    need(start>0,'brief-cursor','上一页位置不存在');
  }
  const page=admissible.slice(start,start+size);
  const items=page.map(row=>{
    const info=item(data,row,docs,facts);
    if (query.mode==='internal') return info;
    const {decision,...publicFields}=info;
    return {...publicFields,confirmedAt:decision?.at};
  });
  const body={
    query,
    marker,
    total:admissible.length,
    excluded:all.length-admissible.length,
    items,
    cursor:start+page.length<admissible.length?{marker,after:page.at(-1)!.id}:null
  };
  return {...body,fingerprint:digest(body)};
}
