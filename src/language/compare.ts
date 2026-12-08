import type {Analysis,Document,Fragment} from '../core/model.js';
import {fragment} from '../core/input.js';
import {int,need,ref,shape} from '../core/value.js';
import {folded} from './segments.js';

type Token={key:string;at:Fragment};
function tokenized(doc:Document){
  const text=folded(doc.body);
  const tokens:Token[]=[];
  for (const match of text.matchAll(/[\p{Script=Han}]|[\p{Script=Latin}\p{N}]+|[^\s]/gu)){
    const start=match.index!;
    tokens.push({key:match[0].toLowerCase(),at:fragment(doc,start,start+match[0].length)});
  }
  return tokens;
}
function score(left:Token[],right:Token[]){
  const n=left.length;
  const m=right.length;
  const stride=m+1;
  const grid=new Uint16Array((n+1)*stride);
  for (let i=n-1;i>=0;i--){
    for (let j=m-1;j>=0;j--){
      const index=i*stride+j;
      grid[index]=left[i].key===right[j].key?grid[index+stride+1]+1:
        Math.max(grid[index+stride],grid[index+1]);
    }
  }
  return {grid,stride,total:grid[0]};
}
function align(left:Token[],right:Token[]){
  const {grid,stride,total}=score(left,right);
  const rows:Array<{kind:'same'|'retired'|'new';before:Fragment[];after:Fragment[]}>=[];
  let i=0;
  let j=0;
  function emit(kind:'same'|'retired'|'new',before?:Token,after?:Token){
    let turn=rows.at(-1);
    if (!turn||turn.kind!==kind){
      turn={kind,before:[],after:[]};
      rows.push(turn);
    }
    if (before) turn.before.push(before.at);
    if (after) turn.after.push(after.at);
  }
  while (i<left.length||j<right.length){
    if (i<left.length&&j<right.length&&left[i].key===right[j].key){
      emit('same',left[i++],right[j++]);
    } else if (j<right.length&&(i===left.length||grid[i*stride+j+1]>grid[(i+1)*stride+j])){
      emit('new',undefined,right[j++]);
    } else {
      emit('retired',left[i++]);
    }
  }
  return {rows,total};
}
function touched(data:Analysis,id:string,ranges:Fragment[]){
  return data.facts.filter(row=>row.document===id&&ranges.some(at=>at.start<row.source.end&&row.source.start<at.end))
    .map(row=>({id:row.id,stance:row.stance,action:row.action,window:row.window,at:row.source}));
}
export function compareText(before:Analysis,after:Analysis,raw:unknown){
  const q=shape(raw,['before','after'],['maximum']);
  const first=before.book.documents.find(row=>row.id===ref(q.before,'前稿'));
  const second=after.book.documents.find(row=>row.id===ref(q.after,'后稿'));
  need(first&&second&&first.version===second.version&&before.book.caseId===after.book.caseId,
    'text-version','必须指定同一资料册同系列的两个文档');
  const focus=tokenized(first);
  const update=tokenized(second);
  const max=int(q.maximum??700,1,1200,'允许的最大词元数');
  need(focus.length<=max&&update.length<=max,'compare-limit','文档过长，请以具体资料段独立比对');
  const result=align(focus,update);
  const edited=result.rows.filter(row=>row.kind!=='same');
  return {documents:[first.id,second.id],size:[focus.length,update.length],unchanged:result.total,
    rows:result.rows,affected:{prior:touched(before,first.id,edited.flatMap(row=>row.before)),
      current:touched(after,second.id,edited.flatMap(row=>row.after))}};
}
