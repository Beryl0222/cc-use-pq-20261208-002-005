import type {Document,Fragment} from '../core/model.js';
import {fragment} from '../core/input.js';

const pairs=new Map([['“','”'],['‘','’'],['「','」'],['『','』'],['《','》'],['（','）'],['(',')']]);
const ends=new Set(pairs.values());
const stops=new Set(['。','；',';','？','?','！','!','\n']);
export function folded(input:string){
  return input.replace(/[！-～]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248)).replaceAll('　',' ');
}
export interface Segment {
  at:Fragment;
  ending:string;
  masked:string;
  interior:Fragment[];
  broken:boolean;
}
interface Mark { at:number; expected:string }
export function segments(doc:Document){
  const text=doc.body;
  const output:Segment[]=[];
  let start=0;
  let trapped=false;
  let inside:Fragment[]=[];
  const stack:Mark[]=[];
  function record(end:number,ending:string){
    let left=start;
    let right=end;
    while (left<right&&/\s/.test(text[left])) left++;
    while (right>left&&/\s/.test(text[right-1])) right--;
    if (left<right){
      const at=fragment(doc,left,right);
      const masked=folded(at.quote).split('');
      for (const item of inside) masked.fill(' ',item.start-left,item.end-left);
      output.push({at,ending,interior:inside,masked:masked.join(''),broken:trapped||stack.length>0});
    }
    start=end+ending.length;
    inside=[];
    trapped=false;
  }
  for (let i=0;i<text.length;i++){
    const c=text[i];
    const top=stack.at(-1);
    if (c===top?.expected){
      const closed=stack.pop()!;
      if (stack.length===0) inside.push(fragment(doc,closed.at,i+1));
      continue;
    }
    const close=pairs.get(c);
    if (close){
      stack.push({at:i,expected:close});
    } else if (ends.has(c)){
      trapped=true;
    } else if (stack.length===0&&stops.has(c)){
      record(i,c);
    }
  }
  record(text.length,'');
  return output;
}

export function spanFor(doc:Document,segment:Segment,at:number,length:number){
  return fragment(doc,segment.at.start+at,segment.at.start+at+length);
}
export function oddSpacing(value:string){
  return folded(value).replace(/\s+/gu,' ').toLowerCase();
}
