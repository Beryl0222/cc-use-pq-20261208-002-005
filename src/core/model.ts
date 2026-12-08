export const roles=['notice','reply','memo'] as const;
export const assets=['battery','charger','building','generation'] as const;
export const actions=['increase','reduce'] as const;
export const stances=['request','offer','refusal','quoted','uncertain'] as const;
export type Role=typeof roles[number];
export type AssetKind=typeof assets[number];
export type Action=typeof actions[number];
export type Stance=typeof stances[number];

export type Range={start:number;end:number;quote:string};
export type Fragment=Range & {document:string};
export type Window={from:number;through:number};
export type Amount={watts:number;relation:'exact'|'minimum'|'maximum';evidence:Fragment};
export type Entity={id:string;kind:AssetKind;site:string;name:string;aliases:string[]};
export type Document={id:string;version:string;role:Role;site:string|null;parent:string|null;
  day:string;removed:boolean;body:string};
export type SourceBook={caseId:string;entities:Entity[];documents:Document[];zone:number};
export type Requirement={
  id:string;document:string;role:Role;stance:Stance;
  source:Fragment;entity:string;entityEvidence:Fragment;action:Action;actionEvidence:Fragment;
  window:Window;windowEvidence:Fragment;amount:Amount|null
};
export type AlertCode='broken-quote'|'quoted-claim'|'complex-scope'|'unknown-resource'|'unknown-window'|
  'ambiguous-amount'|'missing-quantity'|'role-mismatch'|'invalid-range';
export type Alert={id:string;document:string;code:AlertCode;at:Fragment;detail:string};
export type Decision={id:string;request:string;reply:string|null;stage:'covered'|'partial'|'conflict'|'unanswered';
  comparable:Window|null;watts:number|null;
  reason:'exact'|'window'|'quantity'|'other-direction'|'refused'|'several-replies'|'no-reply'|'no-explicit-quantity'};
export type Review={target:string;evidence:string;reviewer:string;action:'confirm'|'hold';note:string;at:string};
export type Analysis={book:SourceBook;active:string[];facts:Requirement[];alerts:Alert[];decisions:Decision[];
  evidence:string;reviews:Review[]};
