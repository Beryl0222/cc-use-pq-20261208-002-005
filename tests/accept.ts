import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {book} from './sample.js';

function exercise(path:string){
  const file=(part:string)=>join(path,part+'.json');
  const write=(name:string,v:unknown)=>writeFileSync(file(name),JSON.stringify(v),'utf8');
  const read=(name:string)=>JSON.parse(readFileSync(file(name),'utf8'));
  function run(action:string,args:string[],name:string,created=true){
    const raw=execFileSync(process.execPath,['dist/src/main.js',action,...args.map(file),'--out',file(name)],
      {encoding:'utf8'});
    assert.equal(JSON.parse(raw).created,created);
    return read(name);
  }
  write('source',book());
  const base=run('analyze',['source'],'desk');
  const states=base.decisions.map((row:{stage:string})=>row.stage);
  assert.deepEqual(states,['covered','partial']);
  run('analyze',['source'],'desk',false);
  write('filter',{title:'editor'});
  const empty=run('brief',['desk','filter'],'uncleared');
  assert.equal(empty.total,0);
  write('request',{ticket:'first-sheet',size:1});
  const form=run('ticket',['desk','request'],'sheet');
  assert.equal(form.rows[0].source.document,'n1');
  const at='2026-12-08T04:00:00.000Z';
  write('response',{ticket:form.ticket,fingerprint:form.fingerprint,reviewer:'editor-1',at,answers:[
    {target:form.rows[0].target,action:'confirm',note:'已核对两封文书原句'}
  ]});
  const reviewed=run('receive',['desk','sheet','response'],'reviewed');
  assert.equal(reviewed.reviews.length,1);
  assert.equal(reviewed.reviews[0].evidence,form.rows[0].evidence);
  const released=run('brief',['reviewed','filter'],'cleared');
  assert.equal(released.total,1);
  assert.equal(released.excluded,1);
  assert.equal(released.items[0].conclusion.watts,12000);

  write('export-plan',{edition:'release-alpha',issued:at,items:[form.rows[0].target]});
  const packed=run('archive',['reviewed','export-plan'],'delivery');
  const result=run('verify',['reviewed','delivery'],'verified');
  assert.equal(result.current,true);
  assert.equal(result.documentCount,2);
  assert.equal(packed.rows[0].request.location.quote,book().documents[0].body.slice(0,-1));
  const responseText=book().documents.find(row=>row.id==='r1')!.body;
  const location=packed.rows[0].reply.location;
  assert.equal(responseText.slice(location.start,location.end),location.quote);
  const blocked=spawnSync(process.execPath,['dist/src/main.js','archive',file('desk'),file('export-plan')],{encoding:'utf8'});
  assert.equal(blocked.status,2);
  assert.equal(JSON.parse(blocked.stderr).error,'export-state');
  console.log(JSON.stringify({ok:true,confirmed:released.total,excluded:released.excluded,archive:packed.seal}));
}
const directory=mkdtempSync(join(tmpdir(),'local-notice-test-'));
try {
  exercise(directory);
} finally {
  rmSync(directory,{recursive:true,force:true});
}
