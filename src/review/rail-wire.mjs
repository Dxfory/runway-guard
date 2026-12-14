// Only tolerant lexical decoding and identity constants. No upstream transport.
import {ensure,fail} from './evidence.mjs';
import {TOKEN} from './public-case.mjs';
import {is32ByteBase58} from '../base58.ts';
export const ASSETS=Object.freeze({
 mSOL:[TOKEN,9],USDC:['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',6],
 USDT:['Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',6],MNDE:['MNDEFzGvMt87ueuHvVU9VcTqsAP5b3fTGPsHuuPA5ey',9]
});
export const WSOL='So11111111111111111111111111111111111111112';
export const validKey=v=>typeof v==='string'&&v.length<=44&&v.length>=32&&is32ByteBase58(v);
export const validSlot=v=>Number.isSafeInteger(v)&&v>0;
export const MAX_BYTES=1048576;
// Reject duplicate keys (including escaped equivalents) and preserve amount/price decimals
// from the provider's lexical tokens. This never uses JSON floating point for money.
export function parseWire(raw,strictReceipt=false){
 ensure(typeof raw==='string'&&Buffer.byteLength(raw)<=MAX_BYTES,'BODY_LIMIT');
 let i=0,calls=0;
 const space=()=>{while(i<raw.length&&/[\r\n\t ]/.test(raw[i]))i++;};
 const take=c=>{space();ensure(raw[i]===c,'WIRE_JSON');i++;};
 const string=()=>{
   space();const at=i;take('"');
   while(i<raw.length){
     const c=raw[i++];
     if(c==='"')return JSON.parse(raw.slice(at,i));
     if(c==='\\')i++;
   }
   fail('WIRE_JSON');
 };
 const digits=/-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
 function value(depth=0,key=''){
  ensure(++calls<=70000&&depth<28,'WIRE_LIMIT');space();
  if(raw[i]==='{'){
   i++;const out=Object.create(null);space();
   if(raw[i]==='}'){i++;return out;}
   for(;;){
    const k=string();ensure(!Object.hasOwn(out,k),'DUPLICATE_KEY');take(':');
    out[k]=value(depth+1,k);space();if(raw[i]==='}'){i++;return out;}take(',');
   }
  }
  if(raw[i]==='['){
   i++;const out=[];space();
   if(raw[i]===']'){i++;return out;}
   for(;;){out.push(value(depth+1));space();if(raw[i]===']'){i++;return out;}take(',');}
  }
  if(raw[i]==='"')return string();
  for(const [k,v] of [['true',true],['false',false],['null',null]])if(raw.startsWith(k,i)){i+=k.length;return v;}
  digits.lastIndex=i;const v=digits.exec(raw);ensure(v,'WIRE_JSON');i=digits.lastIndex;
  if(strictReceipt){ensure(/^(?:0|[1-9]\d*)$/.test(v[0])&&Number.isSafeInteger(Number(v[0])),'WIRE_INTEGER');return Number(v[0]);}
  return key==='usd'||key==='lamports'?v[0]:Number(v[0]);
 }
 const result=value();space();ensure(i===raw.length,'WIRE_JSON');return result;
}
