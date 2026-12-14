// Required policy constants only. This module does not load fixtures, price data or keys.
export const rules=Object.freeze({version:'mark-proof/1',maxAge:300,span:120,bps:200,minReserve:'10000',minTurnover:'1000'});
export const stamp=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x.replace(/(\d\d)Z$/,(m,n)=>x.includes('.')?m:n+'.000Z');
export const iso=n=>new Date(n).toISOString();
