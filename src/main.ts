import {commands,recognized} from './commands.js';
import {load,save} from './io/files.js';
import {Issue,need} from './core/value.js';

function help(){
  return {usage:'node dist/src/main.js <命令> <输入 JSON...> [--out 输出 JSON]',
    commands:Object.keys(commands),
    arguments:Object.fromEntries(Object.entries(commands).map(([k,v])=>[k,v.files]))};
}
async function top(argv:string[]){
  if (!argv.length||argv.length===1&&['--help','-h','help'].includes(argv[0])){
    console.log(JSON.stringify(help()));
    return;
  }
  const [command,...paths]=argv;
  need(recognized(command),'command','找不到命令，使用 --help 查看');
  const out=paths.indexOf('--out');
  let destination:string|undefined;
  if (out!==-1){
    need(out===paths.length-2,'arguments','--out 必须位于所有输入之后');
    destination=paths.pop();
    paths.pop();
  }
  const files=commands[command].files;
  need(files.length===paths.length&&paths.every(v=>v.length&&!v.startsWith('-')),'arguments',
    '需要以下文件：'+files.join('、'));
  need(destination===undefined||destination.length>0&&!destination.startsWith('-'),
    'arguments','输出路径不可为空');
  const values=await Promise.all(paths.map(load));
  const result=commands[command].action(values);
  if (destination) console.log(JSON.stringify(await save(destination,result)));
  else console.log(JSON.stringify(result,null,2));
}
top(process.argv.slice(2)).catch((error:unknown)=>{
  process.stderr.write(JSON.stringify({
    error:error instanceof Issue?error.code:'system',
    detail:error instanceof Error?error.message:String(error)
  })+'\n');
  process.exitCode=error instanceof Issue?2:1;
});
