// No pasted payloads. Resolve only the current terminal receipt held by this process.
// Provider can choose one scoped lens. Values never leave this machine.
import {randomBytes} from 'node:crypto';
import {hash,ensure} from './evidence.mjs';
import {FIXED} from './public-projection.mjs';
import {policy} from './treasury-j1.mjs';
import {planInput} from './review-tools.mjs';
const ref=()=>randomBytes(12).toString('hex');
const lenses={
 chain:['inspect_chain','SESSION_CHAIN','slot',r=>({
   slot:r.slot,previous:r.previousSlot,at:r.blockAt,change:r.signals.slot,stage:r.stage,scope:r.covered,excluded:r.excluded,quantity:r.quantity
 })],
 market:['inspect_market','SESSION_MARKET','priceAt',r=>({
   at:r.priceAt,trade:r.tradeAt,skewMs:r.skewMs,eligible:r.eligible,reason:r.reason,mode:r.mode
 })],
 source:['inspect_sources','SESSION_SOURCE','calls',r=>({
   chain:r.calls.filter(c=>c.channel==='SOLANA').length,market:r.calls.filter(c=>c.channel!=='SOLANA').length,
   received:r.calls.filter(c=>c.http===200).length,checked:r.checkedAt,reason:r.reason
 })],
 authority:['inspect_authority','UNKNOWN_AUTHORITY','authority',()=>({spendAuthority:'UNKNOWN',settlement:'UNKNOWN'})],
 next:['inspect_gap','SESSION_NEXT','reason',r=>({reason:r.reason,mode:r.mode,stage:r.stage})]
};
const menus={RISK:['market','chain','next'],PAYMENT:['authority','market','next'],SOURCES:['source','chain','market'],SCOPE:['chain','source','authority'],NEXT:['next','authority','market']};
export async function inspectSession(body,planner,fresh,{signal}={}){
 ensure(body?.archive==='CURRENT'&&planInput({...body,archive:'J1'}),'INVALID_TOPIC');
 const load=()=>{
  const s=fresh.status(),p=s.history.at(-1),r=p?.record;
  ensure(['COMPLETE','STOPPED'].includes(s.phase)&&p?.format==='rg-public-read/1'&&
   p.digest===body.digest&&hash(r)===p.digest&&hash(r.scope)===hash(FIXED)&&
   r.policyHash===hash(policy)&&r.authority==='UNKNOWN'&&r.payment==='UNKNOWN'&&r.execution===false&&
   r.mode===s.mode&&Date.parse(r.startedAt)>=Date.parse(s.startedAt)&&!signal?.aborted,'STALE_OR_MOVED');
  return {r,valid:s.stillValid};
 };
 const {r:before,valid}=load();
 const menu=menus[body.intent].map(k=>lenses[k]);
 const opts=Object.freeze(menu.map(([tool,claim])=>Object.freeze({tool,claim,evidenceId:'ref_'+ref()})));
 const risk=!valid?'OUTSIDE_CURRENT_WINDOW':before.mode==='PUBLIC_CHAIN'?'NO_MARKET_READ':'REVIEW_SOURCES';
 const task=Object.freeze({intent:body.intent,risk,context:'SESSION_RECEIPT_ONLY',nonce:ref(),choices:opts});
 const result=body.mode==='REQUEST_MODEL'?await planner.select(task,signal):{status:'RULES'};
 const i=result.status==='SELECTED'?opts.indexOf(result.choice):0;
 const {r,valid:again}=load();
 ensure(i>=0&&again===valid,'RECHECK');
 const [tool,claim,section,read]=menu[i];
 return {archive:'CURRENT',asOf:r.checkedAt,reference:body.digest,section,evidenceId:'CURRENT:'+body.digest.slice(0,16)+'#'+section,
  policyVersion:'rg-session-review/1',risk,intent:body.intent,mode:result.status==='SELECTED'?'MODEL_SELECTED':'RULES',status:result.status,
  tool,claim,facts:read(r),currentDecision:'WITHHELD',authority:'UNKNOWN',payment:'UNKNOWN',realTime:false,
  sourceChanged:false,externalToolExecuted:false,transaction:false};
}
