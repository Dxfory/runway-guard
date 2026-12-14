// J1, a new observed time for the reference used by H4. Same locked token, pool, sampling and comparison policy.
import {q,Z,exact,hash,ensure,fail} from './evidence.mjs';
import {GENESIS,PROGRAMS} from './snapshot.mjs';
import {validKey,validSlot,parseWire} from './rail-wire.mjs';
import {stamp,iso,rules} from './compare.mjs';
import {derive,POOL,CONFIG,AMM,USDC,WSOL,verifyWhirlpool,marketURL,choosePools,direct} from './observed-market.mjs';
export {derive,POOL,CONFIG,AMM,USDC,WSOL,marketURL,choosePools,direct};
export const OWNER='ATESfxbwt3SRhSHc4nbk8BG6P8Nm8TAjsHfQCbgC2er4';
export const DISCLOSURE='https://metadao.fi/companies/credible';
export const UNIT='J1_CREDIBLE_FIXED_USDC';
const dex=['orca','orca-whirlpool'];
export const policy=Object.freeze({id:'J1/1',owner:OWNER,priceFractionCap:96,volumeFractionCap:96,pool:POOL,program:AMM,tier:4,...rules,input:USDC,output:WSOL,role:'PUBLISHED_TREASURY_REFERENCE_ONLY',marketCap:3,rpcCap:7,slotSpan:150,perProgram:256,selectedCap:12,maxDuration:83000,spacing:1450});
const plain=s=>typeof s==='string'&&/^(0|[1-9]\d{0,16})(\.\d{1,26})?$/.test(s)&&q(s).gt(Z);
const raw=x=>typeof x==='string'&&/^(0|[1-9]\d{0,19})$/.test(x)&&BigInt(x)<=18446744073709551615n;
const time=n=>Number.isSafeInteger(n)&&n>0&&n<4102444800;
const plus=(d,label)=>{d[label]=(d[label]||0)+1;};
const order=(a,b)=>a===b?0:a<b?-1:1;
const NATIVE='11111111111111111111111111111111';
const rejectable=[USDC,WSOL,OWNER,NATIVE,...PROGRAMS];
const safeId=s=>validKey(s)&&!rejectable.includes(s);
function inspect(row,n){
 const a=row?.data?.parsed,i=a?.info,b=i?.tokenAmount;
 ensure(row?.owner===PROGRAMS[n]&&row.executable===false&&a?.type==='account'&&i?.owner===OWNER&&validKey(i.mint),'TOKEN_IDENTITY');
 ensure(raw(b?.amount)&&Number.isInteger(b.decimals)&&b.decimals>=0&&b.decimals<=255,'TOKEN_UNITS');
 if(i.mint===USDC)ensure(n===0&&b.decimals===6&&i.isNative===false,'MINT_SEMANTICS');
 const blocked=n?'EXTENSION_UNKNOWN':i.isNative||i.mint===WSOL?'WRAPPED_NATIVE':i.mint!==USDC?'OTHER_MINT':
   i.state!=='initialized'?'UNAVAILABLE_STATE':i.delegate!=null||i.delegatedAmount!=null||i.closeAuthority!=null?'AUTHORITY_REVIEW':
   i.extensions!=null?'EXTENSION_UNKNOWN':null;
 return {blocked,amount:b.amount,mint:i.mint};
}
const context=(x,min=1)=>{
 ensure(validSlot(x?.context?.slot)&&x.context.slot>=min&&Array.isArray(x.value),'RPC_CONTEXT');
 return x.context.slot;
};
function discover(c,page,n,set,selected){
 const slot=context(page,c.programs.at(-1)?.slot);
 ensure(page.value.length<=policy.perProgram,'DISCOVERY_CAP');
 if(n)ensure(slot-c.programs[0].slot<=policy.slotSpan,'SLOT_SPREAD');
 const line={program:n?'Token-2022':'SPL',slot,count:page.value.length,positive:0};
 c.programs.push(line);
 for(const row of page.value){
  ensure(safeId(row?.pubkey)&&![AMM,CONFIG,POOL].includes(row.pubkey)&&!set.has(row.pubkey),'DUPLICATE_OR_BAD_ACCOUNT');set.add(row.pubkey);
  const a=inspect(row.account,n);
  if(a.amount==='0')continue;
  line.positive++;
  if(a.blocked){plus(c.excludedBy,a.blocked);c.excluded++;continue;}
  selected.push({id:row.pubkey,amount:a.amount});c.selected++;
  ensure(c.selected<=policy.selectedCap,'SELECTION_CAP');
 }
 return slot;
}
function snapshot(c,rows,view){
 const s=context(view,c.programs[1].slot);
 ensure(s-c.programs[0].slot<=policy.slotSpan,'SLOT_SPREAD');
 ensure(view.value.length===rows.length+2,'RECHECK_MISSING');c.verifiedPool=verifyWhirlpool(view.value.at(-1),s);
 const v=view.value[0],m=v?.data?.parsed;
 ensure(v?.owner===PROGRAMS[0]&&v.executable===false&&m?.type==='mint'&&m.info?.isInitialized===true&&m.info.decimals===6&&m.info.extensions==null,'MINT_IDENTITY');
 let sum=0n;
 for(let i=0;i<rows.length;i++){
  const info=inspect(view.value[i+1],0);
  ensure(!info.blocked&&info.mint===USDC&&info.amount!=='0','RECHECK_RESTRICTED');
  ensure(info.amount===rows[i].amount,'BALANCE_CHANGED');
  sum+=BigInt(info.amount);
 }
 ensure(raw(sum.toString())&&sum>0n,'INVALID_AMOUNT');
 ensure(raw(m.info.supply)&&sum<=BigInt(m.info.supply),'SUPPLY_CONFLICT');
 c.slot=s;c.commitment='finalized';c.mint=USDC;c.decimals=6;
 c.quantity={authority:OWNER,mint:USDC,unit:'USDC',decimals:6,accounts:rows.map(x=>({key:x.id,baseUnits:x.amount})),baseUnits:sum.toString(),tokens:exact(q(sum.toString()).div(q('1000000')))};
 amountProof(c);
 return exact(q(sum.toString()).div(q('1000000')));
}
function amountProof(c){
 ensure(c.quantity&&c.quantity.mint===USDC&&c.quantity.unit==='USDC'&&c.quantity.decimals===6&&c.quantity.authority===OWNER,'QUANTITY');
 const a=c.quantity.accounts;
 ensure(Array.isArray(a)&&a.length===c.selected&&a.every((x,i)=>safeId(x.key)&&![AMM,CONFIG,POOL].includes(x.key)&&(!i||x.key>a[i-1].key)&&raw(x.baseUnits)&&x.baseUnits!=='0'),'QUANTITY_ACCOUNTS');
 const sum=a.reduce((v,x)=>v+BigInt(x.baseUnits),0n);
 ensure(raw(sum.toString())&&c.quantity.baseUnits===sum.toString()&&c.quantity.tokens===exact(q(sum.toString()).div(q('1000000'))),'QUANTITY_MATH');
 return c.quantity.tokens;
}
const dates=(a,now)=>{
 const values=a.map(v=>Date.parse(v));
 ensure(a.every(stamp)&&values.every(v=>v<=now),'FUTURE');
 ensure(now-Math.min(...values)<300000,'STALE_SCOPE');
 ensure(Math.max(...values)-Math.min(...values)<=120000,'SKEW');
 return Math.min(...values)+300000;
};
const sum=o=>Object.values(o).reduce((s,v)=>{ensure(Number.isSafeInteger(v)&&v>=0,'COUNT');return s+v;},0);
const required=['unit','revision','mode','policyHash','startedAt','checkedAt','expiresAt','owner','scope','market','calls','decision','sourceSigned','amountExported','payment','retry'];
const ordered=(x,t)=>stamp(x)&&stamp(t)&&Date.parse(x)<=Date.parse(t);
export function verifyMetadata(receipt,clock,mode='OPERATOR_LIVE'){
 const {record:r,digest}=receipt;
 ensure(Object.keys(receipt).sort().join()==='digest,record'&&hash(r)===digest,'DIGEST');
 ensure(required.every(k=>Object.hasOwn(r,k))&&Object.keys(r).length===required.length&&r.revision==='4.4.4/J1'&&r.mode===mode&&['OFFLINE_UNIT_ONLY','OPERATOR_LIVE','PUBLIC_READ'].includes(mode),'MODE');
 ensure(r.unit===UNIT&&r.owner===OWNER&&r.policyHash===hash(policy)&&r.amountExported===true&&[r.sourceSigned,r.payment,r.retry].every(x=>x===false),'BOUNDARY');
 const c=r.scope,p=r.market.pool,d=r.market.trade,b=r.market.price;
 const pairs=c.programs,t=Date.parse(r.checkedAt);
 ensure(ordered(r.startedAt,r.checkedAt)&&t-Date.parse(r.startedAt)<policy.maxDuration&&Number.isSafeInteger(clock)&&clock>=t,'BAD_CLOCK');
 ensure(c.mint===USDC&&c.decimals===6&&c.commitment==='finalized'&&validSlot(c.slot)&&pairs.length===2&&
  pairs[0].program==='SPL'&&pairs[1].program==='Token-2022'&&pairs[0].slot<=pairs[1].slot&&pairs[1].slot<=c.slot&&c.slot-pairs[0].slot<=150,'SCOPE');
 ensure(pairs.every(v=>validSlot(v.slot)&&Number.isSafeInteger(v.count)&&Number.isSafeInteger(v.positive)&&v.count>=v.positive&&v.positive>=0&&v.count<=256),'COVERAGE');
 ensure(Number.isInteger(c.selected)&&c.selected>0&&c.selected<=12&&c.selected<=pairs[0].positive&&c.selected+c.excluded===pairs[0].positive+pairs[1].positive&&sum(c.excludedBy)===c.excluded,'SELECTION');
 ensure(hash(c.verifiedPool)===hash({address:POOL,program:AMM,config:CONFIG,tier:4,bump:255,a:WSOL,b:USDC,slot:c.slot,role:'OBSERVATION_NOT_EXECUTION'}),'POOL_ATTESTATION');
 const tokens=amountProof(c);
 if(mode!=='OFFLINE_UNIT_ONLY')ensure(pairs[0].slot>480973408&&Date.parse(c.blocks[0].at)>Date.parse('2026-12-13T11:20:00.000Z'),'INDEPENDENT_TIME');
 const slots=[...new Set([...pairs.map(x=>x.slot),c.slot])];
 ensure(c.blocks.length===slots.length&&c.blocks.every((v,i)=>v.slot===slots[i]&&stamp(v.at)&&(i===0||ordered(c.blocks[i-1].at,v.at)))&&c.blockAt===c.blocks.at(-1).at,'BLOCK_SCOPE');
 ensure(b.mint===USDC&&b.currency==='USD'&&ordered(b.at,b.receivedAt)&&ordered(b.receivedAt,p.receivedAt)&&ordered(p.receivedAt,d.receivedAt)&&ordered(d.at,d.receivedAt)&&ordered(d.receivedAt,r.checkedAt),'CLOCK');
 ensure(p.input===USDC&&p.output===WSOL&&p.address===POOL&&dex.includes(p.venue)&&['BASE_TO_QUOTE','QUOTE_TO_BASE'].includes(p.orientation)&&p.pageCount===sum(p.omitted)+p.eligible&&p.pageCount===1&&p.eligible===1&&p.rule==='PRECOMMITTED_PDA','POOL');
 ensure([d.pageCount,d.direct,d.eligible,d.tieCount].every(v=>Number.isSafeInteger(v)&&v>0)&&d.pageCount===sum(d.firstReason)&&d.pageCount<=300&&d.eligible>0&&d.eligible===d.firstReason.ELIGIBLE&&d.direct>=d.eligible&&d.direct<=d.pageCount&&d.tieCount>=1&&d.tieCount<=d.eligible&&typeof d.conflict==='boolean','TRADES');
 ensure(sum(d.directionalPrice)===d.direct&&sum(d.directionalVolume)===d.direct&&d.previousPredicate.total===d.pageCount&&d.previousPredicate.direct===d.direct&&d.previousPredicate.eligible<=d.eligible&&sum(d.previousPredicate.firstReason)===d.pageCount,'PARSER_COMPARISON');
 ensure((d.conflict?'GT_200_BPS':'LE_200_BPS')===d.differenceBand&&r.decision===(d.conflict?'REVIEW':'MATCH'),'POLICY');
 const times=[...c.blocks.map(v=>v.at),b.at,d.at];
 const expiry=Math.min(dates(times,t),Date.parse(p.receivedAt)+120000,p.reportedLastTrade===null?Infinity:Date.parse(p.reportedLastTrade)+300000);
 ensure((p.reportedLastTrade===null||ordered(p.reportedLastTrade,p.receivedAt))&&expiry>t&&r.expiresAt===iso(expiry),'EXPIRED');
 const expected=['GENESIS','CLASSIC','EXTENDED','SNAPSHOT',...slots.map(()=>'BLOCK'),'PRICE','POOLS','TRADES'];
 ensure(expected.length===r.calls.length&&r.calls.length<=10&&r.calls.every((x,i)=>x.operation===expected[i]&&x.channel===(i<expected.length-3?'SOLANA':'COINGECKO')&&x.http===200&&x.outcome==='JSON_RECEIVED'&&ordered(i?r.calls[i-1].finishedAt:r.startedAt,x.startedAt)&&ordered(x.startedAt,x.finishedAt)&&x.ms===Date.parse(x.finishedAt)-Date.parse(x.startedAt)&&ordered(x.finishedAt,r.checkedAt)&&(!i||Date.parse(x.startedAt)-Date.parse(r.calls[i-1].startedAt)>=policy.spacing)),'TRACE');
 ensure(r.calls.at(-3).finishedAt===b.receivedAt&&r.calls.at(-2).finishedAt===p.receivedAt&&r.calls.at(-1).finishedAt===d.receivedAt,'RECEIPT_TIME');
 return {tokens,check:'PINNED_UNITS_AND_STRUCTURE_ONLY',historical:clock>=expiry,sourceSigned:false,recomputedPrices:false,spendable:'UNKNOWN',eligibleForPayment:false};
}
const cleanCause=e=>typeof e?.code==='string'&&/^[A-Z0-9_]{2,44}$/.test(e.code)?e.code:'NO_RESPONSE';
const transport=/^(?:NO_RESPONSE|NETWORK|HTTP_|CLIENT_LIMIT|TIMEOUT|BODY_LIMIT|CONNECTION|TLS_HANDSHAKE|AUTH_TRANSPORT|HTTP_PROTOCOL|PROXY_TUNNEL|CLOCK_REVERSED|UNCLASSIFIED_TRANSPORT|TIME_LIMIT|PROTOCOL_VERSION|CONNECT_UNSUPPORTED|NAME_RESOLUTION|INVALID_RESPONSE|EARLY_END|CANCELLATION)/;
function actual(d){return d && (typeof d==='object') && !Array.isArray(d);}
export async function evaluate({send,write,read,clock,pause,mode}){
 ensure(['OFFLINE_UNIT_ONLY','OPERATOR_LIVE','PUBLIC_READ','PUBLIC_CHAIN'].includes(mode),'MODE');
 const started=clock(),calls=[],scope={programs:[],selected:0,excluded:0,excludedBy:{},blocks:[]},market={price:{},pool:{},trade:{}};
 let last=null,stage='START',price=null,trade=null,recomputed=false,offline=null,receipt=null,sol=0,cg=0;
 const response=async(channel,operation,params={})=>{
  stage=operation;
  const rpc=channel==='SOLANA';
  if(rpc){ensure(!cg&&sol<7,'READ_LIMIT');sol++;}
  else{ensure(sol>=5&&cg<3&&operation===['PRICE','POOLS','TRADES'][cg],'READ_LIMIT');cg++;}
  if(last!==null){let gap=last+policy.spacing-clock();if(gap>0)await pause(gap+6);}
  const t=clock();
  ensure(t-started>=0&&t-started<policy.maxDuration-11000,'TIME_LIMIT');
  ensure(last===null||t-last>=policy.spacing,'CLOCK_REVERSED');last=t;
  const seq=calls.length+1,trace={channel,operation,startedAt:iso(t),http:null,finishedAt:null,outcome:'UNKNOWN'};
  const input=rpc?JSON.stringify({seq,op:operation,...params}):marketURL(operation,params.asset);
  const claim={...trace,seq,fingerprint:textDigest(input),retry:false};
  write('step-'+seq+'-claim.json',claim);calls.push(trace);
  try{
   const res=await send(channel,operation,input);
   ensure(res&&Number.isSafeInteger(res.http)&&res.http>=100&&res.http<=599||res&&res.http===null,'NO_RESPONSE');
   trace.http=res.http;
   if(res.http!==200&&res.http!==null)fail('HTTP_'+res.http);
   if(res.reason)fail(approvedCause(res.reason));
   ensure(res.http===200,'NO_RESPONSE');
   let x;
   try{x=parseWire(res.raw);}catch(e){fail(e?.code==='DUPLICATE_KEY'?'DUPLICATE_KEY':'WIRE_JSON');}
   if(rpc)ensure(actual(x)&&x.id===1&&x.jsonrpc==='2.0'&&Object.keys(x).sort().join()==='id,jsonrpc,result'&&x.result!=null,'RPC_INCOMPLETE');
   trace.outcome='JSON_RECEIVED';
   return rpc?x.result:x;
  }catch(e){trace.outcome=cleanCause(e);throw e;}
  finally{trace.finishedAt=iso(clock());trace.ms=Date.parse(trace.finishedAt)-t;write('step-'+seq+'-status.json',trace);}
 };
 const chain=(op,param)=>response('SOLANA',op,param);
 const get=(op,asset)=>response('COINGECKO',op,{asset});
 const doneAt=()=>Date.parse(calls.at(-1).finishedAt);
 const meta={schema:'rg-j1/1',unit:UNIT,mode,revision:'4.4.4/J1',startedAt:iso(started),role:'PUBLISHED_TREASURY_REFERENCE_ONLY',owner:OWNER,
   source:DISCLOSURE,
   policyHash:hash(policy),sourceSigned:false,retry:false,eligibleForPayment:false,execution:false,spendable:'UNKNOWN',
   scope,market,calls,decision:'WITHHELD',outcome:'MISSING_OR_INVALID_DATA',reason:'UNFINISHED',transportAndEvidenceComplete:false,mayConsiderExpansion:false};
 try{
  ensure(await chain('GENESIS')===GENESIS['mainnet-beta'],'WRONG_GENESIS');
  const selected=[],seen=new Set();
  const s=discover(scope,await chain('CLASSIC'),0,seen,selected);
  const floor=discover(scope,await chain('EXTENDED',{slot:s}),1,seen,selected);
  ensure(selected.length>0,'NO_ELIGIBLE_USDC');selected.sort((a,b)=>order(a.id,b.id));
  const amount=snapshot(scope,selected,await chain('SNAPSHOT',{accounts:selected.map(x=>x.id),slot:floor}));
  let prior=0;
  for(const slot of new Set([s,floor,scope.slot])){
   const u=await chain('BLOCK',{slot});ensure(time(u)&&u>=prior,'BLOCK_TIME');prior=u;
   const at=iso(u*1000);scope.blocks.push({slot,at});ensure(u*1000<=doneAt(),'FUTURE');ensure(doneAt()-u*1000<300000,'STALE_SCOPE');
  }
  scope.blockAt=scope.blocks.at(-1).at;
  if(mode!=='OFFLINE_UNIT_ONLY')ensure(s>480973408&&Date.parse(scope.blocks[0].at)>Date.parse('2026-12-13T11:20:00.000Z'),'INDEPENDENT_TIME');
  const times=scope.blocks.map(x=>x.at);dates(times,clock());
  if(mode==='PUBLIC_CHAIN'){stage='RECONCILE';fail('CHAIN_ONLY');}
  const vals=await get('PRICE',USDC);
  ensure(actual(vals)&&Object.keys(vals).length===1&&Object.hasOwn(vals,USDC),'PRICE_MINT');
  const quote=vals[USDC];ensure(plain(quote?.usd)&&time(quote.last_updated_at),'PRICE_UNITS');
  price=quote.usd;const qTime=quote.last_updated_at*1000;
  Object.assign(market.price,{mint:USDC,currency:'USD',at:iso(qTime),receivedAt:iso(doneAt()),ageMs:doneAt()-qTime});
  ensure(qTime<=doneAt(),'FUTURE');ensure(doneAt()-qTime<300000,'STALE_PRICE');
  times.push(iso(qTime));dates(times,clock());
  const poolFeed=await get('POOLS',USDC);let pool;
  try{pool=choosePools(poolFeed,price,doneAt(),market.pool);}catch(e){plus(market.pool.omitted,cleanCause(e));throw e;}
  write('chosen-pool.json',market.pool);dates(times,clock());
  trade=direct(await get('TRADES',pool.address),pool.address,price,doneAt(),market.trade);
  stage='RECONCILE';const t=clock();
  ensure(t-started<policy.maxDuration,'TIME_LIMIT');
  times.push(iso(trade.observedAt));
  const expiry=Math.min(dates(times,t),Date.parse(market.pool.receivedAt)+120000,pool.reportedLastTrade?Date.parse(pool.reportedLastTrade)+300000:Infinity);
  ensure(expiry>t,'CAPTURE_EXPIRED');
  const canonical=q(amount).mul(q(price)),observed=q(amount).mul(q(trade.value));
  const conflict=canonical.sub(observed).abs().mul(q('10000')).gt(canonical.mul(q('200')));
  ensure(canonical.gt(Z)&&observed.gt(Z)&&conflict===trade.conflict,'ARITHMETIC');
  recomputed=true;
  const decision=conflict?'REVIEW':'MATCH';
  const record={unit:UNIT,revision:meta.revision,mode,policyHash:hash(policy),startedAt:meta.startedAt,checkedAt:iso(t),expiresAt:iso(expiry),
    owner:OWNER,scope,market,calls,decision,sourceSigned:false,amountExported:true,payment:false,retry:false};
  receipt={record,digest:hash(record)};
  stage='METADATA';verifyMetadata(receipt,clock(),mode);write('metadata.json',receipt);
  const disk=read('metadata.json');ensure(disk.digest===receipt.digest,'PERSISTENCE');offline=verifyMetadata(disk,clock(),mode);ensure(!offline.historical,'CAPTURE_EXPIRED');
  meta.decision=decision;meta.checkedAt=record.checkedAt;meta.expiresAt=record.expiresAt;meta.metadataSHA256=receipt.digest;
  meta.maxSourceSkewMs=Math.max(...times.map(Date.parse))-Math.min(...times.map(Date.parse));
  meta.outcome=conflict?'COMPLETE_POLICY_HOLD':'COMPLETE_MATCH';meta.reason=conflict?'PRICE_CONFLICT':'WITHIN_TOLERANCE';
  meta.transportAndEvidenceComplete=mode!=='OFFLINE_UNIT_ONLY';meta.mayConsiderExpansion=false;stage='COMPLETE';
 }catch(e){
  meta.reason=cleanCause(e);
  if(mode==='PUBLIC_CHAIN'&&meta.reason==='CHAIN_ONLY')meta.outcome='CHECKED_CHAIN_ONLY';
  if(/^HTTP_(401|403|407|429)$/.test(meta.reason))meta.outcome='PROVIDER_REFUSAL';
  else if(transport.test(meta.reason))meta.outcome='NETWORK_OR_UNKNOWN';
 }
 Object.assign(meta,{stage,finishedAt:iso(clock()),elapsedMs:clock()-started,solanaSteps:calls.filter(x=>x.channel==='SOLANA').length,coinGeckoRequests:calls.filter(x=>x.channel==='COINGECKO').length,
  arithmeticVerifiedInMemory:recomputed,offlineCheck:offline?.check??null,onlineGateAppliesToPublicApp:false});
 write('result.json',meta);
 return meta;
}
import {createHash} from 'node:crypto';
const textDigest=x=>createHash('sha256').update(x).digest('hex').toUpperCase();
const approvedCause=v=>/^(?:NO_RESPONSE|NETWORK_OR_TIMEOUT|MIME|CLIENT_LIMIT|TIMEOUT|BODY_LIMIT|CONNECTION|TLS_HANDSHAKE|AUTH_TRANSPORT|HTTP_PROTOCOL|PROXY_TUNNEL|UNCLASSIFIED_TRANSPORT|PROTOCOL_VERSION|CONNECT_UNSUPPORTED|NAME_RESOLUTION|INVALID_RESPONSE|EARLY_END|CANCELLATION_OR_TIMEOUT)$/.test(v)?v:'NO_RESPONSE';
