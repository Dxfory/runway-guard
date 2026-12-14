// One operator, one scope, one attempt. No key, arbitrary URL, balance input or writable operation crosses this boundary.
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {hash,ensure} from './evidence.mjs';
import {UNIT,policy,OWNER,DISCLOSURE,POOL,USDC,WSOL,verifyMetadata} from './treasury-j1.mjs';
const iso=t=>new Date(t).toISOString();
const ref=Object.freeze({unit:UNIT,owner:OWNER,source:DISCLOSURE,input:USDC,output:WSOL,pool:POOL,rule:policy.id,reserve:7,market:3});
const code=v=>typeof v==='string'&&/^[A-Z][A-Z0-9_]{1,43}$/.test(v);
const stageSet=new Set(['START','GENESIS','CLASSIC','EXTENDED','SNAPSHOT','BLOCK','PRICE','POOLS','TRADES','RECONCILE','METADATA','COMPLETE']);
const ms=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d\d\d)?Z$/.test(s)?Date.parse(s):NaN;
const count=n=>Number.isSafeInteger(n)&&n>=0;
export function buildPacket(x,receipt=null){
 ensure(x.mode==='OPERATOR_LIVE'&&x.unit===UNIT&&x.revision==='4.4.4/J1'&&x.policyHash===hash(policy)&&x.source===DISCLOSURE&&x.owner===OWNER,'WRONG_RUN');
 ensure(x.spendable==='UNKNOWN'&&!x.execution&&!x.retry&&!x.eligibleForPayment&&!x.sourceSigned&&!x.mayConsiderExpansion,'NO_AUTHORITY');
 const done=x.transportAndEvidenceComplete===true;
 const r={ref,version:x.revision,mode:'OPERATOR_LIVE',policyHash:x.policyHash,decision:x.decision,outcome:x.outcome,stage:x.stage,reason:x.reason,
  startedAt:x.startedAt,finishedAt:x.finishedAt,elapsedMs:ms(x.finishedAt)-ms(x.startedAt),sourceSigned:false,payment:'UNKNOWN',retry:false,execution:false,
  marketReads:x.coinGeckoRequests,solanaReads:x.solanaSteps,complete:done,calls:x.calls,receipt:done?receipt:null};
 if(done)ensure(x.metadataSHA256===receipt?.digest&&x.expiresAt===receipt.record.expiresAt&&x.checkedAt===receipt.record.checkedAt,'MISMATCH');
 const packet={format:'rg-observation/1',record:r,digest:hash(r)};
 inspectPacket(packet,ms(r.finishedAt));return packet;
}
export function inspectPacket(packet,now=Date.now(),pin=null){
 const {record:r,digest,format}=packet;
 ensure(format==='rg-observation/1'&&Object.keys(packet).sort().join()==='digest,format,record'&&hash(r)===digest&&(!pin||pin===digest),'DIGEST');
 ensure(Object.keys(r).sort().join()==='calls,complete,decision,elapsedMs,execution,finishedAt,marketReads,mode,outcome,payment,policyHash,reason,receipt,ref,retry,solanaReads,sourceSigned,stage,startedAt,version','HEADER');
 ensure(r.mode==='OPERATOR_LIVE'&&r.version==='4.4.4/J1'&&r.policyHash===hash(policy)&&hash(r.ref)===hash(ref)&&r.payment==='UNKNOWN'&&[r.retry,r.execution,r.sourceSigned].every(v=>v===false),'WRONG_RUN');
 ensure(Number.isSafeInteger(now)&&ms(r.startedAt)<=ms(r.finishedAt)&&ms(r.finishedAt)<=now&&ms(r.finishedAt)-ms(r.startedAt)===r.elapsedMs,'CLOCK');
 ensure(count(r.solanaReads)&&count(r.marketReads)&&r.solanaReads<=7&&r.marketReads<=3&&(!r.marketReads||r.solanaReads>=5)&&r.solanaReads+r.marketReads===r.calls.length,'LIMIT');
 const seq=['GENESIS','CLASSIC','EXTENDED','SNAPSHOT','BLOCK','BLOCK','BLOCK'].slice(0,r.solanaReads).concat(['PRICE','POOLS','TRADES'].slice(0,r.marketReads));
 for(const [i,v] of r.calls.entries()){
  const last=i?r.calls[i-1]:null;
  ensure(Object.keys(v).sort().join()==='channel,finishedAt,http,ms,operation,outcome,startedAt'&&v.channel===(i<r.solanaReads?'SOLANA':'COINGECKO')&&v.operation===seq[i]&&code(v.outcome),'STEPS');
  ensure(ms(v.startedAt)>=(last?ms(last.finishedAt):ms(r.startedAt))&&(!last||ms(v.startedAt)-ms(last.startedAt)>=policy.spacing)&&ms(v.finishedAt)<=ms(r.finishedAt)&&count(v.ms)&&ms(v.finishedAt)-ms(v.startedAt)===v.ms,'TIMING');
  ensure(v.http===null||count(v.http)&&v.http>=100&&v.http<=599,'HTTP');
  if(i<r.calls.length-1||r.complete)ensure(v.http===200&&v.outcome==='JSON_RECEIVED','EARLY_FAILURE');
 }
 ensure(stageSet.has(r.stage)&&code(r.reason)&&code(r.outcome),'CODES');
 if(r.complete===false){
  ensure(r.receipt===null&&r.stage!=='COMPLETE'&&r.decision==='WITHHELD'&&['NETWORK_OR_UNKNOWN','MISSING_OR_INVALID_DATA','PROVIDER_REFUSAL'].includes(r.outcome)&&!['WITHIN_TOLERANCE','PRICE_CONFLICT'].includes(r.reason),'STOP');
  const last=r.calls.at(-1);
  if(last&&last.http!==null&&last.http!==200)ensure(r.reason==='HTTP_'+last.http&&r.stage===last.operation,'STOP_REASON');
  if(r.outcome==='PROVIDER_REFUSAL')ensure([401,403,407,429].includes(last?.http),'STOP_STATUS');
  return {complete:false,expired:null,authority:'UNKNOWN',sourceSigned:false,pricesRecomputed:false};
 }
 const a=r.receipt?.record;
 ensure(r.complete===true&&r.stage==='COMPLETE'&&a?.startedAt===r.startedAt&&ms(a.checkedAt)<=ms(r.finishedAt)&&hash(a.calls)===hash(r.calls)&&r.decision===a.decision,'COMPLETE');
 ensure(a.decision==='MATCH'?r.outcome==='COMPLETE_MATCH'&&r.reason==='WITHIN_TOLERANCE':r.outcome==='COMPLETE_POLICY_HOLD'&&r.reason==='PRICE_CONFLICT','STATUS');
 const check=verifyMetadata(r.receipt,now);
 ensure(verifyMetadata(r.receipt,ms(r.finishedAt)).historical===false&&a.market.price.ageMs===ms(a.market.price.receivedAt)-ms(a.market.price.at),'AGE');
 return {complete:true,expired:check.historical,tokens:check.tokens,authority:'UNKNOWN',sourceSigned:false,pricesRecomputed:false};
}
const dormant={phase:'ARCHIVE',canStart:false,packet:null};
export function session({run,save,clock=Date.now}){
 ensure(typeof run==='function'&&typeof save==='function','OPERATOR_ONLY');
 const cap=randomBytes(32).toString('hex');
 const issued=clock(),deadline=issued+30000;
 let phase='READY',operation=null,packet=null,began=null,attempt=null,last=null,reads=0,resolve;
 const settled=new Promise(done=>resolve=done);
 function status(){
  const now=clock();
  if(phase==='READY'&&(now<issued||now>=deadline)){phase='EXPIRED';resolve(null);}
  return {phase,canStart:phase==='READY',scope:ref,startedAt:began,observedAt:iso(now),operation,reads,last,packet};
 }
 function progress(type,o){
  if(phase!=='READING')return;
  if(type==='issued'&&stageSet.has(o.operation)){operation=o.operation;reads++;}
  if(type==='closed'&&stageSet.has(o.operation))last={operation:o.operation,http:o.http,ms:o.ms};
 }
 function start(){
  if(status().phase!=='READY'||attempt)return false;
  phase='READING';began=iso(clock());
  attempt=Promise.resolve().then(()=>run(progress)).then(({result,receipt})=>{
   const p=buildPacket(result,receipt);const checked=inspectPacket(p,clock());
   ensure(ms(result.startedAt)>=ms(began)&&reads===result.calls.length,'SCOPE');
   const saved=save(p);inspectPacket(saved,clock(),p.digest);packet=saved;phase=checked.complete?'COMPLETE':'STOPPED';operation=result.stage;
  }).catch(()=>{packet=null;operation=null;phase='UNKNOWN';}).finally(()=>resolve(packet));
  return true;
 }
 function authorized(cookie){
  const hit=/^rgJ1=([0-9a-f]{64})$/.exec(cookie??'');
  return !!hit&&timingSafeEqual(Buffer.from(hit[1]),Buffer.from(cap));
 }
 return {status,authorized,start,settled,cap};
}
export async function judgeRoute(req,reply,judge){
 const h=req.headers,port=req.socket.localPort;
 if(h.host!=='127.0.0.1:'+port&&h.host!=='localhost:'+port||h['sec-fetch-site']!=='same-origin'||h['x-runway-observation']!=='1'||h['transfer-encoding']||h['content-encoding']||h.expect||h['x-forwarded-proto']||h.forwarded)return reply(403,{error:'SAME_ORIGIN_REQUIRED'});
 const allowed=judge&&judge.authorized(h.cookie);
 if(req.url==='/api/judge/status'){
  if(req.method!=='GET'||Number(h['content-length']??0)!==0)return reply(405,{error:'STATUS_ONLY'});
  return reply(200,allowed?judge.status():dormant);
 }
 if(!allowed||h.host!=='127.0.0.1:'+port)return reply(403,{error:'ONE_USE_SESSION_REQUIRED'});
 if(req.method!=='POST'||h.origin!=='http://'+h.host||h['content-type']!=='application/json'||h['content-length']!=='2')return reply(400,{error:'NO_ARGUMENTS'});
 const timeout=setTimeout(()=>req.destroy(),1800);
 try{
  const parts=[];for await(const b of req)parts.push(b);
  if(!req.complete||Buffer.concat(parts).toString('utf8')!=='{}')return reply(400,{error:'NO_ARGUMENTS'});
 }finally{clearTimeout(timeout);}
 return judge.start()?reply(202,judge.status()):reply(409,{error:'NOT_REPEATABLE'});
}
