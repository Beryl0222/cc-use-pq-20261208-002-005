import test from 'node:test';
import assert from 'node:assert/strict';
import {book,blank,letter,notice} from './sample.js';
import {analyze} from '../src/matching/case.js';
import {segments,folded} from '../src/language/segments.js';
import {amounts,dictionary,mentions,times} from '../src/language/expressions.js';
import {lexicon,inspectTerms} from '../src/language/lexicon.js';
import {readings} from '../src/language/power-audit.js';
import {compareText} from '../src/language/compare.js';
import {Issue} from '../src/core/value.js';

test('中文括号和嵌套引号保留原范围，分隔符内不拆句',()=>{
  const doc=letter('words','memo','  编者写「内文。又引『上一条？』」；乙项（本段！）。');
  const a=segments(doc);
  assert.equal(a.length,2);
  assert.equal(a[0].at.quote,'编者写「内文。又引『上一条？』」');
  assert.equal(a[0].interior[0].quote,'「内文。又引『上一条？』」');
  assert.equal(a[1].ending,'。');
  assert.equal(a[1].interior[0].quote,'（本段！）');
  for (const row of a){
    assert.equal(row.masked.length,row.at.quote.length);
    assert.equal(doc.body.slice(row.at.start,row.at.end),row.at.quote);
  }
});

test('全角功率、时钟和出处原样保留',()=>{
  const doc=letter('full','notice',notice);
  const row=segments(doc)[0];
  const ts=times(doc,row);
  const qty=amounts(doc,row);
  assert.equal(folded('１３：００'),'13:00');
  assert.deepEqual(ts[0].value,{from:780,through:840});
  assert.match(ts[0].at.quote,/１３：００/);
  assert.equal(qty[0].value?.watts,12000);
  assert.equal(qty[0].value?.relation,'minimum');
  assert.equal(qty[0].value?.evidence.quote,'至少１２千瓦');
});

test('兆瓦、千瓦、瓦换算到整数瓦，并区分最大约束和电量',()=>{
  const table=[
    ['最多0.15兆瓦',150000,'maximum'],
    ['不少于1.125 kW',1125,'minimum'],
    ['900瓦',900,'exact'],
    ['100千瓦时',null,null],
    ['20kWh',null,null]
  ] as const;
  for (const [text,watts,condition] of table){
    const doc=letter('x','notice',text);
    const found=amounts(doc,segments(doc)[0]);
    if (watts===null){
      assert.deepEqual(found,[]);
    } else {
      assert.equal(found[0].value?.watts,watts);
      assert.equal(found[0].value?.relation,condition);
      assert.equal(found[0].at.quote,text);
    }
  }
});

test('工具保留对数字中未支持范围的疑问，不把非法时钟读成正常值',()=>{
  for (const [text,code] of [
    ['请青池电池25:00至26:00降低用电1千瓦。','invalid-range'],
    ['请青池电池21:00至03:00降低用电1千瓦。','invalid-range'],
    ['请青池电池降低用电1千瓦。','unknown-window'],
    ['请青池电池13:00至14:00降低用电10千瓦再增加充电。','complex-scope'],
    ['请青池电池13:00至14:00降低用电10千瓦或20千瓦。','ambiguous-amount'],
    ['请青池电池「13:00至14:00降低用电10千瓦。','broken-quote']
  ]){
    const raw=book();
    raw.documents=[letter('n3','notice',text)];
    const data=analyze(raw);
    assert.equal(data.facts.length,0);
    assert.equal(data.alerts[0].code,code);
    const range=data.alerts[0].at;
    assert.equal(text.slice(range.start,range.end),range.quote);
    if (code==='invalid-range') assert.match(range.quote,/:00至/);
    else assert.match(range.quote,/青池/);
  }
});

test('无明确答复的否定、假设及复述保留独立标记',()=>{
  const raw=book();
  raw.documents=[
    letter('one','reply','青池电池无法从13:00至14:00增加用电12千瓦。'),
    letter('two','reply','青池电池能否从13:00至14:00增加用电12千瓦？'),
    letter('three','memo','纪要转述青池电池从13:00至14:00增加用电12千瓦。')
  ];
  const data=analyze(raw);
  assert.deepEqual(Object.fromEntries(data.facts.map(v=>[v.document,v.stance])),
    {one:'refusal',two:'uncertain',three:'quoted'});
  assert.equal(data.decisions.length,0);
  assert.equal(blank().alerts.find(v=>v.document==='m1')?.code,'quoted-claim');
});

test('同名简称由场站约束，各候选不跨站误认',()=>{
  const supplied='请并称一号在13:00至14:00增加用电12千瓦。';
  const index=dictionary(book().entities);
  const certain=letter('named','notice',supplied,{site:'west'});
  const ambiguous=letter('vague','notice',supplied,{site:null});
  assert.equal(mentions(certain,segments(certain)[0],index)[0].options[0].id,'yard');
  assert.deepEqual(mentions(ambiguous,segments(ambiguous)[0],index)[0].options.map(v=>v.id),['pond','yard']);
  const raw=book();
  raw.documents=[certain,ambiguous];
  const data=analyze(raw);
  assert.equal(data.facts[0].entity,'yard');
  assert.equal(data.alerts[0].document,ambiguous.id);
  assert.equal(lexicon(data,{terms:[{term:'并称一号'}]}).rows[0].ambiguous,true);
  const report=inspectTerms(data,{limit:1});
  assert.equal(report.items[0].at.quote,'并称一号');
  assert.equal(report.items[0].choices.length,2);
});

test('能源与功率候选审计回读原句可判定所缺字段',()=>{
  const raw=book();
  raw.documents=[letter('invalid-units','notice','请青池电池13:00-14:00降低用电12千瓦时。')];
  const data=analyze(raw);
  assert.equal(data.facts[0].amount,null);
  const found=readings(data,{document:'invalid-units',mode:'unresolved'});
  assert.equal(found.rows[0].energy[0].quote,'12千瓦时');
  assert.equal(found.rows[0].power.length,0);
  assert.equal(found.rows[0].notes[0].code,'missing-quantity');
});

test('文书比对保留同一时刻的原字符与新增表达的证据范围',()=>{
  const first=blank();
  const raw=book();
  raw.documents.push(letter('n3','notice','请青池电池从13:00至14:00降低用电至少12千瓦。',{
    version:'n1',parent:'n1',day:'2026-12-09'
  }));
  const later=analyze(raw);
  const diff=compareText(first,later,{before:'n1',after:'n3'});
  assert.ok(diff.rows.some(row=>row.before.some(v=>v.quote==='１３')));
  assert.ok(diff.rows.some(row=>row.kind==='new'));
  assert.equal(diff.affected.prior[0].action,'increase');
  assert.equal(diff.affected.current[0].action,'reduce');
  assert.throws(()=>compareText(first,later,{before:'n1',after:'n3',maximum:1}),
    (e:Issue)=>e.code==='compare-limit');
});
