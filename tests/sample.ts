import type {Analysis,Document,SourceBook} from '../src/core/model.js';
import {analyze,applyReviews,evidence} from '../src/matching/case.js';
import {fragment} from '../src/core/input.js';

export const notice='请青池电池从１３：００至１４：００增加用电至少１２千瓦。';
export const answer='青池电池确认从13:00至14:00增加用电12千瓦。';
export const second='请蓝港充电站从15:00至16:00降低充电10千瓦。';
export const short='蓝港充电站同意从15:15至16:00降低充电10千瓦。';
export const letter=(id:string,role:Document['role'],body:string,extra:Partial<Document>={}):Document=>({
  id,role,body,version:id,site:'east',parent:null,removed:false,day:'2026-12-08',...extra
});
export function book():SourceBook{
  return {
    caseId:'pond-sheet',
    zone:480,
    entities:[
      {id:'pond',kind:'battery',site:'east',name:'青池电池',aliases:['青池柜','并称一号']},
      {id:'port',kind:'charger',site:'east',name:'蓝港充电站',aliases:['蓝港站']},
      {id:'yard',kind:'building',site:'west',name:'南澜楼宇',aliases:['南楼','并称一号']},
      {id:'pv',kind:'generation',site:'west',name:'南澜机组',aliases:[]}
    ],
    documents:[
      letter('n1','notice',notice),
      letter('n2','notice',second),
      letter('r1','reply',answer),
      letter('r2','reply',short),
      letter('m1','memo','纪要转述：「青池电池从13:00至14:00增加用电12千瓦」。')
    ]
  };
}
export function blank(){
  return analyze(book());
}
export function confirmed(data=blank()){
  const row=data.decisions.find(d=>d.stage==='covered')!;
  const at='2026-12-08T03:00:00.000Z';
  const reviewed=applyReviews(data,[{target:row.id,evidence:evidence(data,row),reviewer:'xiaoqiu',
    action:'confirm',at,note:'核对回函和原通知的功率及时段'}]);
  return {data:reviewed,row,at};
}
export function changed(){
  const raw=book();
  raw.documents.push(letter('r3','reply','青池电池确认13:30至14:00增加用电12千瓦。',{
    day:'2026-12-09',version:'r1',parent:'r1'
  }));
  return analyze(raw);
}

export function annotations(base:Analysis,which='first'){
  const relevant=base.facts.filter(row=>['n1','r1'].includes(row.document));
  const coordinates=(source:typeof relevant[number]['source'])=>{
    const {document,...range}=source;
    return {document,range};
  };
  const entries=relevant.map(row=>{
    const source=base.book.documents.find(doc=>doc.id===row.document)!;
    const requested=row.document==='n1';
    const end=source.body.indexOf('。');
    return {id:requested?'call':'answer',location:coordinates(fragment(source,0,end)),
      entity:'pond',action:'increase',stance:requested?'request':'offer',
      window:{from:780,through:840},watts:12000};
  });
  return {id:which,caseId:base.book.caseId,source:base.evidence,coverage:entries.map(v=>v.location),labels:entries};
}
