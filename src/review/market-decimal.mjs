// Exact lexical boundary. No parseFloat, exponent, trim, codepoint coercion or rounding.

import {ensure} from './evidence.mjs';
export const lexical=(x)=>{
 if(typeof x!=='string')return 'TYPE';
 if(x.length===0)return 'EMPTY';
 if(x.length>114)return 'LENGTH';
 if(!/^[0-9]+(?:\.[0-9]+)?$/.test(x))return 'SYNTAX';
 const [a,b='']=x.split('.');
 if(a.length>1&&a[0]==='0')return 'LEADING_ZERO';
 if(a.length>17)return 'INTEGER_WIDTH';
 if(b.length>96)return 'FRACTION_WIDTH';
 if(!/[1-9]/.test(x))return 'ZERO';
 return b.length<=26?'VALID_LEGACY':b.length<=64?'VALID_F27_TO_64':'VALID_F65_TO_96';
};
const plus=(d,tag)=>{d[tag]=(d[tag]??0)+1;};
export function dimensions(r,a){
 const p=lexical(a.price_from_in_usd),v=lexical(a.volume_in_usd);
 plus(r.directionalPrice,p);plus(r.directionalVolume,v);
 return {p,v};
}
// Control branch performs the earlier predicate on the same memory-only trade packet.
// It cannot supply a missing price or alter C4's decision.
export function prior(packet,pool,mark,at,c3Direct){
 const old={};
 let stage='UNAVAILABLE';
 try{stage=c3Direct(packet,pool,mark,at,old).conflict?'WOULD_HOLD':'WOULD_MATCH';}
 catch(e){stage=/^(?:BAD_TRADE_INPUT|TRADE_PAGE|TRADE_CLOCK|TRADE_CONFLICT|TRADE_ID|TRADE_POOL|MISSING_TRADE|STALE_TRADE|FUTURE)$/.test(e.code||'')?e.code:'UNAVAILABLE';}
 ensure(stage!=='UNAVAILABLE','BASELINE_COMPARISON');
 return {only:'PREDICATE_ON_CURRENT_INPUT',direct:old.direct,total:old.pageCount,eligible:old.eligible??0,firstReason:old.firstReason,stage};
}
