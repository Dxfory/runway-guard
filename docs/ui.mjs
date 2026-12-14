import {reads} from './reads.mjs';
import {recordFor,coins,money,gates} from './decision.mjs';
import {memoryBook} from './memory.mjs';
import {projectDemand} from './plan.mjs';

const $=id=>document.getElementById(id);
const put=(id,value)=>$(id).textContent=value;
function element(tag,text,cls){
 const e=document.createElement(tag);
 if(text!=null)e.textContent=text;
 if(cls)e.className=cls;
 return e;
}
function download(name,payload){
 const json=typeof payload!=='string';
 const file=new Blob([json?JSON.stringify(payload,null,2)+'\n':payload],{type:json?'application/json':'text/plain'});
 const a=element('a');a.href=URL.createObjectURL(file);a.download=name;a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
const clock=t=>t.slice(11,19)+' UTC';
const fmt=t=>t.replace('T',' ').slice(0,19)+' UTC';
const title=t=>t.toLowerCase().replaceAll('_',' ');
const explain=e=>put('notice',e);

async function replay(){
 put('mode','Recorded · 4.4.7');
 explain('14 Dec 2026 · Three recorded Solana mainnet reads. Select a time to inspect the evidence. No live prices or wallet connection.');
 const refs=await Promise.all(reads.map(recordFor)),book=memoryBook();
 let r,ref,tab='source';
 const entries=['Network identity','SPL accounts','Token-2022 accounts','Finalized snapshot','Block time 1','Block time 2','Block time 3'];
 const tabs=[...document.querySelectorAll('[data-tab]')];
 const calc=$('calc');
 const memory=()=>{
  const {x,unavailable,broken}=book.state(ref,0);
  $('keep').checked=x.persist;
  $('events').replaceChildren(...x.events.slice(-5).reverse().map(e=>element('div',clock(new Date(e.at).toISOString())+' · '+title(e.code))));
  if(unavailable||broken)$('events').prepend(element('p','Browser history is unavailable or invalid. Check this read again.'));
 };
 function log(event){
  try{book.log(ref,0,event);memory();}catch{put('events','History paused. Check the device clock.');}
 }
 function open(name){
  tab=name;
  tabs.forEach(button=>{
   const k=button.dataset.tab;
   button.setAttribute('aria-pressed',String(k===name));$(k).hidden=k!==name;
  });
  if(name==='source')log('CHECKED_SOURCE');
 }
 for(const button of tabs)button.onclick=()=>open(button.dataset.tab);
 for(const [i,[name,text]] of gates.entries()){
  const item=element('details',null,'gate');item.open=i===0;
  item.append(element('summary',name),element('p',text));
  $('gates').append(item);
 }
 const term=()=>put('term',calc.elements.mode.value==='BILL'?'Days until due · 0–365':'Months · 1–36');
 function choose(i){
  const prev=reads[i-1];r=reads[i];ref=refs[i];
  [...$('pick').children].forEach((b,n)=>b.setAttribute('aria-pressed',String(n===i)));
  put('balance',coins(r.quantity));
  put('scope',r.covered+' in scope · '+r.excluded+' excluded · Finalized slot '+r.slot.toLocaleString('en-US'));
  put('delta',prev?'+'+(r.slot-prev.slot)+' slots · '+(r.quantity===prev.quantity?'No quantity change':'Quantity changed'):'First read · No earlier comparison');
  put('chain','Recorded '+clock(r.checkedAt)+' on 14 Dec 2026.');
  put('why',prev?'The finalized slot advanced. The same scoped account still held '+coins(r.quantity)+' USDC. The payment hold stayed in place.':'This is the first observation. Select the next time to see whether a new block changes the decision.');
  put('facts','Block '+clock(r.blockAt)+' · '+r.steps.length+' RPC reads in '+(r.elapsedMs/1000).toFixed(2)+' s. The fixed Orca pool was verified on chain; no trade or quote was read.');
  $('steps').replaceChildren(...r.steps.map((s,k)=>{
   const row=element('div',null,'row');
   [entries[k],s.ms+' ms','HTTP '+s.status].forEach(t=>row.append(element('span',t)));return row;
  }));
  calc.reset();term();put('total','');put('saved','');
  $('draft').value='Treasury operations: hold payment. At '+fmt(r.checkedAt)+', slot '+r.slot+', we observed '+coins(r.quantity)+' USDC in scope. Recheck the price, pool and qualifying trade in one window. Confirm restrictions, payer authority and settlement terms separately.';
  log('OPENED');memory();open(tab);
 }
 for(const [i,item] of reads.entries()){
  const b=element('button');b.type='button';
  b.append(element('span','0'+(i+1)+' / UTC'),document.createTextNode(item.checkedAt.slice(11,19)));
  b.onclick=()=>{if(ref!==refs[i])choose(i);};$('pick').append(b);
 }
 calc.oninput=()=>{put('total','');term();};
 calc.elements.mode.onchange=()=>{calc.elements.term.value='';term();};
 calc.onsubmit=e=>{
  e.preventDefault();
  try{
   const result=projectDemand(ref,0,{...Object.fromEntries(new FormData(calc)),route:'UNSET'});
   const missing=result.excludedInputs.length?' Excluded: '+result.excludedInputs.join(', ')+'.':'';
   put('total','Entered need: '+money(result.subtotalCents)+'.'+missing+' Funding coverage unknown. Hold remains.');
  }catch(err){put('total','Check '+err.message+'. Enter plain positive amounts, at most two decimal places.');}
 };
 $('keep').onchange=()=>{book.configure(ref,0,$('keep').checked);memory();};
 $('forget').onclick=()=>{book.clear(ref,0);memory();put('saved','Local step history cleared for this read.');};
 $('download').onclick=()=>{
  const draft=$('draft').value.trim();
  if(!draft){put('saved','Write a reviewer request first.');return;}
  download('review-'+r.slot+'.txt','RUNWAY GUARD / DRAFT REQUEST / HOLD\nHistorical Solana only · '+fmt(r.checkedAt)+' · slot '+r.slot+'\nNo market valuation or payment authority.\n\nReviewer text:\n'+draft+'\n');
  put('saved','Note download requested. No request was sent.');log('DRAFT_CREATED');
 };
 $('json').onclick=()=>{
  download('selected-chain-'+r.slot+'.json',{format:'public-excerpt/1',...ref,source:'Recorded Solana mainnet · selected fields only',observation:r});
  put('saved','Recorded excerpt only. This is not a signed or current receipt.');log('REVIEW_EXPORTED');
 };
 choose(2);$('replay').hidden=false;
}

const headers={fresh:'X-RG-Fresh',judge:'X-Runway-Observation',watch:'X-RG-Watch'};
async function request(path,header,body,extra={}){
 const post=body!==undefined;
 const response=await fetch('/api/'+path,{credentials:'same-origin',cache:'no-store',redirect:'error',method:post?'POST':'GET',
  headers:{[header]:'1',...(post?{'Content-Type':path==='seat'?'text/plain':'application/json'}:{}),...extra},body});
 if(!response.ok)throw new Error('Local session is unavailable');
 return response.json();
}
async function paired(token,mode){
 if(location.hostname!=='127.0.0.1'||!Object.hasOwn(headers,mode)||!token)throw Error('Pairing unavailable');
 put('mode','Private · 4.4.7');
 const fresh=mode==='fresh',watch=mode==='watch',api=(key,call=false)=>request(mode+'/'+key,headers[mode],call?'{}':undefined);
 await request('seat','X-Runway-Seat',token);
 token='';
 explain(fresh?'Fixed public treasury reference · Solana only. No market API or signing.':'Private operator · Solana + CoinGecko Pro. Starts only on your click. No signing.');
 put('job',fresh?'Solana mainnet · Finalized':watch?'Authorized watch · 3 checks maximum':'Authorized market check · One attempt');
 let timer,packet,lastRef,serial=0,pending=false;
 function off(){
  clearTimeout(timer);
  ['start','watch','stop','review'].forEach(k=>$(k).hidden=true);
  put('progress','Stopped · session unavailable');put('explain','Do not retry an unknown outcome. Check the operator record privately. No payment approval.');
  $('outcome').replaceChildren();
 }
 async function inspect(useModel){
  const pin=packet?.digest;if(!pin||pending)return;pending=true;
  const live=()=>pin===packet?.digest;
  $('model').disabled=$('rule').disabled=true;
  try{
   const {ticket,state}=await request('fresh/review-ticket','X-Runway-Review');
   if(!live()||useModel&&state!=='READY')throw Error('Stopped');
   const intent=$('intent').value;
   const x=await request('fresh/review-plan','X-Runway-Review',JSON.stringify({archive:'CURRENT',digest:pin,intent,language:'en',mode:useModel?'REQUEST_MODEL':'RULES'}),{'X-Review-Ticket':ticket});
   if(!live()||x.reference!==pin||x.currentDecision!=='WITHHELD'||x.payment!=='UNKNOWN'||x.transaction)throw Error('Changed');
   put('insight',x.mode==='MODEL_SELECTED'?'Model selected a check. ':'Rules · '+title(x.status)+'. ');
   $('insight').append(document.createTextNode(title(x.tool)+' · '+title(x.claim)+'. '+Object.entries(x.facts).map(([k,v])=>k+': '+(v??'unknown')).join(' · ')+'. Hold remains.'));
   $('model').hidden=x.planning?.state!=='READY';
  }catch{if(live())put('insight','The receipt or review state changed. No conclusion issued.');}
  finally{pending=false;$('rule').disabled=$('model').disabled=false;}
 }
 $('rule').onclick=()=>inspect(false);$('model').onclick=()=>inspect(true);
 $('packet').onclick=()=>{if(packet)download('Read-'+packet.record.slot+'.json',packet);};
 function draw(s){
  if(s.phase==='ARCHIVE')return off();
  $('operator').hidden=false;
  put('progress',title(s.phase).replace(/^./,c=>c.toUpperCase())+(s.step||s.operation?' · '+title(s.step||s.operation):''));
  put('explain',fresh?'Up to seven RPC reads per check. Watch waits at least 61 seconds after each successful advance. Stop ends the series.':watch?'At most three read-only checks, five minutes apart. No retries after uncertain results.':'Up to seven RPC reads, then a mint reference, fixed pool and recent trades. A match never authorizes payment.');
  const busy=s.phase==='READING'||s.phase==='WAITING'||s.phase==='CANCELLING'||s.series;
  $('start').hidden=!s.canStart;$('start').disabled=false;
  $('watch').hidden=!(fresh&&s.canStart&&!s.attempts);$('watch').disabled=false;
  $('stop').hidden=!(s.canStop||watch&&busy);$('stop').disabled=false;
  put('start',watch?'Start market watch':fresh?'Read once':'Check once');
  $('review').hidden=true;
  const lines=[];
  if(fresh){
   lines.push(s.attempts+' / '+s.budget+' checks used'+(s.series&&s.nextAt?' · Next eligible '+clock(s.nextAt):'')+'.');
   for(const {record:r} of s.history){
    const amount=r.quantity!==null?coins(r.quantity)+' USDC in scope':'Quantity withheld';
    lines.push(fmt(r.checkedAt)+' · '+(r.slot?'slot '+r.slot+' · ':'')+amount+' · '+title(r.changed)+' · '+title(r.reason)+'.');
   }
   if(!busy&&s.history.length&&['COMPLETE','STOPPED'].includes(s.phase)){
    packet=s.history.at(-1);
    $('review').hidden=false;
    $('packet').hidden=s.history.length>1||packet.record.changed!=='CHAIN_ADVANCED';
    if(lastRef!==packet.digest){
     lastRef=packet.digest;put('insight','');$('model').hidden=true;
     put('modelstate','Checks use the recorded receipt only. New evidence requires a new read.');
     request('fresh/review-ticket','X-Runway-Review').then(x=>{
      if(lastRef===packet?.digest&&x.state==='READY'){$('model').hidden=false;put('modelstate','Model selection sends only review categories and temporary choices to the configured provider. It cannot approve payment.');}
     }).catch(()=>{});
    }
   }else{packet=null;lastRef=null;put('insight','');}
  }else if(watch){
   lines.push(s.attempts+' / '+s.limit+' checks · '+(s.event||'No event')+' · '+(s.signal||'No signal')+(s.slot?' · slot '+s.slot:'')+(s.due?' · next '+clock(s.due):'')+'.');
  }else if(s.packet){
   const r=s.packet.record,m=r.receipt?.record;
   lines.push('At '+fmt(r.finishedAt)+' · '+r.solanaReads+' Solana reads · '+r.marketReads+' CoinGecko requests · '+r.decision+' · '+title(r.reason)+'.');
   if(m){
    lines.push('At observation only · slot '+m.scope.slot+' · '+m.market.trade.eligible+' eligible / '+m.market.trade.direct+' direct trades · '+(m.market.trade.conflict?'above':'within')+' 2% tolerance. Reference expires '+fmt(m.expiresAt)+'. No current payment verdict.');
   }
  }else if(s.phase==='READING')lines.push(s.reads+' source requests issued.');
  if(s.reason)lines.push('Status: '+title(s.reason)+'.');
  if(['UNKNOWN','EXPIRED','STOPPED','CLOCK_ERROR'].includes(s.phase))lines.push('Check evidence and scope before any new authorization. No automatic retry.');
  $('outcome').replaceChildren(...lines.map(line=>element('p',line)));
  if(fresh&&s.history.length>1){
   const buttons=element('div',null,'actions');
   for(const [n,p] of s.history.entries()){
    if(p.record.changed!=='CHAIN_ADVANCED')break;
    const save=element('button','Save read '+(n+1),'secondary');
    save.type='button';save.onclick=()=>download('Read-'+p.record.slot+'.json',p);buttons.append(save);
   }
   $('outcome').append(buttons);
  }
  if(busy||s.phase==='READY'&&!fresh)timer=setTimeout(()=>tick(),1050);
  else if(fresh&&!s.canStart&&s.nextAt&&Date.parse(s.nextAt)>Date.parse(s.observedAt)&&Date.parse(s.nextAt)<Date.parse(s.sessionEnds)-87000)timer=setTimeout(()=>tick(),Date.parse(s.nextAt)-Date.parse(s.observedAt)+100);
 }
 async function tick(action){
  clearTimeout(timer);const n=++serial;
  if(action){for(const id of ['start','watch','stop'])$(id).disabled=true;$('review').hidden=true;}
  try{const s=await api(action||'status',!!action);if(n===serial)draw(s);}
  catch{if(n===serial)off();}
 }
 $('start').onclick=()=>tick(fresh?'check':watch?'start':'observe');
 $('watch').onclick=()=>tick('watch');
 $('stop').onclick=()=>tick('stop');
 await tick();
}
async function main(){
 if(location.hash.startsWith('#operator-')||location.search){
  const token=/^#operator-([0-9a-f]{64})$/.exec(location.hash)?.[1];
  const mode=new URLSearchParams(location.search).get('run')||'fresh';
  if(!token&&!/[?&](?:case|run)=/.test(location.search))return replay();
  history.replaceState(null,'',location.pathname);
  await paired(token,mode);
 }else await replay();
}
main().catch(()=>{explain('Evidence or pairing unavailable. Check the README and local session status. This page cannot approve payment.');});
