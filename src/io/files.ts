import {constants} from 'node:fs';
import {open,link,unlink,mkdir,realpath} from 'node:fs/promises';
import {basename,dirname,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {Issue,need} from '../core/value.js';

const ceiling=32*1024*1024;
const decoder=new TextDecoder('utf-8',{fatal:true});
function isExists(error:unknown){
  return error instanceof Error&&'code' in error&&error.code==='EEXIST';
}

export async function load(path:string){
  const file=await open(path,constants.O_RDONLY|constants.O_NONBLOCK);
  try {
    const begin=await file.stat({bigint:true});
    need(begin.isFile()&&begin.size>0n&&begin.size<=BigInt(ceiling),'input-size','输入须是可读的普通 JSON 文件');
    const buf=Buffer.alloc(Number(begin.size)+1);
    let length=0;
    while (length<buf.length){
      const {bytesRead}=await file.read(buf,length,buf.length-length,null);
      if (!bytesRead) break;
      length+=bytesRead;
    }
    const end=await file.stat({bigint:true});
    need(length===Number(begin.size)&&begin.mtimeNs===end.mtimeNs&&begin.ctimeNs===end.ctimeNs,
      'input-changed','读取时输入文件发生变化');
    try {
      return JSON.parse(decoder.decode(buf.subarray(0,length))) as unknown;
    } catch {
      throw new Issue('json','输入不是有效的 UTF-8 JSON：'+basename(path));
    }
  } finally {
    await file.close();
  }
}
async function existing(path:string,buffer:Buffer){
  const file=await open(path,constants.O_RDONLY|constants.O_NONBLOCK|constants.O_NOFOLLOW);
  try {
    const stats=await file.stat();
    return stats.isFile()&&stats.size===buffer.length&&(await file.readFile()).equals(buffer);
  } finally {
    await file.close();
  }
}
export async function save(path:string,value:unknown){
  const location=resolve(path);
  await mkdir(dirname(location),{recursive:true});
  const directory=await realpath(dirname(location));
  const name=resolve(directory,basename(location));
  const temporary=resolve(directory,'.draft-'+randomUUID()+'.tmp');
  const contents=Buffer.from(JSON.stringify(value,null,2)+'\n','utf8');
  need(contents.length<=ceiling,'output-size','输出超过文件大小限制');
  const file=await open(temporary,'wx',0o600);
  try {
    try {
      await file.writeFile(contents);
      await file.sync();
    } finally {
      await file.close();
    }
    try {
      await link(temporary,name);
    } catch (error){
      if (!isExists(error)) throw error;
      need(await existing(name,contents),'output-exists','目标位置已有不同文件');
      return {created:false,file:name,bytes:contents.length};
    }
    const parent=await open(directory,'r');
    try {
      await parent.sync();
    } finally {
      await parent.close();
    }
    return {created:true,file:name,bytes:contents.length};
  } finally {
    await unlink(temporary);
  }
}
