// Operator session. Ledger stores episode metadata; private local receipts may include scoped token quantities.
// A one-use claim is committed before the first request. Crashes never replay.
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {footprint} from './footprint.mjs';
import {inspectPacket} from './judge-session.mjs';
import {hash} from './evidence.mjs';
import {policy} from './treasury-j1.mjs';
const must=v=>{if(!v)throw Error('Observation not permitted');};
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const key=hash(policy),timing={spacing:300000,ttl:1080000,cap:3,deadline:87000};
export const limits=Object.freeze(timing);
const ms=x=>Date.parse(x),iso=x=>new Date(x).toISOString();
export function initial(){
 return {v:1,policy:key,open:false,episodes:0,clears:0,observed:null,lastSlot:0,lastTrade:null,lastPrice:null,projection:null,level:'UNSEEN',event:'NONE',freshUntil:null,pin:null,priorRisk:null};
}
const events=['NONE','OPEN','REOPEN','PERSISTENT','NEW_EVIDENCE','STILL_UNKNOWN','UNCHANGED','FIRST_CLEAR','RECOVERED','SCOPE_CHANGED','CLEAN','CHANGED','DUPLICATE','EXPIRED'];
const patterns=['UNSEEN','UNKNOWN','CONFLICT','COVERAGE','IN_RANGE'];
const risks=[null,'CONFLICT','COVERAGE'];
export function validateCheckpoint(x){
 must(x&&Object.keys(x).sort().join()===Object.keys(initial()).sort().join()&&x.v===1&&x.policy===key&&[true,false].includes(x.open)&&[0,1].includes(x.clears)&&(!x.clears||x.open));
 must(Number.isSafeInteger(x.episodes)&&x.episodes>=0&&Number.isSafeInteger(x.lastSlot)&&x.lastSlot>=0&&patterns.includes(x.level)&&events.includes(x.event)&&risks.includes(x.priorRisk));
 for(const k of ['lastPrice','lastTrade','observed','freshUntil'])must(x[k]===null||Number.isSafeInteger(x[k])&&x[k]>0);
 must((x.pin===null||hex(x.pin))&&(x.projection===null||hex(x.projection))&&(!x.open||x.episodes>0&&x.priorRisk));
 must(!x.clears||x.level==='IN_RANGE');
 return structuredClone(x);
}
export function invalidate(x,event='STILL_UNKNOWN'){
 return validateCheckpoint({...x,level:'UNKNOWN',event,clears:0,freshUntil:null});
}
export function expire(x,now){
 must(Number.isSafeInteger(now));
 if(x.freshUntil!==null&&now>=x.freshUntil||x.observed!==null&&now<x.observed)return invalidate(x,'EXPIRED');
 return validateCheckpoint(x);
}
// Projected information comes only from inspectPacket, not from a browser or a model.
export function applyReading(x,v,now){
 validateCheckpoint(x);must(Number.isSafeInteger(now));
 if(!v||!hex(v.pin)||!hex(v.projection)||!Number.isSafeInteger(v.slot)||v.slot<=0||!['IN_RANGE','CONFLICT'].includes(v.level)||
   ![v.price,v.trade,v.observed,v.freshUntil].every(z=>Number.isSafeInteger(z)&&z>0)||v.price>v.observed||v.trade>v.observed||v.observed>now||v.observed-v.price>=300000||v.observed-v.trade>=300000||Math.abs(v.price-v.trade)>120000||v.freshUntil<=now||v.freshUntil<=v.observed||v.freshUntil>v.observed+300000||v.policy!==key)return invalidate(x);
 if(x.pin===v.pin||v.slot===x.lastSlot)return v.slot===x.lastSlot&&v.pin===x.pin?expire({...x,event:'DUPLICATE'},now):invalidate(x);
 if(v.slot<x.lastSlot||v.observed<=x.observed||v.price<=x.lastPrice||v.trade<=x.lastTrade)return invalidate(x);
 const different=x.projection&&x.projection!==v.projection;
 const level=different?'COVERAGE':v.level;
 const next={...x,level,observed:v.observed,lastSlot:v.slot,lastPrice:v.price,lastTrade:v.trade,freshUntil:v.freshUntil,pin:v.pin,projection:x.projection??v.projection};
 if(level==='CONFLICT'||different){
   return validateCheckpoint({...next,open:true,episodes:x.episodes+(x.open?0:1),event:x.open?x.priorRisk===level?'PERSISTENT':'CHANGED':x.episodes?'REOPEN':'OPEN',clears:0,priorRisk:level});
 }
 if(!x.open)return validateCheckpoint({...next,clears:0,event:x.level===level?'UNCHANGED':'CLEAN'});
 if(!x.clears)return validateCheckpoint({...next,open:true,clears:1,event:'FIRST_CLEAR'});
 return validateCheckpoint({...next,open:false,clears:0,event:'RECOVERED'});
}
export function toProjection(packet,now){
 const v=inspectPacket(packet,now);
 if(!v.complete||v.expired)return null;
 const r=packet.record.receipt.record;
 return {policy:r.policyHash,pin:packet.digest,projection:hash(footprint(r.scope)),observed:ms(r.checkedAt),slot:r.scope.slot,price:ms(r.market.price.at),trade:ms(r.market.trade.at),freshUntil:ms(r.expiresAt),level:r.decision==='REVIEW'?'CONFLICT':'IN_RANGE'};
}
export function monitor({read,store,clock=Date.now,schedule=setTimeout,unschedule=clearTimeout,agent,quota,rpm,base=null}){
 must(typeof read==='function'&&typeof store?.put==='function'&&typeof store?.get==='function'&&typeof agent==='string'&&/^[0-9a-f]{32}$/.test(agent));
 must(Number.isSafeInteger(quota)&&quota>=9&&Number.isSafeInteger(rpm)&&rpm>=65);
 const cap=randomBytes(32).toString('hex'),issued=clock();
 let state=initial(),phase='READY',active=null,timer=null,n=0,begin=null,due=null,reason=null,closed=false;
 if(base){
  must(hex(base.projection)&&base.policy===key&&base.observed<=issued&&base.level==='IN_RANGE');
  state=validateCheckpoint({...state,projection:base.projection,observed:base.observed,pin:base.pin,lastPrice:base.price,lastTrade:base.trade,lastSlot:base.slot,level:'UNKNOWN'});
 }
 const prior=store.get();
 if(prior!==null){
  must(Object.keys(prior).sort().join()==='agent,at,attempts,phase,reason,state,v'&&prior.v===1&&prior.agent===agent&&Number.isSafeInteger(prior.at)&&prior.at<=issued&&issued-prior.at<7*86400000&&Number.isInteger(prior.attempts)&&prior.attempts>=0&&prior.attempts<=3);
  n=prior.attempts;state=invalidate(validateCheckpoint(prior.state));phase='STOPPED';reason='RESTART_REVIEW_REQUIRED';closed=true;
 }
 const save=()=>{
   const x={v:1,agent,at:clock(),attempts:n,phase,reason,state:validateCheckpoint(state)};
   try{store.put(x);must(hash(store.get())===hash(x));}
   catch{closed=true;phase='STOPPED';reason='CHECKPOINT_UNAVAILABLE';state=invalidate(state);due=null;active?.abort();throw Error('Checkpoint unavailable');}
 };
 function stop(why='OPERATOR_STOP'){
  if(closed)return false;
  closed=true;reason=why;phase='STOPPED';due=null;if(timer!==null)unschedule(timer);active?.abort();state=invalidate(state);
  try{save();}catch{}return true;
 }
 function status(){
  const now=clock();
  if(!closed&&(now<issued||phase==='READY'&&now>=issued+60000||begin!==null&&now>=begin+timing.ttl))stop('AUTHORIZATION_EXPIRED');
  const v=expire(state,now);
  return {phase,reason,asOf:iso(now),attempts:n,limit:timing.cap,intervalSeconds:timing.spacing/1000,due:due?iso(due):null,
    signal:v.level,event:v.event,activeEpisode:v.open,episode:v.episodes,since:n>0&&v.observed&&v.observed>=begin?iso(v.observed):closed&&reason==='RESTART_REVIEW_REQUIRED'&&v.observed?iso(v.observed):null,slot:(n>0&&v.observed>=begin||reason==='RESTART_REVIEW_REQUIRED')?v.lastSlot||null:null,reference:(n>0&&v.observed>=begin||reason==='RESTART_REVIEW_REQUIRED')?v.pin:null,authority:'UNKNOWN',canStart:phase==='READY'};
 }
 async function tick(){
  if(closed||active||n>=timing.cap)return;
  const issue=clock();if(begin===null||issue<begin||issue>=begin+timing.ttl-timing.deadline||due!==null&&issue<due)return stop('WINDOW_CLOSED');
  const abort=new AbortController();active=abort;phase='READING';due=null;n++;
  let killer;
  try{
   save();
   const withTimeout=new Promise((_,reject)=>{killer=schedule(()=>{abort.abort();reject(Error('Deadline'));},timing.deadline);});
   const packet=await Promise.race([read({signal:abort.signal,claim:agent+'-'+n}),withTimeout]);
   if(closed||abort.signal.aborted)return stop('READ_TIMEOUT');
   const now=clock();if(now<issue||now-issue>=timing.deadline)return stop('READ_TIMEOUT');
   if(!packet||!Number.isSafeInteger(ms(packet.record?.startedAt))||ms(packet.record.startedAt)<issue)return stop('UNVERIFIED_RESPONSE');
   const next=toProjection(packet,now);
   if(!next)return stop(packet.record?.outcome==='PROVIDER_REFUSAL'?'PROVIDER_REFUSAL':packet.record?.outcome==='NETWORK_OR_UNKNOWN'?'UNVERIFIED_RESPONSE':'EVIDENCE_INCOMPLETE');
   state=applyReading(state,next,now);
   if(state.level==='UNKNOWN'||state.event==='DUPLICATE')return stop('NOT_INDEPENDENT');
   if(n>=timing.cap){phase='COMPLETE';closed=true;reason='BUDGET_COMPLETE';save();return;}
   phase='WAITING';due=issue+timing.spacing;save();
   timer=schedule(tick,Math.max(0,due-clock()));
  }catch{if(!closed)stop(abort.signal.aborted?'READ_TIMEOUT':'UNVERIFIED_RESPONSE');}
  finally{if(killer!==undefined)unschedule(killer);active=null;}
 }
 function start(){if(status().phase!=='READY'||closed)return false;begin=clock();phase='READING';void tick();return true;}
 return {status,start,stop:()=>stop(),cap,authorized:cookie=>{
  const k=/^rgWatch=([a-f0-9]{64})$/.exec(cookie??'');return !!k&&timingSafeEqual(Buffer.from(k[1]),Buffer.from(cap));
 }};
}
export async function watchRoute(req,reply,watch){
 const h=req.headers;
 if(h.host!=='127.0.0.1:'+req.socket.localPort&&h.host!=='localhost:'+req.socket.localPort||h['sec-fetch-site']!=='same-origin'||h['x-rg-watch']!=='1'||h['transfer-encoding']||h['content-encoding']||h['x-forwarded-proto']||h.forwarded||h.expect)return reply(403,{error:'SAME_SITE_ONLY'});
 const authorized=watch&&watch.authorized(h.cookie);
 if(req.url==='/api/watch/status'){
  if(req.method!=='GET'||Number(h['content-length']??0)!==0)return reply(405,{error:'STATUS_ONLY'});
  return reply(200,authorized?watch.status():{phase:'ARCHIVE',canStart:false});
 }
 if(!authorized||h.host!=='127.0.0.1:'+req.socket.localPort)return reply(403,{error:'WATCH_PERMISSION_REQUIRED'});
 if(req.method!=='POST'||h.origin!=='http://'+h.host||h['content-length']!=='2'||h['content-type']!=='application/json')return reply(400,{error:'NO_TARGET_INPUT'});
 const timeout=setTimeout(()=>req.destroy(),1800);
 try{
  const chunks=[];for await(const b of req)chunks.push(b);
  if(!req.complete||Buffer.concat(chunks).toString()!=='{}')return reply(400,{error:'NO_TARGET_INPUT'});
 }finally{clearTimeout(timeout);}
 const ok=req.url==='/api/watch/start'?watch.start():req.url==='/api/watch/stop'?watch.stop():false;
 return ok?reply(202,watch.status()):reply(409,{error:'NO_TRANSITION'});
}
