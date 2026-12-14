// Both public replay and paired Solana mode stay on HOLD. No USD conversion.
export function checkRead(r){
 if(!r || typeof r.quantity!=='string' || !/^\d{1,16}(\.\d{1,6})?$/.test(r.quantity) ||
     !Number.isSafeInteger(r.slot)||r.slot<1||!Number.isSafeInteger(r.covered)||r.covered<1||
     !Number.isSafeInteger(r.excluded)||r.excluded<0||!r.verifiedPool||
     !(Date.parse(r.blockAt)<=Date.parse(r.checkedAt)) || !Array.isArray(r.steps)||r.steps.length!==7||
     r.steps.map(x=>x.op).join(',')!=='GENESIS,CLASSIC,EXTENDED,SNAPSHOT,BLOCK,BLOCK,BLOCK'||
     r.steps.some(x=>x.status!==200||!Number.isSafeInteger(x.ms)||x.ms<0)||
     r.decision!=='WITHHELD'||r.execution!==false||r.payment!=='UNKNOWN')throw new Error('Evidence unavailable');
 return r;
}
export async function recordFor(r,i){
 checkRead(r);
 const bytes=new TextEncoder().encode(JSON.stringify(r));
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
 return {archive:'S'+(i+1),digest,asOf:r.checkedAt,scope:{slot:r.slot},currentDecision:'WITHHELD',realTime:false,authority:'UNKNOWN',payment:'UNKNOWN',temporalUse:'HISTORY_ONLY'};
}
export function money(c){
 const n=BigInt(c);
 return '$'+(n/100n).toLocaleString('en-US')+'.'+String(n%100n).padStart(2,'0');
}
export function coins(quantity){
 if(!/^\d{1,16}(\.\d{1,6})?$/.test(quantity))throw new Error('No quantity');
 const [a,b]=quantity.split('.');
 return BigInt(a).toLocaleString('en-US')+(b?'.'+b:'');
}
export const gates=[
 ['01   Confirm mint and pool','Ask CoinGecko for the mint-specific USD reference and its update time. Match the USDC / WSOL Orca pool to the program-derived address verified on Solana. A token symbol alone is insufficient.'],
 ['02   Check liquidity and direction','Require at least $10,000 in pool reserves and $1,000 of 24-hour turnover. Only clean USDC → WSOL trades of at least $1 count. The latest qualifying trade is evidence of a print, not a quote for the full position.'],
 ['03   Align the clocks','Each source must be under 300 seconds old. The blocks, quote and qualifying trade must fit within 120 seconds of one another. Missing or stale evidence withholds the mark.'],
 ['04   Compare, then hand off','A gap above 2% between that trade and the mint reference triggers review. Agreement supports only a short-lived reference mark. Treasury must separately verify restrictions, spending authority and settlement terms.']
];
