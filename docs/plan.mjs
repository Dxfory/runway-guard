// Inputs are *demands*, never evidence of assets, authorisation or settlement.
// Integer USD cents; percentage in basis points; round the buffer up once.
// In-memory scope ends at an observation change, refresh, clear or close.
const assert=(ok,name='source')=>{if(!ok)throw Error(name);};
const inputs=['mode','amount','term','buffer','fee','reserve','route'];
const modes=['BILL','BURN'],routes=['UNSET','USD','SOLANA_USDC','SOLANA_USDT'];
const reset=()=>({mode:'BILL',amount:'',term:'',buffer:'',fee:'',reserve:'',route:'UNSET'});
const clean=x=>typeof x==='string'&&x.length<=15&&/^(0|[1-9]\d{0,11})(\.\d{1,2})?$/.test(x);
function cents(value,field){
 assert(clean(value),field);
 const [units,fraction='']=value.split('.');return BigInt(units)*100n+BigInt(fraction.padEnd(2,'0'));
}
function amountText(v){
 const n=BigInt(v);return (n/100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g,',')+'.'+String(n%100n).padStart(2,'0');
}
const usd=x=>'US$'+amountText(x);
const optional=(x,k)=>x===''?null:cents(x,k);
function bind(r,role){
 assert(r?.temporalUse==='HISTORY_ONLY'&&r.realTime===false&&r.currentDecision==='WITHHELD'&&r.authority==='UNKNOWN'&&r.payment==='UNKNOWN');
 assert(/^[0-9a-f]{64}$/.test(r.digest)&&/^S[123]$/.test(r.archive)&&Number.isFinite(Date.parse(r.asOf)));
 assert(Number.isSafeInteger(role)&&role>=0&&role<(r.kind==='ROLE'?r.scope.records:1));
 return {archive:r.archive,digest:r.digest,roleIndex:role,observedAt:r.asOf,slot:r.scope.slot};
}
export function projectDemand(r,role,input){
 const reference=bind(r,role);
 assert(input&&Object.keys(input).length===inputs.length&&inputs.every(k=>Object.hasOwn(input,k)&&typeof input[k]==='string'),'invalid');
 const {mode,amount,term,buffer,fee,reserve,route}=input;
 assert(modes.includes(mode)&&routes.includes(route),'mode');
 const base=cents(amount,'amount');assert(base>0n,'amount');
 assert(/^(0|[1-9][0-9]{0,2})$/.test(term)&&(mode==='BILL'?Number(term)<=365:Number(term)>=1&&Number(term)<=36),'term');
 const bps=optional(buffer,'buffer');assert(bps===null||bps<=10000n,'buffer');
 const costs=optional(fee,'fee'),protectedFunds=optional(reserve,'reserve');
 const principal=base*(mode==='BILL'?1n:BigInt(term));
 const margin=bps===null?null:(principal*bps+9999n)/10000n;
 const str=x=>x===null?null:String(x);
 const total=principal+(margin??0n)+(costs??0n)+(protectedFunds??0n);
 return {format:'rg-demand/1',reference,kind:'USER_ENTERED_DEMAND',currency:'USD',inputs:{...input},principalCents:str(principal),riskCents:str(margin),feeCents:str(costs),reservedCents:str(protectedFunds),subtotalCents:str(total),excludedInputs:['fee','buffer','reserve'].filter(k=>input[k]===''),
  authorization:'UNKNOWN',currentFundsCents:null,shortfallCents:null,monthsCovered:null,coveragePercent:null,decision:'WITHHELD',rationale:['HISTORY_ONLY','CURRENT_UNRESTRICTED_FUNDS_UNPROVED','PAYER_NOT_VERIFIED','PAYMENT_TERMS_UNVERIFIED','NETWORK_RESERVE_UNCONFIRMED'],
  sent:false,signed:false,transaction:false};
}
