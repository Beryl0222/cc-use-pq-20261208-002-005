import type {Action,Amount,Document,Entity,Fragment,Window} from '../core/model.js';
import {order} from '../core/value.js';
import {folded,spanFor,type Segment} from './segments.js';

type Entry={term:string;entities:Entity[]};
export function dictionary(entities:Entity[]){
  const bank=new Map<string,Entity[]>();
  for (const entity of entities){
    for (const raw of [entity.name,...entity.aliases]){
      const key=folded(raw).toLowerCase();
      const rows=bank.get(key)??[];
      if (!rows.some(row=>row.id===entity.id)) rows.push(entity);
      bank.set(key,rows);
    }
  }
  const grouped=new Map<string,Entry[]>();
  for (const [term,items] of bank){
    const group=grouped.get(term[0])??[];
    grouped.set(term[0],group);
    group.push({term,entities:items});
  }
  for (const rows of grouped.values()){
    rows.sort((a,b)=>b.term.length-a.term.length||order(a.term,b.term));
  }
  return grouped;
}
export function mentions(doc:Document,part:Segment,index:ReturnType<typeof dictionary>){
  const input=part.masked.toLowerCase();
  const found:Array<{at:Fragment;options:Entity[]}>=[];
  for (let cursor=0;cursor<input.length;){
    const candidates=index.get(input[cursor]);
    const chosen=candidates?.find(item=>input.startsWith(item.term,cursor));
    if (!chosen){
      cursor++;
      continue;
    }
    const fromSite=chosen.entities.filter(item=>doc.site===null||item.site===doc.site);
    found.push({at:spanFor(doc,part,cursor,chosen.term.length),options:fromSite});
    cursor+=chosen.term.length;
  }
  return found;
}

const triggers:ReadonlyArray<readonly [Action,RegExp]>=[
  ['increase',/增加用电|增加负荷|提高充电|扩大充电|提高用电|增加充电/g],
  ['reduce',/降低用电|降低负荷|缩减用电|削减负荷|减少用电|降低充电/g]
];
export function operations(doc:Document,part:Segment){
  return triggers.flatMap(([action,re])=>[...part.masked.matchAll(re)].map(hit=>({
    action,
    index:hit.index!,
    at:spanFor(doc,part,hit.index!,hit[0].length)
  }))).sort((a,b)=>a.index-b.index);
}
export function quoteHasAction(part:Segment){
  return part.interior.some(fragment=>triggers.some(([,pattern])=>
    new RegExp(pattern.source).test(folded(fragment.quote))));
}

function minutes(raw:string){
  const [hour,minute]=raw.split(':').map(Number);
  if (hour===24&&minute===0) return 1440;
  return hour>=0&&hour<24&&minute>=0&&minute<60?hour*60+minute:null;
}
const clockRange=/(?:从)?(\d{1,2}:\d{2})\s*(?:至|到|-|~|—)\s*(\d{1,2}:\d{2})/g;
export function times(doc:Document,part:Segment){
  const found:Array<{at:Fragment;value:Window|null}>=[];
  for (const candidate of part.masked.matchAll(clockRange)){
    const from=minutes(candidate[1]);
    const through=minutes(candidate[2]);
    const value=from!==null&&through!==null&&through>from?{from,through}:null;
    found.push({at:spanFor(doc,part,candidate.index!,candidate[0].length),value});
  }
  return found;
}

const amountRe=/(?:(不少于|至少|不低于|不超过|最多|至多)\s*)?(\d+(?:\.\d{1,3})?)\s*(兆瓦|千瓦|瓦|[mMkK]?[wW])(?!\s*(?:小时|时|[hH]|\d|\.))/g;
const factors:Record<string,number>={'兆瓦':1000000,mw:1000000,'千瓦':1000,kw:1000,'瓦':1,w:1};
function asWatts(value:string,unit:string){
  const [whole,decimal='']=value.split('.');
  const count=Number(whole+decimal);
  const w=count*factors[unit]/10**decimal.length;
  return Number.isSafeInteger(w)&&w>0&&w<=1e9?w:null;
}
export function amounts(doc:Document,part:Segment){
  const found:Array<{at:Fragment;value:Amount|null}>=[];
  for (const hit of part.masked.matchAll(amountRe)){
    const evidence=spanFor(doc,part,hit.index!,hit[0].length);
    const watts=asWatts(hit[2],hit[3].toLowerCase());
    const relation=hit[1]===undefined?'exact':/至少|不少于|不低于/.test(hit[1])?'minimum':'maximum';
    const value:Amount|null=watts===null?null:{watts,relation,evidence};
    found.push({at:evidence,value});
  }
  return found;
}
export function clockLabel(minute:number){
  const h=String(Math.floor(minute/60)).padStart(2,'0');
  const m=String(minute%60).padStart(2,'0');
  return h+':'+m;
}
export function describeWindow(window:Window){
  return clockLabel(window.from)+'–'+clockLabel(window.through);
}
