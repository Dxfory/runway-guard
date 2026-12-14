const insist=x=>{if(!x)throw Error('Evidence boundary');};
export function footprint(s){
 const q=s?.quantity,u=q?.accounts,p=s?.verifiedPool;
 insist(s?.commitment==='finalized'&&Number.isSafeInteger(s.slot)&&s.slot>0&&s.decimals===6&&q?.decimals===6&&q.mint===s.mint&&q.unit==='USDC'&&q.authority&&p?.slot===s.slot&&p.address&&p.a&&p.b&&p.b===s.mint&&p.program&&p.config&&p.tier===4);
 insist(Array.isArray(u)&&u.length===s.selected&&u.length>0&&new Set(u.map(v=>v.key)).size===u.length);
 insist(s.programs?.length===2&&s.programs[0].program==='SPL'&&s.programs[1].program==='Token-2022'&&s.programs.every(x=>Number.isSafeInteger(x.positive)&&x.positive>=0&&Number.isSafeInteger(x.count)&&x.count>=x.positive)&&s.programs[0].positive+s.programs[1].positive===s.selected+s.excluded);
 const omitted=Object.entries(s.excludedBy).sort();
 insist(omitted.every(([k,v])=>typeof k==='string'&&Number.isSafeInteger(v)&&v>=0)&&omitted.reduce((n,x)=>n+x[1],0)===s.excluded);
 const total=u.reduce((a,x)=>{insist(typeof x.key==='string'&&x.key.length>=32&&typeof x.baseUnits==='string'&&/^[1-9]\d{0,19}$/.test(x.baseUnits));return a+BigInt(x.baseUnits);},0n);
 const normalized=String(total/1000000n)+(total % 1000000n?'.'+String(total%1000000n).padStart(6,'0').replace(/0+$/,''):'');
 insist(total>0n&&total<=18446744073709551615n&&total.toString()===q.baseUnits&&normalized===q.tokens);
 return [q.authority,q.mint,q.decimals,u.map(v=>v.key).sort(),p.address,p.program,p.a,p.b,p.tier,p.config,s.programs.map(x=>[x.program,x.count,x.positive]),omitted];
}
