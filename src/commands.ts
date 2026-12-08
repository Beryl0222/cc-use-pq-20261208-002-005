import {analyze,applyReviews,readAnalysis} from './matching/case.js';
import {inbox,makeTicket,receive} from './editor/handoff.js';
import {entityChanges,propose} from './editor/intake.js';
import {reassess} from './editor/reassessment.js';
import {append,journal} from './editor/journal.js';
import {workload} from './editor/workload.js';
import {brief,explain} from './report/brief.js';
import {delivery,verifyDelivery} from './report/delivery.js';
import {calendar,dayChange,versions} from './report/calendar.js';
import {search,trace} from './report/source-search.js';
import {lexicon,inspectTerms} from './language/lexicon.js';
import {compareText} from './language/compare.js';
import {intervalReport,overlapRegister} from './matching/interval-report.js';
import {gate,measure} from './quality/measure.js';
import {disagreement} from './quality/disagreements.js';

import {replyRegister,partySummary} from './report/replies.js';
import {regression} from './quality/regression.js';
import {decisionChange} from './report/decision-change.js';
import {sourceCalendar,sourceDates} from './core/business-days.js';
import {sourcePack} from './report/source-pack.js';

import {questions} from './report/open-questions.js';
import {collection,sharedWording} from './report/collection.js';
import {readings} from './language/power-audit.js';

type Handler=(values:unknown[])=>unknown;
type Command={files:string[];action:Handler};
const against=(files:string[],action:(desk:ReturnType<typeof readAnalysis>,...values:unknown[])=>unknown):Command=>{
  return {files:['台账',...files],action:([data,...rest])=>action(readAnalysis(data),...rest)};
};
export const commands={
  analyze:{files:['资料册'],action:([book])=>analyze(book)},
  reviews:against(['核对意见'],applyReviews),
  ticket:against(['交接要求'],makeTicket),
  receive:against(['交接单','回单'],(base,ticket,answer)=>receive(base,ticket,answer).analysis),
  inbox:against(['待办选项'],inbox),
  import:against(['导入批次'],propose),
  reassess:against(['新版台账'],(base,next)=>reassess(base,readAnalysis(next))),
  'entity-changes':against(['新版台账'],(base,next)=>entityChanges(base,readAnalysis(next))),
  'review-log':against(['旧审阅簿','追加要求'],append),
  journal:against(['审阅簿','筛选'],journal),
  workload:against(['报表范围'],workload),
  detail:against(['说明对象'],explain),
  brief:against(['简报要求'],brief),
  archive:against(['归档要求'],delivery),
  verify:against(['归档包'],verifyDelivery),
  calendar:against(['日期和时段'],calendar),
  changes:against(['两个日期'],dayChange),
  versions:against(['材料系列'],versions),
  search:against(['检索要求'],search),
  trace:against(['文档位置'],trace),
  lexicon:against(['术语搜索'],lexicon),
  ambiguity:against(['术语筛选'],inspectTerms),
  'text-diff':against(['新版台账','文档对比要求'],(base,next,query)=>compareText(base,readAnalysis(next),query)),
  intervals:against(['资源和时段'],intervalReport),
  overlaps:against(['筛选'],overlapRegister),
  responses:against(['回函查询'],replyRegister),
  party:against(['资源编号'],partySummary),
  'letter-dates':against(['文书系列'],sourceDates),
  'letter-days':against(['日期范围'],sourceCalendar),
  'source-pack':against(['引文列表'],sourcePack),
  'decision-change':against(['新版台账','比对选项'],(base,next,query)=>decisionChange(base,readAnalysis(next),query)),
  regression:against(['新版台账','旧标注','新标注','比对选项'],(base,next,left,right,query)=>
    regression(base,readAnalysis(next),left,right,query)),
  questions:against(['待处理问题'],questions),
  collection:against(['场站集合'],collection),
  'shared-wording':against(['资源和文档类型'],sharedWording),
  readings:against(['文档'],readings),
  score:against(['人工标注'],measure),
  gate:against(['人工标注','指标要求'],gate),
  disagreement:against(['第一标注册','第二标注册','差异选项'],disagreement)
} satisfies Record<string,Command>;
export type CommandName=keyof typeof commands;
export function recognized(value:string):value is CommandName{
  return Object.hasOwn(commands,value);
}
