export function planInput(b){
 const keys=['archive','digest','intent','language','mode'];
 return !!b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).length===keys.length&&keys.every(k=>typeof b[k]==='string')&&
   /^(?:C[1-4]|H[1-5]|J1)$/.test(b.archive)&&/^[0-9a-f]{64}$/.test(b.digest)&&
   ['PAYMENT','SCOPE','RISK','NEXT','SOURCES'].includes(b.intent)&&['en','zh-CN'].includes(b.language)&&['RULES','REQUEST_MODEL'].includes(b.mode);
}
