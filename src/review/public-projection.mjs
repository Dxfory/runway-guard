import {hash,ensure,q,exact} from './evidence.mjs';
import {OWNER,POOL,USDC,WSOL,DISCLOSURE,policy} from './treasury-j1.mjs';
export const FIXED=Object.freeze({owner:OWNER,mint:USDC,pool:POOL,counterMint:WSOL,addressSource:DISCLOSURE,
 chain:'Solana mainnet-beta',commitment:'finalized',pair:'USDC → WSOL',protocol:'Orca Whirlpool',policy:policy.id});
// Last chain-only read in docs. The key-set fingerprint is from Solana, not a market packet.
export function archivePin(){
 return {"source":"SOLANA_BASELINE","slot":481387588,"blockAt":"2026-12-14T11:10:19.000Z","checkedAt":"2026-12-14T11:10:28.261Z","expiresAt":"2026-12-14T11:15:16.000Z","quantity":"1450000.0201","keys":"0e3b9db848eecbb79499b346e7125681bb2d83308daa60e6b6e285cdf27c5089","priceAt":null,"tradeAt":null};
}
const order=(a,b)=>a==null||b==null?'UNKNOWN':a>b?'NEWER':a===b?'SAME':'OLDER';
export function project({result:r,provenance},previous,route){
 ensure(['PUBLIC_CHAIN','PUBLIC_READ'].includes(r.mode)&&r.owner===OWNER&&r.policyHash===hash(policy)&&!r.execution&&!r.eligibleForPayment&&r.calls.length===provenance.length,'BOUNDARY');
 const {scope:c,market:m}=r;
 const slot=c.slot??null,priceAt=m.price.at??null,tradeAt=m.trade.at??null,blockAt=c.blockAt??null;
 const signals={slot:order(slot,previous.slot),quote:order(Date.parse(priceAt)||null,Date.parse(previous.priceAt)),
  trade:order(Date.parse(tradeAt)||null,Date.parse(previous.tradeAt)),block:order(Date.parse(blockAt)||null,Date.parse(previous.blockAt))};
 const regressed=signals.slot==='OLDER'||signals.block==='OLDER';
 const blockTimes=c.blocks.map(b=>Date.parse(b.at));
 const chainOk=!!c.quantity&&!!blockAt&&!regressed&&blockTimes.length>0&&Math.max(...blockTimes)<=Date.parse(r.finishedAt)&&Date.parse(r.finishedAt)-Math.min(...blockTimes)<300000&&Math.max(...blockTimes)-Math.min(...blockTimes)<=120000;
 const quantity=chainOk?c.quantity.tokens:null;
 const keys=chainOk?hash(c.quantity.accounts.map(a=>a.key)):null;
 const prior=previous.source;
 const comparable=chainOk&&previous.keys===keys&&previous.quantity!==null;
 const delta=comparable?exact(q(quantity).sub(q(previous.quantity))):null;
 const window=[...c.blocks.map(b=>b.at),priceAt,tradeAt].filter(Boolean).map(Date.parse);
 const skewMs=blockAt&&tradeAt&&priceAt?Math.max(...window)-Math.min(...window):null;
 let decision=r.decision,reason=r.reason,changed='INCOMPLETE';
 if(regressed&&r.mode==='PUBLIC_CHAIN'){
  changed='REGRESSION';decision='WITHHELD';reason='SOURCE_REGRESSION';
 }else if(r.mode==='PUBLIC_CHAIN'&&r.outcome==='CHECKED_CHAIN_ONLY'&&reason==='CHAIN_ONLY'&&chainOk){
  changed=signals.slot==='NEWER'?'CHAIN_ADVANCED':'CHAIN_RECHECKED';
  r.expiresAt=new Date(Math.min(...window)+policy.maxAge*1000).toISOString();
 }else if(r.transportAndEvidenceComplete){
  if(Object.values(signals).includes('OLDER')){
   changed='REGRESSION';decision='WITHHELD';reason='SOURCE_REGRESSION';
  }else if(signals.slot!=='NEWER'||signals.quote!=='NEWER'||signals.trade!=='NEWER'){
   changed='RECHECKED';decision='WITHHELD';reason='NO_NEW_EVIDENCE';
  }else changed='NEW';
 }
 const record={version:'4.4.7',mode:r.mode,route,scope:FIXED,policyHash:r.policyHash,startedAt:r.startedAt,
  checkedAt:r.finishedAt,decision,reason,stage:r.stage,changed,elapsedMs:Date.parse(r.finishedAt)-Date.parse(r.startedAt),authority:'UNKNOWN',payment:'UNKNOWN',
  execution:false,retry:false,sourceSigned:false,expiresAt:r.expiresAt??null,signals,skewMs,
  prior,previousSlot:previous.slot,slot,blockAt,priceAt,tradeAt,poolTradeAt:m.pool.reportedLastTrade??null,
  covered:c.selected,excluded:c.excluded,exclusions:c.excludedBy,blocks:c.blocks,programs:c.programs,
  quantity,delta,comparable,keys,verifiedPool:c.verifiedPool?.address===POOL,
  eligible:m.trade.eligible??null,direct:m.trade.direct??null,total:m.trade.pageCount??null,
  counts:m.trade.firstReason??{},gap:m.trade.differenceBand??null,
  sourceDigest:r.metadataSHA256??null,calls:r.calls.map((s,i)=>({...s,...provenance[i]}))};
 return {record,digest:hash(record),format:'rg-public-read/1'};
}
export function asPrior({record:r,digest}){
 return {source:'SESSION',digest,checkedAt:r.checkedAt,expiresAt:r.expiresAt,slot:r.slot,blockAt:r.blockAt,priceAt:r.priceAt,
  tradeAt:r.tradeAt,quantity:r.quantity,keys:r.keys};
}
