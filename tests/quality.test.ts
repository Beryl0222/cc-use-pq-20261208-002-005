import test from 'node:test';
import assert from 'node:assert/strict';
import {annotations,blank,book,letter} from './sample.js';
import {analyze} from '../src/matching/case.js';
import {gate,measure} from '../src/quality/measure.js';
import {disagreement} from '../src/quality/disagreements.js';
import {regression} from '../src/quality/regression.js';
import {Issue} from '../src/core/value.js';
import {fragment} from '../src/core/input.js';

test('只按独立人工覆盖范围核对事实，未覆盖的答复不计作多抽',()=>{
  const base=blank();
  const labels=annotations(base);
  const outcome=measure(base,labels);
  assert.equal(outcome.score.total,2);
  assert.equal(outcome.score.predicted,2);
  assert.equal(outcome.score.precision,1);
  assert.equal(outcome.score.recall,1);
  assert.equal(outcome.outside,2);
  assert.deepEqual(outcome.partial,[]);
  const done=gate(base,labels,{sampleMinimum:2,noticeRecall:1,replyPrecision:1});
  assert.equal(done.passed,true);
  assert.equal(done.failed.length,0);
});

test('词语位置、立场和原文参数不同构成可查的漏项',()=>{
  const data=blank();
  const checks=annotations(data);
  checks.labels[1].stance='refusal';
  const result=measure(data,checks);
  assert.equal(result.score.found,1);
  assert.equal(result.score.missing[0].id,'answer');
  assert.equal(result.score.missing[0].candidates[0].because,'stance');
  assert.equal(result.score.extra.length,1);
  const located=structuredClone(checks);
  located.labels[1].location.range.quote='新增文字';
  assert.throws(()=>measure(data,located),(e:Issue)=>e.code==='excerpt');
});

test('只读到一个开头的部分覆盖不被当成完整人工标注',()=>{
  const data=blank();
  const existing=annotations(data);
  const doc=data.book.documents.find(v=>v.id==='r1')!;
  const {document,...range}=fragment(doc,0,5);
  existing.coverage[1]={document,range};
  existing.labels.pop();
  const outcome=gate(data,existing,{sampleMinimum:1,noticeRecall:1,replyPrecision:1});
  assert.equal(outcome.passed,false);
  assert.equal(outcome.report.partial[0].document,'r1');
  assert.ok(outcome.failed.includes('partial'));
  assert.ok(outcome.failed.includes('replyPrecision'));
});

test('两份标注的一方漏看与实际语义冲突可分辨',()=>{
  const data=blank();
  const left=annotations(data);
  const right=annotations(data,'other');
  right.labels[0].action='reduce';
  right.labels.pop();
  right.coverage.pop();
  const delta=disagreement(data,left,right,{mode:'all'});
  assert.equal(delta.summary.different,1);
  assert.equal(delta.summary['left-outside'],1);
  assert.deepEqual(delta.items.find(v=>v.status==='different')?.differences,['action']);
  assert.throws(()=>disagreement(data,left,left,{}),(e:Issue)=>e.code==='annotation-book');
});

test('回归采用同时可比的事实量，并定位新版漏掉的人工标记',()=>{
  const base=blank();
  const original=annotations(base);
  const raw=book();
  raw.documents.find(v=>v.id==='r1')!.body='青池电池保证在13:00到14:00增加用电12千瓦。';
  const update=analyze(raw);
  const expected=annotations(update,'new');
  const pairs=[{before:'call',after:'call'},{before:'answer',after:'answer'}];
  const summary=regression(base,update,original,expected,{pairs});
  assert.equal(summary.sample.size,2);
  assert.equal(summary.sample.before,1);
  assert.equal(summary.sample.after,.5);
  assert.equal(summary.count.regressed,1);
  assert.equal(summary.rows[0].afterCandidates[0].because,'stance');
  assert.equal(summary.passed,false);
});

test('版本图禁止双重后继、错系列和循环',()=>{
  const raw=book();
  raw.documents.push(letter('a','reply','新答复',{version:'r1',parent:'r1'}));
  raw.documents.push(letter('b','reply','又新答复',{version:'r1',parent:'r1'}));
  assert.throws(()=>analyze(raw),(e:Issue)=>e.code==='revision-fork');
  raw.documents.pop();
  raw.documents.at(-1)!.version='n1';
  assert.throws(()=>analyze(raw),(e:Issue)=>e.code==='parent');
  const other=book();
  other.documents.push(letter('a','reply','甲',{version:'cycle',parent:'b'}));
  other.documents.push(letter('b','reply','乙',{version:'cycle',parent:'a'}));
  assert.throws(()=>analyze(other),(e:Issue)=>e.code==='revision-loop');
});
