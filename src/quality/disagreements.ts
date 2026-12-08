import type {Analysis} from '../core/model.js';
import {digest,int,need,options,order,shape} from '../core/value.js';
import {contains,intersects,labels,type Coverage,type Label} from './labels.js';

function summary(row:Label){
  return {id:row.id,document:row.document,range:row.range,entity:row.entity,action:row.action,
    stance:row.stance,window:row.window,watts:row.watts};
}
function differences(a:Label,b:Label){
  const changed=[];
  if (a.range.start!==b.range.start||a.range.end!==b.range.end) changed.push('range');
  if (a.entity!==b.entity) changed.push('entity');
  if (a.action!==b.action) changed.push('action');
  if (a.stance!==b.stance) changed.push('stance');
  if (a.window.from!==b.window.from||a.window.through!==b.window.through) changed.push('window');
  if (a.watts!==b.watts) changed.push('quantity');
  return changed;
}
function collect(a:Label[],b:Label[],coverA:Coverage[],coverB:Coverage[]){
  const first=a.map(row=>({row,relations:b.filter(other=>intersects(row,other))}));
  const second=b.map(row=>({row,relations:a.filter(other=>intersects(row,other))}));
  const rows=[];
  const paired=new Set<string>();
  for (const pair of first){
    const peers=pair.relations;
    const other=peers.length===1?peers[0]:null;
    const single=other&&second.find(row=>row.row.id===other.id)?.relations.length===1;
    if (!other||!single){
      const status=peers.length?'several':coverB.some(v=>contains(v,pair.row))?'left-only':'left-outside';
      rows.push({status,left:[summary(pair.row)],right:peers.map(summary),differences:[]});
      peers.forEach(peer=>paired.add(peer.id));
      continue;
    }
    paired.add(other.id);
    const diff=differences(pair.row,other);
    rows.push({status:diff.length?'different':'same',left:[summary(pair.row)],right:[summary(other)],differences:diff});
  }
  for (const pair of second){
    if (paired.has(pair.row.id)) continue;
    const status=coverA.some(v=>contains(v,pair.row))?'right-only':'right-outside';
    rows.push({status,left:[],right:[summary(pair.row)],differences:[]});
  }
  return rows.sort((a,b)=>{
    const left=a.left[0]??a.right[0];
    const right=b.left[0]??b.right[0];
    return order(left.document,right.document)||left.range.start-right.range.start||order(left.id,right.id);
  });
}
export function disagreement(data:Analysis,left:unknown,right:unknown,raw:unknown){
  const before=labels(data,left);
  const after=labels(data,right);
  need(before.id!==after.id,'annotation-book','需要两份独立编号的标注册');
  const select=shape(raw,[],['mode','offset','size']);
  const mode=options(select.mode??'differences',['all','differences'],'比较范围');
  const offset=int(select.offset??0,0,10000,'起始位置');
  const size=int(select.size??50,1,200,'每页条数');
  const rows=collect(before.entries,after.entries,before.coverage,after.coverage);
  const summary:Record<string,number>={};
  for (const row of rows) summary[row.status]=(summary[row.status]??0)+1;
  const chosen=mode==='all'?rows:rows.filter(row=>row.status!=='same');
  const items=chosen.slice(offset,offset+size);
  const body={left:before.fingerprint,right:after.fingerprint,summary,total:chosen.length,items,
    next:offset+items.length<chosen.length?offset+items.length:null};
  return {...body,fingerprint:digest(body)};
}
