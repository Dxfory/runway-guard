import test from 'node:test';
import assert from 'node:assert/strict';
import {reads} from '../docs/reads.mjs';
import {checkRead,recordFor,money,coins} from '../docs/decision.mjs';
import {memoryBook,TTL,LIMIT} from '../docs/memory.mjs';
import {projectDemand} from '../docs/plan.mjs';
import {USDC,POOL,WSOL,policy,derive,direct,marketURL} from '../src/review/treasury-j1.mjs';
import {rpcBody} from '../src/review/operator-read.mjs';
import {decode} from '../src/review/archive.mjs';
import {lexical} from '../src/review/market-decimal.mjs';
import {consent} from '../src/review/operator.mjs';
import {makePublicReader} from '../src/review/public-wire.mjs';
import {applyReading,expire,initial} from '../src/review/watch.mjs';
import {hash} from '../src/review/evidence.mjs';
import {seatFor} from '../src/review/seat.mjs';
import {configurePlanner} from '../src/review/provider.mjs';
import {start} from '../src/server.mjs';

const clips=await Promise.all(reads.map(recordFor));
const now=Date.parse(reads.at(-1).checkedAt);
test('Selected chain-only fields match the three pinned excerpts',()=>{
 assert.deepEqual(clips.map(c=>c.digest),[
  '2cdd2e2b54011b86bea851e27e37929078ad699e0d2e13c4aed33b2e194fbf02',
  'dc86f2341235eec43734355761f2272b3c907bb9843942212186ae7dc5441818',
  'f1adcc4fa5ad73740cf13b8d9966cb1afc201b2793761e7160702b1000fdc9a2'
 ]);
 assert.deepEqual(reads.map(x=>x.slot),[481386942,481387265,481387588]);
 assert.equal(coins(reads[0].quantity),'1,450,000.0201');
});
test('A replay cannot promote a decision, claim a payment or accept a failed read',()=>{
 for(const invalid of [{decision:'MATCH'},{payment:'PAID'},{execution:true},{slot:0},{verifiedPool:false},{steps:[]}]){
  assert.throws(()=>checkRead({...reads[0],...invalid}));
 }
});
const bill={amount:'100.01',term:'1',mode:'BILL',buffer:'0.01',reserve:'',fee:'',route:'UNSET'};
test('Round fractional cent buffers up; bill and monthly burn have no cash conclusion',()=>{
 const a=projectDemand(clips[0],0,bill);
 assert.equal(money(a.subtotalCents),'$100.03');
 assert.deepEqual(a.excludedInputs,['fee','reserve']);
 const b=projectDemand(clips[0],0,{...bill,term:'12',mode:'BURN'});
 assert.equal(b.subtotalCents,'120025');assert.equal(b.coveragePercent,null);
 assert.equal(b.decision,'WITHHELD');assert.equal(b.signed,false);
});
test('Reject imprecise demand, invalid horizon, invented scope and negative values',()=>{
 for(const invalid of [{amount:'1e2'},{term:'366'},{mode:'BURN',term:'0'},{fee:'-1'},{buffer:'100.01'},{reserve:'2.222'},{balance:'1'}]){
  assert.throws(()=>projectDemand(clips[0],0,{...bill,...invalid}));
 }
});
test('Memory is scoped, bounded, opt-in, time-limited and erasable',()=>{
 let t=now;const m=new Map(),data={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
 const book=memoryBook({access:()=>data,clock:()=>t});
 book.log(clips[0],0,'OPENED');assert.equal(m.size,0);
 assert.equal(book.state(clips[2]).x.events.length,0);
 assert.throws(()=>book.log(clips[0],0,'FREE_TEXT'));
 book.configure(clips[0],0,true);assert.equal(m.size,1);
 for(let i=0;i<30;i++){t+=5000;book.log(clips[0],0,'CHECKED_SOURCE');}
 assert.equal(book.state(clips[0]).x.events.length,LIMIT);
 t+=TTL;assert.equal(book.state(clips[0]).x.events.length,0);
 assert.equal(book.clear(clips[0],0),true);assert.equal(m.size,0);
});
test('The fixed Orca pool derives from the expected seeds and bump',()=>{
 assert.equal(derive().address,POOL);assert.equal(derive().bump,255);
});
test('Only the fixed mainnet read operations are serializable',()=>{
 assert.equal(JSON.parse(rpcBody({op:'GENESIS',seq:1})).method,'getGenesisHash');
 assert.throws(()=>rpcBody({op:'GENESIS',seq:1,extra:'unexpected'}));
 assert.throws(()=>rpcBody({op:'SNAPSHOT',seq:4,accounts:[USDC],slot:1}));
});
test('The keyless reader rejects a market request before opening a connection',async()=>{
 const prior=process.env.HTTPS_PROXY,low=process.env.https_proxy;
 try{
  delete process.env.HTTPS_PROXY;delete process.env.https_proxy;
  await assert.rejects(makePublicReader().send('COINGECKO','PRICE',USDC,new AbortController().signal),{code:'CHAIN_ONLY'});
 }finally{if(prior!==undefined)process.env.HTTPS_PROXY=prior;if(low!==undefined)process.env.https_proxy=low;}
});
test('Only mint, pool, and trade endpoints are used for the committed pair',()=>{
 for(const [op,asset] of [['PRICE',USDC],['POOLS',USDC],['TRADES',POOL]]){
  const u=new URL(marketURL(op,asset));
  assert.equal(u.origin,'https://pro-api.coingecko.com');assert.ok(u.href.includes(op==='PRICE'?USDC:POOL));
 }
 assert.throws(()=>marketURL('PRICE',WSOL));assert.throws(()=>marketURL('TRADES',USDC));
});
test('Lexical decimals are bounded; duplicate keys and prototype fields are rejected',()=>{
 assert.equal(lexical('1.'+'0'.repeat(96)),'VALID_F65_TO_96');assert.equal(lexical('1.'+'0'.repeat(97)),'FRACTION_WIDTH');
 assert.equal(lexical('1e-2'),'SYNTAX');assert.throws(()=>decode('{"a":1,"a":2}'));assert.throws(()=>decode('{"__proto__":{}}'));
});
// Boundary inputs exercise arithmetic only. No provider response, capture, or UI imports these test rows.
const trade=(mods={},id='unit')=>({type:'trade',id:'solana_'+id,attributes:{from_token_address:USDC,to_token_address:WSOL,pool_address:POOL,is_anomalous:false,price_from_in_usd:'1.02',volume_in_usd:'1',block_timestamp:new Date(now).toISOString(),...mods}});
const classify=rows=>direct({data:rows},POOL,'1',now);
test('Exactly 200 bps matches; an arbitrarily small excess requires review',()=>{
 assert.equal(classify([trade()]).conflict,false);
 assert.equal(classify([trade({price_from_in_usd:'1.020000000000000000000000000000001'})]).conflict,true);
});
test('Stale, reversed, anomalous, tiny and inconsistent prints cannot establish a mark',()=>{
 for(const attrs of [{block_timestamp:new Date(now-300000).toISOString()},{is_anomalous:true},{volume_in_usd:'0.99'},{from_token_address:WSOL,to_token_address:USDC}]){
  assert.throws(()=>classify([trade(attrs)]));
 }
 assert.throws(()=>classify([trade(),trade()]));
 assert.throws(()=>classify([trade(),trade({price_from_in_usd:'1.03'},'other')]));
});
test('Conflict recovery needs two distinct clears; expiry invalidates the signal',()=>{
 const shift=(i,level)=>({pin:hash(i),projection:hash('same scope'),slot:i,observed:now+i*5000,price:now+i*5000,trade:now+i*5000,freshUntil:now+i*5000+120000,level,policy:hash(policy)});
 const one=applyReading(initial(),shift(1,'CONFLICT'),now+5000);
 const two=applyReading(one,shift(2,'IN_RANGE'),now+10000);
 const three=applyReading(two,shift(3,'IN_RANGE'),now+15000);
 assert.equal(one.event,'OPEN');assert.equal(two.event,'FIRST_CLEAR');assert.equal(three.event,'RECOVERED');
 assert.equal(expire(three,now+135000).level,'UNKNOWN');
});
test('Time, explicit permission, quota and route are checked before touching a key',()=>{
 const permit={RUNWAY_PERMISSION:'APPROVED_ONE_READ',RUNWAY_WINDOW:'a'.repeat(32),RUNWAY_ROUTE:'PUBLIC_DIRECT_TLS',RUNWAY_BILLING:'EXISTING_INCLUDED_ONLY',RUNWAY_CG_RPM:'65',RUNWAY_CG_REMAINING:'3',RUNWAY_START_BY:String(now+300000)};
 assert.equal(consent(permit,'judge',now).quota,3);
 for(const x of [{RUNWAY_CG_RPM:'64'},{RUNWAY_CG_REMAINING:'2'},{RUNWAY_START_BY:String(now)},{RUNWAY_PERMISSION:''},{HTTPS_PROXY:'set'}])assert.throws(()=>consent({...permit,...x},'judge',now));
 assert.throws(()=>consent(permit,'watch',now));
});
test('A seat is non-repeatable, expires on time and cannot silently call a model',()=>{
 const session={cap:'b'.repeat(64),status:()=>({canStart:true})};
 let time=now;const a=seatFor('judge',session,()=>time);
 assert.match(a.claim(a.ticket),/HttpOnly/);assert.equal(a.claim(a.ticket),null);
 const b=seatFor('fresh',session,()=>time);time+=28000;assert.equal(b.claim(b.ticket),null);
 assert.equal(configurePlanner().state(),'OFF');assert.equal(configurePlanner({enable:true,env:{}}).state(),'NOT_AUTHORIZED');
});
test('Default service serves exactly the demo assets, not source, secrets or privileged calls',async t=>{
 const {service,base}=await start({port:0});t.after(()=>{service.closeAllConnections();service.close();});
 for(const asset of ['/','/mark.svg','/style.css','/ui.mjs','/reads.mjs','/decision.mjs','/plan.mjs','/memory.mjs']){
  const r=await fetch(base+asset);assert.equal(r.status,200);assert.ok((await r.text()).length>0);
 }
 for(const asset of ['/src/server.mjs','/.env.example','/package.json','/api/seat','/api/judge/observe','/api/fresh/status','/api/watch/start'])assert.ok((await fetch(base+asset)).status>=400);
});
