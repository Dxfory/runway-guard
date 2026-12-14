// Exact C4 policy, also used by our local receipt viewer. No transport, keys or file I/O.
// C4 is an earlier, independent operator capture. Reading it never starts a new run.
import {q,Z,exact,hash,ensure,fail} from './evidence.mjs';
import {GENESIS,PROGRAMS} from './snapshot.mjs';
import {ASSETS,WSOL,validKey,validSlot,parseWire} from './rail-wire.mjs';
import {stamp,iso,rules} from './compare.mjs';

export const OWNER='98SPcyUZ2rqM2dgjCqqSXS4gJrNTLSNUAAVCF38xYj9u';
export const USDC=ASSETS.USDC[0];export {WSOL};
export const UNIT='C4_SOLOMON_BOUNDED_USDC';
// Published program, fixed non-adaptive fee-tier seed, canonical paired account and public ledger identity.
import {base58Decode,base58Encode} from '../base58.ts';
import {findProgramAddressBase58} from '../pda.ts';
export const POOL='Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE',AMM='whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc',CONFIG='2LecshUwdy9xi7meFgHtFJQNSKk4KdTrcpvaB56dP2NQ';
export function derive(){
 const b=Buffer.alloc(2);b.writeUInt16LE(4);
 const p=findProgramAddressBase58([Buffer.from('whirlpool'),base58Decode(CONFIG),base58Decode(WSOL),base58Decode(USDC),b],AMM);
 ensure(p?.address===POOL&&p.bump===255,'POOL_DERIVATION');return p;
}
export function verifyWhirlpool(acc,slot){
 const addr=derive();
 ensure(acc?.owner===AMM&&acc.executable===false&&Array.isArray(acc.data)&&acc.data.length===2&&acc.data[1]==='base64','POOL_OWNER');
 const encoded=acc.data[0];
 ensure(typeof encoded==='string'&&encoded.length===872,'POOL_LENGTH');
 const data=Buffer.from(encoded,'base64');
 ensure(data.length===653&&data.toString('base64')===encoded&&(!Object.hasOwn(acc,'space')||acc.space===653),'POOL_LENGTH');
 const k=i=>base58Encode(data.subarray(i,i+32));
 ensure(data.subarray(0,8).equals(Buffer.from([63,149,209,12,225,128,99,9]))&&k(8)===CONFIG&&data[40]===addr.bump,'POOL_HEADER');
 ensure(data.readUInt16LE(41)===4&&data.readUInt16LE(43)===4,'POOL_TIER');
 ensure(k(101)===WSOL&&k(181)===USDC,'POOL_MINTS');
 ensure(data.subarray(49,65).some(Boolean)&&data.subarray(65,81).some(Boolean),'POOL_INACTIVE');
 const a=k(133),b=k(213);
 ensure(safeId(a)&&safeId(b)&&new Set([a,b,AMM,CONFIG,POOL]).size===5,'POOL_VAULTS');
 return {address:POOL,program:AMM,config:CONFIG,tier:4,bump:255,a:WSOL,b:USDC,slot,role:'OBSERVATION_NOT_EXECUTION'};
}
const actual=d=>d&&typeof d==='object'&&!Array.isArray(d);
const dex=['orca','orca-whirlpool'];
export const policy=Object.freeze({id:'C4/1',priceFractionCap:96,volumeFractionCap:96,pool:POOL,program:AMM,tier:4,...rules,input:USDC,output:WSOL,role:'PUBLISHED_TREASURY_REFERENCE_ONLY',marketCap:3,rpcCap:9,slotSpan:150,perProgram:256,selectedCap:12,maxDuration:83000,spacing:1120});
const plain=s=>typeof s==='string'&&/^(0|[1-9]\d{0,16})(\.\d{1,26})?$/.test(s)&&q(s).gt(Z);
const raw=x=>typeof x==='string'&&/^(0|[1-9]\d{0,19})$/.test(x)&&BigInt(x)<=18446744073709551615n;
const time=n=>Number.isSafeInteger(n)&&n>0&&n<4102444800;
const plus=(d,label)=>{d[label]=(d[label]||0)+1;};
const order=(a,b)=>a===b?0:a<b?-1:1;
const NATIVE='11111111111111111111111111111111';
const rejectable=[USDC,WSOL,OWNER,NATIVE,...PROGRAMS];
const safeId=s=>validKey(s)&&!rejectable.includes(s);
export function marketURL(op,asset){
 const p='https://pro-api.coingecko.com/api/v3/onchain/networks/solana/';
 if(op==='PRICE'&&asset===USDC)return 'https://pro-api.coingecko.com/api/v3/simple/token_price/solana?contract_addresses='+USDC+'&vs_currencies=usd&include_last_updated_at=true';
 if(op==='POOLS'&&asset===USDC)return p+'pools/'+POOL;
 if(op==='TRADES'&&asset===POOL)return p+'pools/'+POOL+'/trades';
 fail('BAD_URL');
}
function relation(obj){
 const f=obj?.data;
 if(f?.type!=='token'||typeof f.id!=='string'||!f.id.startsWith('solana_'))return null;
 const address=f.id.slice(7);return validKey(address)?address:null;
}
// Only fixed-point strings, not scientific notation or binary floats. The official endpoint's examples
// include long prices. Permit up to 96 fractional digits for pool context only, retaining full precision.
const fixedMetric=x=>typeof x==='string'&&/^(?:0|[1-9]\d{0,16})(?:\.\d{1,96})?$/.test(x)&&q(x).gt(Z);
export function choosePools(packet,mark,at,report,input=USDC){
 ensure(input===USDC||input===WSOL,'MINT');
 const row=packet?.data;
 report.pageCount=actual(row)?1:0;report.eligible=0;report.omitted={};report.receivedAt=iso(at);
 ensure(actual(row),'SINGLE_POOL_REQUIRED');
 const a=row.attributes,links=row.relationships;
 ensure(row.type==='pool'&&row.id==='solana_'+POOL&&a?.address===POOL,'WRONG_POOL');
 const b=relation(links?.base_token),t=relation(links?.quote_token);
 ensure(b===USDC&&t===WSOL||t===USDC&&b===WSOL,'PAIR_MISMATCH');
 const venue=links?.dex?.data;
 ensure(venue?.type==='dex'&&dex.includes(venue.id),'VENUE_MISMATCH');
 const forward=b===input,u=forward?a.base_token_price_usd:a.quote_token_price_usd;
 const left=a.base_token_price_quote_token,right=a.quote_token_price_base_token;
 const reserve=a.reserve_in_usd,vol=a.volume_usd?.h24;
 ensure([left,right,u,reserve,vol].every(fixedMetric),'METRIC_TYPE');
 ensure(!q(left).mul(q(right)).sub(q('1')).abs().gt(q('0.03')),'RECIPROCITY');
 ensure(!q(u).sub(q(mark)).abs().gt(q(mark).mul(q('0.05'))),'REFERENCE_DISTANCE');
 ensure(q(reserve).cmp(q(policy.minReserve))>=0&&q(vol).cmp(q(policy.minTurnover))>=0,'THIN_POOL');
 const last=a.last_trade_timestamp;
 ensure(last===undefined||time(last)&&last*1000<=at&&at-last*1000<300000,'POOL_CLOCK');
 const chosen={address:POOL,venue:venue.id,orientation:forward?'BASE_TO_QUOTE':'QUOTE_TO_BASE',input,output:input===USDC?WSOL:USDC,reportedLastTrade:last?iso(last*1000):null};
 Object.assign(report,chosen,{eligible:1,rule:'PRECOMMITTED_PDA'});return chosen;
}
import {dimensions,prior} from './market-decimal.mjs';
// Direct input side only. Retain mutually exclusive rejection counts, never wallet identities, transaction IDs, prices or raw records.
export function direct(packet,pool,mark,at,report={},legacy=false,input=USDC){
 ensure((input===USDC||input===WSOL)&&pool===POOL&&plain(mark),'BAD_TRADE_INPUT');
 const output=input===USDC?WSOL:USDC;
 const rows=packet?.data,first=report.firstReason={};
 report.pageCount=Array.isArray(rows)?rows.length:null;report.direct=0;report.receivedAt=iso(at);
 ensure(Array.isArray(rows)&&rows.length<=300&&rows.length>0,'TRADE_PAGE');
 if(!legacy){report.directionalPrice={};report.directionalVolume={};report.previousPredicate=prior(packet,pool,mark,at,(...a)=>direct(...a,true,input));}
 const seen=new Set(),valid=[];let stop;
 for(const r of rows){
  const a=r?.attributes;
  const omit=code=>plus(first,code);
  if(!a||typeof a.from_token_address!=='string'||typeof a.to_token_address!=='string'){omit('PAIR_FIELDS');continue;}
  if(a.from_token_address===output&&a.to_token_address===input){omit('REVERSE');continue;}
  if(a.from_token_address!==input||a.to_token_address!==output){omit('OTHER_PAIR');continue;}
  report.direct++;const {p,v}=legacy?{}:dimensions(report,a);
  if(r.type!=='trade'||typeof r.id!=='string'||!r.id.startsWith('solana_')||r.id.length<=7||r.id.length>260){omit('BAD_ID_OR_TYPE');stop??='TRADE_ID';continue;}
  if(seen.has(r.id)){omit('DUPLICATE');stop??='TRADE_ID';continue;}seen.add(r.id);
  if((a.pool_address!=null&&a.pool_address!==pool)||(r.relationships?.pool?.data?.id!=null&&r.relationships.pool.data.id!=='solana_'+pool)){
   omit('WRONG_POOL');stop??='TRADE_POOL';continue;
  }
  if(a.is_anomalous!==false){omit(a.is_anomalous===true?'ANOMALY':a.is_anomalous==null?'NO_FLAG':'FLAG_TYPE');continue;}
  if(legacy){
   if(!plain(a.price_from_in_usd)){omit(typeof a.price_from_in_usd==='string'?'INVALID_PRICE':'PRICE_TYPE');continue;}
   if(!plain(a.volume_in_usd)){omit(typeof a.volume_in_usd==='string'?'INVALID_AMOUNT':'AMOUNT_TYPE');continue;}
  }else{
   if(!p.startsWith('VALID_')){omit('PRICE_'+p);continue;}
   if(!v.startsWith('VALID_')){omit('AMOUNT_'+v);continue;}
  }
  if(q(a.volume_in_usd).cmp(q('1'))<0){omit('BELOW_ONE_USD');continue;}
  if(!stamp(a.block_timestamp)){omit('CLOCK_FORMAT');stop??='TRADE_CLOCK';continue;}
  const t=Date.parse(a.block_timestamp);
  if(t>at){omit('FUTURE');stop??='FUTURE';continue;}
  if(at-t>=300000){omit('STALE');continue;}
  omit('ELIGIBLE');
  valid.push({at:a.block_timestamp,t,usd:a.price_from_in_usd,id:hash([r.id,pool])});
 }
 report.eligible=valid.length;
 if(!legacy)ensure(report.direct===report.previousPredicate.direct&&report.eligible>=report.previousPredicate.eligible,'SAME_INPUT_GUARD');
 ensure(!stop,stop);ensure(valid.length,first.STALE?'STALE_TRADE':'MISSING_TRADE');
 const latest=Math.max(...valid.map(x=>x.t)),tied=valid.filter(x=>x.t===latest);
 report.at=iso(latest);report.tieCount=tied.length;
 const ref=q(mark),pct=q('0.02'),dist=v=>q(v.usd).sub(ref).abs();
 tied.sort((a,b)=>q(a.usd).cmp(q(b.usd)));const lo=q(tied[0].usd),hi=q(tied.at(-1).usd);
 ensure(!hi.sub(lo).gt(lo.mul(pct))&&tied.every(x=>dist(x).gt(ref.mul(pct))===dist(tied[0]).gt(ref.mul(pct))),'TRADE_CONFLICT');
 tied.sort((a,b)=>dist(b).cmp(dist(a))||order(a.id,b.id));
 const gap=dist(tied[0]).mul(q('10000')).div(ref);
 report.conflict=gap.gt(q('200'));report.differenceBand=report.conflict?'GT_200_BPS':'LE_200_BPS';
 return {value:tied[0].usd,observedAt:latest,conflict:report.conflict};
}
