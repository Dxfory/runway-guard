// Read-only, offline verification of the exported *chain* projection (not a signature).
import {readFileSync,lstatSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseWire,validSlot} from './rail-wire.mjs';
import {hash,ensure,q,exact} from './evidence.mjs';
import {archivePin,FIXED,asPrior} from './public-projection.mjs';
import {policy} from './treasury-j1.mjs';
import {stamp} from './compare.mjs';
import {urls} from './public-wire.mjs';
const count=n=>Number.isSafeInteger(n)&&n>=0;
const ms=x=>{ensure(stamp(x),'CLOCK');return Date.parse(x);};
export function checkChain(p,prior=archivePin()){
 const r=p?.record;
 ensure(p?.format==='rg-public-read/1'&&Object.keys(p).sort().join()==='digest,format,record'&&hash(r)===p.digest,'DIGEST');
 ensure(['4.4.6','4.4.7'].includes(r.version)&&r.mode==='PUBLIC_CHAIN'&&['LOCAL_CONNECT_TLS','DIRECT_TLS'].includes(r.route)&&hash(r.scope)===hash(FIXED)&&r.policyHash===hash(policy),'SCOPE');
 ensure(r.decision==='WITHHELD'&&r.authority==='UNKNOWN'&&r.payment==='UNKNOWN'&&[r.execution,r.retry,r.sourceSigned].every(x=>x===false),'BOUNDARY');
 ensure([r.priceAt,r.tradeAt,r.gap,r.poolTradeAt,r.direct,r.eligible,r.total,r.skewMs,r.sourceDigest].every(x=>x===null),'MARKET');
 ensure(r.reason==='CHAIN_ONLY'&&r.stage==='RECONCILE'&&r.changed==='CHAIN_ADVANCED'&&r.signals.slot==='NEWER'&&r.verifiedPool===true,'STATE');
 const t=ms(r.checkedAt);
 ensure(t-ms(r.startedAt)===r.elapsedMs&&count(r.elapsedMs)&&r.elapsedMs<policy.maxDuration,'TIME');
 ensure(r.prior===prior.source&&r.previousSlot===prior.slot&&validSlot(r.slot)&&r.slot>r.previousSlot&&ms(r.blockAt)>=ms(prior.blockAt),'PROGRESSION');
 const [a,b]=r.programs;
 ensure(r.programs.length===2&&a.program==='SPL'&&b.program==='Token-2022'&&a.slot<=b.slot&&b.slot<=r.slot&&r.slot-a.slot<=150,'DISCOVERY');
 for(const x of r.programs)ensure(validSlot(x.slot)&&count(x.count)&&count(x.positive)&&x.positive<=x.count&&x.count<=256,'COVERAGE');
 ensure(count(r.covered)&&r.covered>0&&r.covered<=12&&r.covered<=a.positive&&count(r.excluded)&&r.covered+r.excluded===a.positive+b.positive,'COVERAGE');
 ensure(Object.values(r.exclusions).every(count)&&Object.values(r.exclusions).reduce((n,v)=>n+v,0)===r.excluded,'EXCLUSIONS');
 const slots=[...new Set([a.slot,b.slot,r.slot])];
 ensure(slots.length===r.blocks.length&&r.blocks.every((x,i)=>x.slot===slots[i]&&ms(x.at)<=t&&(!i||ms(x.at)>=ms(r.blocks[i-1].at))),'BLOCKS');
 ensure(r.blockAt===r.blocks.at(-1).at&&ms(r.blockAt)-ms(r.blocks[0].at)<=120000&&ms(r.expiresAt)-ms(r.blocks[0].at)===300000&&t<ms(r.expiresAt),'FRESHNESS');
 const seq=['GENESIS','CLASSIC','EXTENDED','SNAPSHOT',...slots.map(()=>'BLOCK')];
 ensure(seq.length===r.calls.length&&r.calls.length<=7,'COUNT');
 for(const [i,v] of r.calls.entries()){
  ensure(v.channel==='SOLANA'&&v.source==='Solana'&&v.url===urls.SOLANA&&v.op===v.operation&&v.op===seq[i]&&v.http===200&&v.outcome==='JSON_RECEIVED','STEPS');
  const start=ms(v.startedAt),end=ms(v.finishedAt),prev=r.calls[i-1];
  ensure(start>=ms(prev?.finishedAt??r.startedAt)&&(!i||start-ms(prev.startedAt)>=policy.spacing)&&end<=t&&start<=ms(v.receivedAt)&&ms(v.receivedAt)<=end&&end-start===v.ms,'TIMING');
 }
 ensure(/^[0-9a-f]{64}$/.test(r.keys)&&typeof r.quantity==='string'&&/^(?:0|[1-9]\d{0,13})(?:\.\d{1,6})?$/.test(r.quantity)&&q(r.quantity).gt(q('0')),'AMOUNT');
 ensure(r.comparable===(r.keys===prior.keys)&&r.delta===(r.comparable?exact(q(r.quantity).sub(q(prior.quantity))):null),'DELTA');
 return asPrior(p);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const paths=process.argv.slice(2);ensure(paths.length>0&&paths.length<=3,'ARGUMENTS');
  let prior=archivePin();
  for(const p of paths){
   ensure(!p.startsWith('\\\\')&&p.endsWith('.json'),'FILE');
   const s=lstatSync(p);ensure(s.isFile()&&!s.isSymbolicLink()&&s.size<65536,'FILE');
   const checked=checkChain(parseWire(readFileSync(p,'utf8'),true),prior);
   prior=checked;console.log(JSON.stringify({verified:'DIGEST_SCOPE_TIMES_DELTA_ONLY',slot:prior.slot,digest:prior.digest,
    historical:Date.now()>=ms(prior.expiresAt),market:false,payment:'UNKNOWN',sourceSigned:false}));
  }
 }catch{console.error('Not a valid advancing chain-only series. Supply the first read through the target in order.');process.exitCode=1;}
}
