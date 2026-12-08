import test from 'node:test';
import assert from 'node:assert/strict';
import {analyze,applyReviews,evidence,readAnalysis} from '../src/matching/case.js';
import {inbox,makeTicket,receive} from '../src/editor/handoff.js';
import {append,journal} from '../src/editor/journal.js';
import {reassess} from '../src/editor/reassessment.js';
import {propose,entityChanges} from '../src/editor/intake.js';
import {workload} from '../src/editor/workload.js';
import {Issue} from '../src/core/value.js';
import {answer,blank,book,changed,confirmed,letter} from './sample.js';

test('完整回函和缺前十五分钟的回函得出不同结论',()=>{
  const data=blank();
  const fully=data.decisions.find(v=>v.stage==='covered')!;
  const partly=data.decisions.find(v=>v.stage==='partial')!;
  assert.equal(fully.reason,'exact');
  assert.equal(fully.watts,12000);
  assert.equal(partly.reason,'window');
  assert.deepEqual(partly.comparable,{from:915,through:960});
  assert.notEqual(fully.reply,partly.reply);
  assert.equal(data.facts.find(v=>v.id===fully.reply)?.source.quote+'。',answer);
});

test('只出现报价上限时没有保证最低量，误方向和明确拒绝各有原因',()=>{
  const cases=[
    ['青池电池确认13:00至14:00增加用电不超过12千瓦。','no-explicit-quantity','partial'],
    ['青池电池确认13:00至14:00降低用电12千瓦。','other-direction','conflict'],
    ['青池电池无法13:00至14:00增加用电。','refused','conflict'],
    ['青池电池可能13:00至14:00增加用电12千瓦。','no-reply','unanswered']
  ];
  for (const [reply,reason,state] of cases){
    const data=book();
    data.documents=[data.documents[0],letter('r1','reply',reply)];
    const row=analyze(data).decisions[0];
    assert.equal(row.reason,reason);
    assert.equal(row.stage,state);
    assert.equal(row.watts,null);
  }
});

test('仍有效的两封回函不私自合并，截止当天更新会替代旧版',()=>{
  const example=book();
  example.documents.push(letter('r3','reply',answer));
  const data=analyze(example);
  assert.equal(data.decisions.find(d=>d.stage==='conflict')?.reason,'several-replies');
  const after=changed();
  assert.deepEqual(after.active.includes('r3'),true);
  assert.deepEqual(after.active.includes('r1'),false);
  assert.equal(after.decisions.length,2);
  assert.equal(after.decisions.filter(d=>d.stage==='partial').length,2);
});

test('发单回收保持证据；同一回单再次导入不重复新增',()=>{
  const base=blank();
  const sheet=makeTicket(base,{ticket:'desk-a',size:1});
  const first=sheet.rows[0];
  assert.equal(first.source.document,'n1');
  const at='2026-12-08T04:00:00.000Z';
  const form={ticket:sheet.ticket,fingerprint:sheet.fingerprint,reviewer:'staff',at,
    answers:[{target:first.target,action:'confirm',note:'已核对'}]};
  const initial=receive(base,sheet,form);
  assert.equal(initial.applied,1);
  assert.equal(initial.analysis.reviews[0].evidence,first.evidence);
  assert.equal(receive(initial.analysis,sheet,form).applied,0);
  assert.equal(inbox(initial.analysis,{state:'confirmed'}).items[0].current?.reviewer,'staff');
  const queue=inbox(initial.analysis,{limit:1});
  assert.equal(queue.total,2);
  assert.ok(queue.next);
  assert.equal(inbox(initial.analysis,{after:queue.next}).items.length,1);
});

