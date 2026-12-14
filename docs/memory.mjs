// Fixed-code bookmarks only. Lifetime applies per event; no clock renewal on reads.
// A project key is a directory index, never entered text. The source is re-opened
// and verified anew. A local event is not a signature or evidence of solvency.
export const TTL=7*86400000,LIMIT=24;
const actions=new Set(['RISK_ACKNOWLEDGED','REVIEW_EXPORTED','OPENED','EXPORT_REQUESTED','NOTE_EXPORTED','CHECKED_SOURCE','NEEDS_AUTHORITY','RECHECK_BALANCE','REVIEW_REQUESTED','DRAFT_CREATED']);
const prefix='rg:public-review:v1:';
const insist=x=>{if(!x)throw Error('Invalid project event.');};
export function projectFor(report,ref=0){
 insist(/^S[123]$/.test(report?.archive)&&/^[0-9a-f]{64}$/.test(report.digest));
 insist(Number.isSafeInteger(ref)&&ref>=0&&ref<(report.scope?.records??1));
 return report.archive+':'+ref;
}
export function memoryBook({access=()=>globalThis.localStorage,clock=Date.now}={}){
 const temporary=new Map(),faulted=new Set();let bad=false;
 function state(r,ref=0){
  const project=projectFor(r,ref),key=prefix+project,now=clock();
  const base={v:1,project,digest:r.digest,events:[],persist:false};
  const parse=(text,flag)=>{
   const x=JSON.parse(text);
   insist(x&&Object.keys(x).sort().join()==='digest,events,persist,project,v'&&x.v===1&&x.project===project&&x.digest===r.digest&&x.persist===flag&&Array.isArray(x.events)&&x.events.length<=LIMIT);
   let at=Date.parse(r.asOf);
   for(const [index,y] of x.events.entries()){
    insist(y&&Object.keys(y).sort().join()==='at,code'&&actions.has(y.code)&&Number.isSafeInteger(y.at)&&y.at>=at&&y.at<=now);
    if(index)insist(y.at!==x.events[index-1].at||y.code!==x.events[index-1].code);
    at=y.at;
   }
   return x;
  };
  let x=base,raw=null,broken=false;
  try{raw=access().getItem(key);}catch{bad=true;}
  try{
   if(raw!==null){insist(raw.length<5000);x=parse(raw,true);}
   else if(temporary.has(key))x=parse(temporary.get(key),false);
  }catch{
   broken=true;faulted.add(key);temporary.delete(key);try{access().removeItem(key);}catch{bad=true;}
  }
  const prior=x.events.length;x.events=x.events.filter(y=>now-y.at<TTL);
  if(x.events.length!==prior){
   if(x.persist)try{access().setItem(key,JSON.stringify(x));}catch{bad=true;x.persist=false;}
   if(!x.persist)temporary.set(key,JSON.stringify(x));
  }
  return {x,key,broken:broken||faulted.has(key),unavailable:bad};
 }
 function save(x,key){
  if(x.persist){
   try{access().setItem(key,JSON.stringify(x));temporary.delete(key);return true;}
   catch{bad=true;x.persist=false;}
  }
  temporary.set(key,JSON.stringify(x));
  return false;
 }
 function log(r,ref,code){
  insist(actions.has(code));
  const {x,key}=state(r,ref),at=clock(),last=x.events.at(-1);
  insist(Number.isSafeInteger(at)&&Number.isFinite(Date.parse(r.asOf))&&at>=Date.parse(r.asOf));
  if(last&&last.code===code&&(code==='OPENED'||at-last.at<2000))return false;
  x.events=[...x.events,{code,at}].slice(-LIMIT);
  save(x,key);return true;
 }
 function configure(r,ref,enabled){
  const {x,key}=state(r,ref);
  insist(typeof enabled==='boolean');
  if(!enabled)try{access().removeItem(key);}catch{bad=true;return false;}
  x.persist=enabled;
  return save(x,key)===enabled;
 }
 function remove(r,ref,at,code){
  const {x,key}=state(r,ref);
  const i=x.events.findIndex(e=>e.at===at&&e.code===code);
  insist(i>=0);x.events.splice(i,1);const wanted=x.persist;return save(x,key)===wanted;
 }
 function clear(r,ref){
  const {key}=state(r,ref);temporary.delete(key);faulted.delete(key);
  try{access().removeItem(key);return true;}catch{bad=true;return false;}
 }
 return Object.freeze({state,log,configure,remove,clear});
}
