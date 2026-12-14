// Keep strict JSON decoding. This build does not load a private archive.
import {ensure} from './evidence.mjs';
import {parseWire} from './rail-wire.mjs';
function guard(o){
 if(o&&typeof o==='object')for(const k of Object.keys(o)){
    ensure(!['__proto__','constructor','prototype'].includes(k),'DISALLOWED_FIELD');guard(o[k]);
 }
}
export function decode(text){
 ensure(typeof text==='string'&&Buffer.byteLength(text)<=32768,'RECORD_LIMIT');
 const value=parseWire(text,true);guard(value);return value;
}
