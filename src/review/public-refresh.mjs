import {randomBytes,timingSafeEqual} from 'node:crypto';
import {iso} from './compare.mjs';
import {ensure} from './evidence.mjs';
import {project,asPrior,archivePin,FIXED} from './public-projection.mjs';
import {observe} from './public-observe.mjs';
import {makePublicReader} from './public-wire.mjs';
const GAP=61_000,TTL=30*60_000,BUDGET=3;
export function freshSession({mode='PUBLIC_CHAIN',clock=Date.now,reader=makePublicReader(),capture=observe,schedule=setTimeout,unschedule=clearTimeout}={}){
 const created=clock(),cap=randomBytes(32).toString('hex'),baseline=archivePin(),history=[];
 ensure(mode==='PUBLIC_CHAIN'&&Date.parse(baseline.checkedAt)<created,'CLOCK');
 const end=created+TTL;
 let previous=baseline,lastGood=null,phase='READY',step='',reads=0,attempts=0,started=null,
  reason=null,active=null,next=0,lock=false,lastSeen=created,pending=Promise.resolve();
 let serial=false,timer=null;
 function disarm(){if(timer!==null)unschedule(timer);timer=null;serial=false;}
 function authorized(cookie){
  const hit=/^rgFresh=([0-9a-f]{64})$/.exec(cookie??'');
  return !!hit&&timingSafeEqual(Buffer.from(hit[1]),Buffer.from(cap));
 }
 function status(){
  const now=clock();
  if(now<lastSeen){lock=true;active?.abort();phase='CLOCK_ERROR';reason='CLOCK_ERROR';}
  lastSeen=now;
  if(now>=end){lock=true;active?.abort();phase='EXPIRED';reason='SESSION_EXPIRED';}
  if(lock)disarm();
  const current=phase==='COMPLETE'?history.at(-1)?.record:null;
  const stillValid=!!current&&now<Date.parse(current.expiresAt)&&now>=Date.parse(current.checkedAt)&&!lock;
  return {phase,mode,scope:FIXED,route:reader.route,observedAt:iso(now),series:serial,canStart:!serial&&!active&&!lock&&attempts<BUDGET&&now>=next&&now+87_000<end,
   canStop:serial||!!active&&!active.signal.aborted,startedAt:started,step,reads,attempts,budget:BUDGET,reason,sessionEnds:iso(end),
   nextAt:lock||attempts>=BUDGET?null:iso(next||created),lastGood,baseline,history,stillValid,
   current:stillValid?current.decision:'WITHHELD',payment:'UNKNOWN'};
 }
 function start(){return begin(false);}
 function watch(){return mode==='PUBLIC_CHAIN'&&attempts===0&&begin(true);}
 function begin(multiple){
  if(!status().canStart)return false;
  serial=multiple;
  phase='READING';reason=null;step='START';reads=0;attempts++;
  const ctrl=active=new AbortController(),time=clock(),signal=AbortSignal.any([ctrl.signal,AbortSignal.timeout(87000)]);
  started=iso(time);next=time+GAP;
  const progress=(op,n)=>{if(ctrl===active&&!signal.aborted){step=op;reads=n;}};
  pending=Promise.resolve().then(()=>capture({mode,clock,reader,signal,progress})).then(data=>{
   ensure(!signal.aborted&&clock()>=time&&clock()<end&&!lock,'LATE_RESULT');
   const packet=project(data,previous,reader.route),r=packet.record;
   ensure(r.mode===mode&&Date.parse(r.checkedAt)<=clock()&&Date.parse(r.startedAt)>=time,'TIMING');
   history.push(packet);
   if(r.changed==='CHAIN_ADVANCED'){
    previous=asPrior(packet);lastGood=previous;phase='COMPLETE';
   }else if(r.changed==='NEW'&&r.decision!=='WITHHELD'){
    previous=asPrior(packet);if(r.decision==='MATCH')lastGood=previous;
    phase='COMPLETE';
   }else phase='STOPPED';
   reason=r.reason;step=r.stage;
   if(/^HTTP_(401|403|407)$/.test(reason))lock=true;
   if(reason==='HTTP_429')next=Math.max(next,clock()+120000);
   if(data.retryAfter)next=Math.max(next,data.retryAfter);
  }).catch(()=>{
   if(!lock){
    phase=ctrl.signal.aborted?'CANCELLED':'UNKNOWN';
    reason=ctrl.signal.aborted?'CANCELLED':signal.aborted?'TIMEOUT':'INCOMPLETE';
   }
  }).finally(()=>{
   active=null;next=Math.max(next,clock()+GAP);
   // Three checks at most. Never auto-retry ambiguity, throttling, unadvanced evidence or cancellation.
   if(!serial||lock||phase!=='COMPLETE'||history.at(-1)?.record.changed!=='CHAIN_ADVANCED'||attempts>=BUDGET||next+87000>=end)return disarm();
   const scheduleNext=()=>{
    timer=null;if(!serial)return;
    if(clock()<next){timer=schedule(scheduleNext,Math.max(1,next-clock()));return;}
    serial=false;begin(true);
   };
   timer=schedule(scheduleNext,Math.max(1,next-clock()));timer?.unref?.();
  });
  return true;
 }
 function stop(){
  const was=serial;disarm();
  if(!active||active.signal.aborted)return was;
  phase='CANCELLING';active.abort();return true;
 }
 return {cap,status,authorized,start,watch,stop,settled:()=>pending};
}
