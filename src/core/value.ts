import {createHash} from 'node:crypto';
export class Issue extends Error {
  constructor(readonly code:string,message:string) { super(message); }
}
export function need(condition:unknown,code:string,message:string):asserts condition {
  if (!condition) throw new Issue(code,message);
}
export function object(raw:unknown){
  need(raw&&typeof raw==='object'&&!Array.isArray(raw),'shape','需要 JSON 对象');
  return raw as Record<string,unknown>;
}
export function shape(raw:unknown,required:string[],optional:string[]=[]){
  const data=object(raw);
  for (const name of required){
    need(Object.hasOwn(data,name),'required','缺少字段 '+name);
  }
  for (const name of Object.keys(data)){
    need(required.includes(name)||optional.includes(name),'unknown','不支持字段 '+name);
  }
  return data;
}
export function body(raw:unknown,name:string,max=50000){
  need(typeof raw==='string'&&raw.trim().length>0&&raw.length<=max&&!/[\x00\ufeff]/.test(raw),
    'text','无效文本 '+name);
  return raw;
}
export function label(raw:unknown,name:string,max=180){
  const v=body(raw,name,max).trim();
  need(!/[\x00-\x1f\x7f]/.test(v),'label','字段不应含控制字符 '+name);
  return v;
}
export function ref(raw:unknown,name:string){
  need(typeof raw==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(raw),'ref','无效编号 '+name);
  return raw;
}
export function options<T extends string>(raw:unknown,values:readonly T[],name:string):T{
  need(values.some(v=>v===raw),'option','无效选项 '+name);
  return raw as T;
}
export function int(raw:unknown,min:number,max:number,name:string){
  need(typeof raw==='number'&&Number.isSafeInteger(raw)&&raw>=min&&raw<=max,'range','数值超出范围 '+name);
  return raw;
}
export function list<T>(raw:unknown,min:number,max:number,read:(row:unknown)=>T){
  need(Array.isArray(raw)&&raw.length>=min&&raw.length<=max,'list','列表数量超出范围');
  return raw.map(read);
}
export function unique<T>(rows:T[],key:(row:T)=>string){
  const seen=new Set<string>();
  for (const row of rows){
    const id=key(row);
    need(!seen.has(id),'duplicate','重复编号 '+id);
    seen.add(id);
  }
  return rows;
}
export function mapBy<T>(rows:readonly T[],key:(row:T)=>string){
  return new Map(rows.map(row=>[key(row),row]));
}
export function sortedKeys(o:Record<string,unknown>){
  return Object.keys(o).sort();
}
export function order(a:string,b:string){
  return a<b?-1:a>b?1:0;
}
function canonical(v:unknown):unknown{
  if (Array.isArray(v)) return v.map(canonical);
  if (v===null||typeof v!=='object') return v;
  const data=v as Record<string,unknown>;
  return Object.fromEntries(sortedKeys(data).map(k=>[k,canonical(data[k])]));
}
export function digest(v:unknown){
  return createHash('sha256').update(JSON.stringify(canonical(v)),'utf8').digest('hex');
}
export function hash(raw:unknown){
  need(typeof raw==='string'&&/^[a-f0-9]{64}$/.test(raw),'hash','无效内容摘要');
  return raw;
}
export function day(raw:unknown){
  need(typeof raw==='string'&&/^20\d\d-\d\d-\d\d$/.test(raw),'date','日期格式错误');
  const date=new Date(raw+'T00:00:00Z');
  need(Number.isFinite(date.valueOf())&&date.toISOString().slice(0,10)===raw,'date','日期不存在');
  return raw;
}
export function iso(raw:unknown){
  need(typeof raw==='string'&&/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(raw),
    'time','时间戳须使用 UTC');
  const date=new Date(raw);
  need(Number.isFinite(date.valueOf())&&date.toISOString()===raw,'time','时间戳不存在');
  return raw;
}
export function lowerBound<T>(rows:readonly T[],value:number,get:(row:T)=>number){
  let low=0;
  let high=rows.length;
  while (low<high){
    const middle=(low+high)>>>1;
    if (get(rows[middle])<value) low=middle+1;
    else high=middle;
  }
  return low;
}