test('交接拒绝错误单号、旧版台账和超范围签认',()=>{
  const base=blank();
  const handoff=makeTicket(base,{ticket:'x',size:1});
  const form={ticket:'x',fingerprint:handoff.fingerprint,reviewer:'reviewer',at:'2026-12-08T04:00:00.000Z',
    answers:[{target:handoff.rows[0].target,action:'confirm',note:'核对范围'}]};
  assert.throws(()=>receive(base,handoff,{...form,ticket:'y'}),(e:Issue)=>e.code==='wrong-form');
  assert.throws(()=>receive(changed(),handoff,form),(e:Issue)=>e.code==='stale-ticket');
  assert.throws(()=>receive(base,handoff,{...form,answers:[{...form.answers[0],target:base.decisions[1].id}]}),
    (e:Issue)=>e.code==='out-of-scope');
  const partial=base.decisions.find(row=>row.stage==='partial')!;
  assert.throws(()=>applyReviews(base,[{target:partial.id,evidence:evidence(base,partial),reviewer:'staff',
    action:'confirm',at:form.at,note:'核对'}]),(e:Issue)=>e.code==='scope');
});

test('台账回读重新计算派生事实，识别手动改写的原文或判定',()=>{
  const {data}=confirmed();
  assert.deepEqual(readAnalysis(data),data);
  const edited=structuredClone(data);
  edited.facts[0].source.quote='假句';
  assert.throws(()=>readAnalysis(edited),(e:Issue)=>e.code==='integrity');
  const altered=structuredClone(data);
  altered.reviews[0].evidence='0'.repeat(64);
  assert.throws(()=>readAnalysis(altered),(e:Issue)=>e.code==='stale');
});

test('文档修订发生时分开保留审核和重核路径',()=>{
  const {data,row}=confirmed();
  const update=reassess(data,changed());
  assert.equal(update.carried.length,0);
  assert.equal(update.reopened.length,1);
  assert.equal(update.report.matched.find(v=>v.before===row.id)?.reason,'source-or-join-changed');
  const unchanged=reassess(data,blank());
  assert.deepEqual(unchanged.carried,[row.id]);
  assert.equal(unchanged.reopened.length,0);
});

test('批量接收有缺失前版时不污染台账，已有文档可重放',()=>{
  const base=blank();
  const request={caseId:base.book.caseId,base:base.evidence,id:'load-one'};
  const stable=base.book.documents.find(v=>v.id==='n1')!;
  const valid=letter('memo2','memo','编辑备注。');
  const unknown=letter('orphan','reply',answer,{parent:'missing',version:'r1'});
  const backlog=propose(base,{...request,documents:[valid,unknown]});
  assert.equal(backlog.accepted,false);
  assert.equal(backlog.analysis.evidence,base.evidence);
  assert.deepEqual(backlog.waiting,[{document:'orphan',missingParent:'missing'}]);
  const completed=propose(base,{...request,documents:[stable,valid]});
  assert.ok(completed.accepted);
  assert.deepEqual(completed.kept,['n1']);
  assert.deepEqual(completed.appended,['memo2']);
  const conflict=propose(base,{...request,documents:[{...stable,body:'另一份文字'}]});
  assert.equal(conflict.accepted,false);
  assert.equal(conflict.conflicts[0].key,'n1');
});

test('核对历史不能以过期摘要登记两个不同决定',()=>{
  const {data,row}=confirmed();
  const args={expected:null,target:row.id,id:'proof-one'};
  const log=append(data,null,args);
  assert.ok(log.head);
  assert.equal(log.events[0].target,row.id);
  assert.deepEqual(append(data,log,args),log);
  assert.equal(journal(data,log,{reviewer:'xiaoqiu'}).events[0].stillReviewed,true);
  assert.throws(()=>append(data,log,{...args,id:'proof-two'}),(e:Issue)=>e.code==='journal-stale');
  const modified=structuredClone(log);
  modified.events[0].reviewer='another';
  assert.throws(()=>journal(data,modified,{}),(e:Issue)=>e.code==='review-chain');
});

test('词表变更只标出真实旧引用，按场站查看积压',()=>{
  const base=blank();
  const raw=book();
  raw.entities.find(row=>row.id==='port')!.aliases.push('青池柜');
  const diff=entityChanges(base,analyze(raw));
  assert.equal(diff.updates.length,1);
  assert.equal(diff.updates[0].id,'port');
  assert.deepEqual(diff.updates[0].ambiguity[0].matches,['pond','port']);
  const work=workload(base,{site:'east'});
  assert.equal(work.sites[0].total,2);
  assert.equal(work.sites[0].analysis.partial,1);
  assert.equal(work.alerts['quoted-claim'],1);
});
