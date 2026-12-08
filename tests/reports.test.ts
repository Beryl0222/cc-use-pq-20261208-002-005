import test from 'node:test';
import assert from 'node:assert/strict';
import {blank,book,changed,confirmed,letter} from './sample.js';
import {analyze} from '../src/matching/case.js';
import {brief,explain} from '../src/report/brief.js';
import {delivery,verifyDelivery} from '../src/report/delivery.js';
import {search,trace} from '../src/report/source-search.js';
import {partySummary,replyRegister} from '../src/report/replies.js';
import {calendar,dayChange,versions} from '../src/report/calendar.js';
import {intervalReport} from '../src/matching/interval-report.js';
import {decisionChange} from '../src/report/decision-change.js';
import {sourcePack} from '../src/report/source-pack.js';
import {questions} from '../src/report/open-questions.js';
import {sourceCalendar} from '../src/core/business-days.js';
import {collection} from '../src/report/collection.js';
import {Issue} from '../src/core/value.js';

test('未确认的答复只见于编辑简报，归档保留确切引文',()=>{
  const base=blank();
  const {data,row,at}=confirmed(base);
  assert.equal(brief(base,{title:'initial'}).total,0);
  const publicBrief=brief(data,{title:'published'});
  assert.equal(publicBrief.total,1);
  assert.equal(publicBrief.excluded,1);
  assert.equal(publicBrief.items[0].notice.quantityWords?.quote,'至少１２千瓦');
  assert.ok(!JSON.stringify(publicBrief).includes('核对回函和原通知'));
  const archived=delivery(data,{edition:'ref-one',issued:at,items:[row.id]});
  assert.equal(archived.sources.length,2);
  assert.equal(archived.rows[0].request.location.document,'n1');
  assert.deepEqual(archived.rows[0].reply.window,{from:780,through:840});
  assert.equal(verifyDelivery(data,archived).current,true);
  assert.throws(()=>delivery(base,{edition:'ref-one',issued:at,items:[row.id]}),
    (e:Issue)=>e.code==='export-state');
});

test('历史版归档可核原文，但清楚地标成非当前文书',()=>{
  const {data,row,at}=confirmed();
  const saved=delivery(data,{edition:'v1',issued:at,items:[row.id]});
  const result=verifyDelivery(changed(),saved);
  assert.equal(result.current,false);
  assert.equal(result.sources.find(v=>v.id==='r1')?.active,false);
  assert.equal(result.sources.find(v=>v.id==='n1')?.active,true);
  const altered=structuredClone(saved);
  altered.sources[0].passages[0].quote='篡改原文';
  assert.throws(()=>verifyDelivery(data,altered),(e:Issue)=>e.code==='archive-integrity');
});

test('编辑简报游标绑定审阅和检索范围，独立查看未采纳回函',()=>{
  const base=blank();
  const page=brief(base,{title:'work',mode:'internal',size:1});
  assert.equal(page.total,2);
  assert.ok(page.cursor);
  const more=brief(base,{title:'work',mode:'internal',size:1,cursor:page.cursor});
  assert.notEqual(page.items[0].conclusion.id,more.items[0].conclusion.id);
  assert.throws(()=>brief(confirmed(base).data,{title:'work',mode:'internal',cursor:page.cursor}),
    (e:Issue)=>e.code==='brief-cursor');
  const notes=explain(base,{id:more.items[0].conclusion.id});
  assert.equal(notes.alternatives[0].overlap?.from,915);
});

test('模糊字形检索可见原文范围，已替代版本可单独查',()=>{
  const base=changed();
  const text=search(base,{terms:['13:00'],normalization:'spacing',scope:'all',radius:4});
  const sources=text.matches.map(v=>v.document);
  assert.ok(sources.includes('n1'));
  assert.ok(sources.includes('r1'));
  const r1=text.matches.find(row=>row.document==='r1')!;
  assert.equal(r1.active,false);
  assert.equal(r1.matches[0].links.length,0);
  const n1=text.matches.find(row=>row.document==='n1')!;
  assert.equal(n1.matches[0].at.quote,'１３：００');
  const at=n1.matches[0].at.start;
  const info=trace(base,{document:'n1',offset:at,radius:20});
  assert.equal(info.facts.length,1);
  assert.equal(info.affected.length,1);
  assert.match(info.excerpt!.quote,/青池/);
});

test('按时间边界切开证据，未覆盖的范围仍存在',()=>{
  const data=confirmed().data;
  const intervals=intervalReport(data,{entity:'port',window:{from:890,through:970},include:'all'});
  assert.equal(intervals.total,4);
  assert.equal(intervals.segments[0].flags.request,0);
  assert.equal(intervals.segments[1].flags.offer,0);
  assert.equal(intervals.segments[2].flags.offer,1);
  assert.equal(intervals.segments[2].slot.from,915);
  const registered=replyRegister(data,{site:'east',scope:'linked'});
  assert.equal(registered.total,2);
  assert.ok(registered.items.some(v=>v.assigned[0].state==='confirmed'));
  const text=partySummary(data,{entity:'pond'});
  assert.equal(text.counts.asked,1);
  assert.equal(text.counts.offered,1);
});

test('日期查询看到某封答复被取代，通知影响沿答案传播',()=>{
  const base=changed();
  const deltas=dayChange(base,{before:'2026-12-08',after:'2026-12-09',entities:['pond']});
  assert.deepEqual(deltas.documents.left,['r1']);
  assert.deepEqual(deltas.documents.becameActive,['r3']);
  assert.equal(deltas.retired[0].stage,'covered');
  assert.equal(deltas.newly[0].stage,'partial');
  const details=versions(base,{version:'r1'});
  assert.equal(details.active,'r3');
  assert.equal(details.history[0].supersededBy,'r3');
  const history=sourceCalendar(base,{from:'2026-12-08',count:2,site:'east'});
  assert.equal(history.days[0].declared.reply,2);
  assert.deepEqual(history.days[1].revised,['r3']);
  const view=calendar(base,{on:'2026-12-08',window:{from:770,through:850}});
  assert.ok(view.entities[0].rows.some(row=>row.fact.document==='r1'));
  const view2=decisionChange(blank(),base,{scope:'n1'});
  assert.equal(view2.items[0].status,'changed');
  assert.equal(view2.items[0].current[0].stage,'partial');
});

test('活动材料撤回后历史仍可引证，工作集保持只含可见发布',()=>{
  const raw=book();
  raw.documents.push(letter('withdrawn','reply','原函撤回。',{
    version:'r1',parent:'r1',removed:true,day:'2026-12-09'
  }));
  const data=analyze(raw);
  assert.equal(data.active.includes('r1'),false);
  assert.equal(data.active.includes('withdrawn'),false);
  assert.equal(data.decisions[0].stage,'unanswered');
  const bundle=sourcePack(data,{id:'archive-reply',quotes:[{document:'r1',start:0,end:4}]});
  assert.equal(bundle.rows[0].available,false);
  assert.equal(bundle.rows[0].at.quote,'青池电池');
  const summary=collection(data,{sites:['east','west']});
  assert.equal(summary.rows[1].counts.requests,0);
  assert.equal(summary.rows[0].requests[0].resolution,'unanswered');
  const pending=questions(data,{limit:1});
  assert.ok(pending.cursor);
  assert.equal(questions(data,{cursor:pending.cursor}).total,pending.total);
});
