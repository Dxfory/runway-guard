import {setTimeout as wait} from 'node:timers/promises';
import {evaluate,policy,verifyMetadata} from './treasury-j1.mjs';
import {iso} from './compare.mjs';
import {ensure} from './evidence.mjs';
import {urls} from './public-wire.mjs';

// API Date is response-generation evidence, never a substitute for block, quote or trade time.
export async function observe({reader,signal,mode='PUBLIC_CHAIN',progress=()=>{},clock=Date.now,pause=ms=>wait(ms,undefined,{signal})}){
 ensure(['PUBLIC_CHAIN','PUBLIC_READ'].includes(mode),'MODE');
 let receipt=null,retryAfter=null,badCache=null;
 const provenance=[];
 const result=await evaluate({mode,clock,pause,
  write(file,value){
   if(file==='metadata.json')receipt=structuredClone(value);
   if(file.endsWith('-claim.json'))progress(value.operation,value.seq);
  },
  read(file){ensure(file==='metadata.json');return structuredClone(receipt);},
  send:async(channel,op,input)=>{
   signal.throwIfAborted();
   const r=await reader.send(channel,op,input,signal);
   const time=clock(),date=Number.isSafeInteger(r.date)?r.date:null;
   if(r.next)retryAfter=Math.max(retryAfter||0,r.next);
   const age=Number.isSafeInteger(r.age)?r.age:null;
   const ageMs=Math.max(age===null?0:age*1000,date===null?0:time-date);
   const item={op,source:channel==='SOLANA'?'Solana':op==='PRICE'?'CoinGecko':'GeckoTerminal',
    url:channel==='SOLANA'?urls.SOLANA:urls[op],serverAt:date===null?null:iso(date),cacheSeconds:age,receivedAt:iso(time)};
   provenance.push(item);
   if(r.http===200&&!r.reason){
    // Even without a last-trade field, pool freshness must have a bounded transport clock.
    if(date!==null&&date>time+3000)badCache='FUTURE_SERVER';
    else if(op==='POOLS'&&date===null)badCache='POOL_HTTP_TIME_MISSING';
    else if(ageMs>=(op==='POOLS'?120000:300000))badCache='STALE_PROVIDER_CACHE';
    if(badCache)return {http:200,reason:'INVALID_RESPONSE'};
   }
   return r;
  }
 });
 ensure(result.calls.length===provenance.length&&!signal.aborted,'CANCELLED');
 if(badCache)result.reason=badCache;
 if(result.transportAndEvidenceComplete){
  ensure(result.metadataSHA256===receipt.digest&&!verifyMetadata(receipt,clock(),mode).historical,'EXPIRY');
  ensure(result.decision===receipt.record.decision&&result.policyHash===receipt.record.policyHash,'RECEIPT');
  const item=provenance.at(-2);
  ensure(item?.op==='POOLS'&&item.serverAt&&policy.marketCap===3,'POOL_CLOCK');
  const cutoff=Math.min(Date.parse(receipt.record.expiresAt),Date.parse(item.serverAt)+120000,Date.parse(item.receivedAt)+120000-(item.cacheSeconds??0)*1000);
  result.expiresAt=iso(cutoff);
  if(cutoff<=clock()){
   result.decision='WITHHELD';result.transportAndEvidenceComplete=false;result.reason='STALE_PROVIDER_CACHE';
  }
 }
 return {result,provenance,retryAfter};
}
