// Dedicated process, local access only. Default launch never calls this module.
// A fresh command, an unspent non-reusable window, a short-lived local browser
// ticket, and an explicit button press are ALL required before any source read.
import {resolve,join,isAbsolute,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {lstatSync,realpathSync,mkdirSync,openSync,writeFileSync,readFileSync,fsyncSync,closeSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {session} from './judge-session.mjs';
import {reader} from './operator-read.mjs';
import {seatFor} from './seat.mjs';
import {monitor,validateCheckpoint} from './watch.mjs';
import {start} from '../server.mjs';
const requireIt=x=>{if(!x)throw Error('Operator session blocked');};
const brief=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const amount=s=>typeof s==='string'&&/^[1-9][0-9]{0,8}$/.test(s)?Number(s):0;
const shas=s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s);
export function consent(env,mode,now=Date.now()){
 requireIt(['watch','judge'].includes(mode)&&env.RUNWAY_PERMISSION===(mode==='judge'?'APPROVED_ONE_READ':'APPROVED_THREE_CHECKS'));
 requireIt(shas(env.RUNWAY_WINDOW)&&env.RUNWAY_ROUTE==='PUBLIC_DIRECT_TLS'&&env.RUNWAY_BILLING==='EXISTING_INCLUDED_ONLY');
 requireIt(Number.isSafeInteger(now)&&/^[0-9]{13}$/.test(env.RUNWAY_START_BY??'')&&Number(env.RUNWAY_START_BY)>now&&Number(env.RUNWAY_START_BY)-now<=300000);
 const quota=amount(env.RUNWAY_CG_REMAINING),rpm=amount(env.RUNWAY_CG_RPM);
 requireIt(quota>=(mode==='judge'?3:9)&&rpm>=65);
 requireIt(!['NODE_OPTIONS','NODE_EXTRA_CA_CERTS','NODE_TLS_REJECT_UNAUTHORIZED','NODE_USE_ENV_PROXY','HTTPS_PROXY','ALL_PROXY','HTTP_PROXY','NODE_DEBUG','SSLKEYLOGFILE','NODE_V8_COVERAGE'].some(k=>env[k]));
 return {agent:env.RUNWAY_WINDOW,quota,rpm,deadline:Number(env.RUNWAY_START_BY)};
}
const statedDir=s=>{requireIt(typeof s==='string'&&isAbsolute(s)&&!s.startsWith('\\\\')&&s.length<220);return resolve(s);};
function folder(s){
 const d=statedDir(s);
 requireIt(realpathSync.native(d)===d&&!lstatSync(d).isSymbolicLink()&&lstatSync(d).isDirectory());
 return d;
}
function put(d,name,v){
 folder(d);requireIt(/^[a-z0-9-]{1,80}\.json$/.test(name));
 const data=JSON.stringify(v)+'\n';requireIt(Buffer.byteLength(data)<32768&&!/authorization:|x-cg-pro-api-key|tx_from_address|tx_hash|coingecko_pro_api_key|price_from_in_usd/i.test(data));
 const fd=openSync(join(d,name),'wx',0o600);
 try{writeFileSync(fd,data);fsyncSync(fd);}finally{closeSync(fd);}
}
function get(d,name){
 folder(d);const p=join(d,name),st=lstatSync(p);
 requireIt(st.isFile()&&!st.isSymbolicLink()&&st.size<32768&&realpathSync.native(p)===p);
 return JSON.parse(readFileSync(p,'utf8'));
}
export function journal(d,agent){
 folder(d);requireIt(shas(agent));let number=0;
 return {get(){
   const entries=readdirSync(d).filter(x=>x.startsWith('state-')).sort();
   let i=0,last=null,prior=null;
   for(const file of entries){
    i++;requireIt(i<18&&file==='state-'+String(i).padStart(2,'0')+'.json');
    const item=get(d,file);requireIt(Object.keys(item).sort().join()==='digest,previous,value'&&item.previous===prior&&brief([prior,item.value])===item.digest);
    requireIt(item.value.agent===agent);validateCheckpoint(item.value.state);
    prior=item.digest;last=item.value;
   }
   number=i;return last;
  },
  put(x){
   requireIt(x.agent===agent);validateCheckpoint(x.state);
   const previous=number?get(d,'state-'+String(number).padStart(2,'0')+'.json').digest:null;
   const digest=brief([previous,x]);number++;
   put(d,'state-'+String(number).padStart(2,'0')+'.json',{previous,digest,value:x});
  }};
}
export function inspectOnly(parent,agent){
 requireIt(shas(agent));const d=folder(join(folder(parent),'rg-'+agent));
 const saved=journal(d,agent).get();
 if(!saved)return {status:'NO_CHECKPOINT',authority:'UNKNOWN',restart:false};
 const inert=monitor({store:{get:()=>saved,put:()=>requireIt(false)},agent,quota:9,rpm:65,read:()=>requireIt(false)});
 const s=inert.status();requireIt(!s.canStart);
 return {status:s.phase,reviewOpen:s.activeEpisode,episode:s.episode,evidence:s.reference,priorSlot:s.slot,authority:'UNKNOWN',current:'WITHHELD',reason:'RESTART_REVIEW_REQUIRED',restart:false};
}
export async function launch(mode,env=process.env){
 if(mode==='inspect'){console.log(JSON.stringify(inspectOnly(env.RUNWAY_PRIVATE_DIR,env.RUNWAY_WINDOW)));return;}
 const auth=consent(env,mode),agent=auth.agent;
 const base=folder(env.RUNWAY_PRIVATE_DIR);
 const inside=(a,b)=>{const path=relative(a,b);return !path||(!isAbsolute(path)&&path.split(sep)[0]!=='..');};
 const root=fileURLToPath(new URL('../../',import.meta.url));requireIt(!inside(root,base)&&!inside(base,root));
 const {COINGECKO_PRO_API_KEY:k}=env;
 requireIt(typeof k==='string'&&/^[A-Za-z0-9._-]{8,192}$/.test(k));
 const secret=Buffer.from(k,'ascii');delete env.COINGECKO_PRO_API_KEY;
 const expiry=Date.now()+1200000;
 const d=join(base,'rg-'+agent);
 mkdirSync(d,{recursive:false,mode:0o700});
 put(d,'window.json',{v:1,mode,agent,created:Date.now(),payment:false,retry:false});
 let calls=0;
 const once=(claim,n)=>{
   requireIt(n===calls+1&&claim===agent+'-'+n&&Date.now()<expiry&&(n>1||Date.now()<=auth.deadline));
   calls=n;put(d,'claimed-'+n+'.json',{v:1,n,at:Date.now(),status:'ONCE_NO_RETRY'});
 };
 const read=reader({mode,secret,once});
 let link,aborted=new AbortController();
 // The first new read defines a comparison scope. No off-disk market baseline.
 const baseline=null;
 const active=mode==='watch'?monitor({...auth,base:baseline,store:journal(d,agent),read:async({signal,claim})=>{
  const data=await read({signal,claim});
  put(d,'observation-'+calls+'.json',data.packet);return get(d,'observation-'+calls+'.json');
 }}):session({
  run:progress=>read({progress,claim:agent+'-1',signal:AbortSignal.any([aborted.signal,AbortSignal.timeout(87000)])}),
  save:packet=>{put(d,'observation-1.json',packet);return get(d,'observation-1.json');}
 });
 try{
  const seat=seatFor(mode,active);
  link=await start({port:0,[mode]:active,seat});
  console.log('Private session. Open within 28 seconds. Never share or log this URL.');
  console.log(link.base+'/?lang=en&run='+mode+'#operator-'+seat.ticket);
  const finish=()=>{
   clearInterval(check);
   if(mode==='watch'&&['READING','WAITING'].includes(active.status().phase))active.stop();
   aborted.abort();secret.fill(0);link.service.closeAllConnections();link.service.close();
  };
  const check=setInterval(()=>{
    const s=active.status();
    if(['STOPPED','UNKNOWN','EXPIRED','COMPLETE'].includes(s.phase))secret.fill(0);
    if(Date.now()>=expiry||s.phase==='EXPIRED'||s.attempts===0&&s.phase==='STOPPED')finish();
  },1250);
  process.once('SIGINT',finish);process.once('SIGTERM',finish);
 }catch{secret.fill(0);throw Error('Start failed');}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  requireIt(process.argv.length===3&&process.execArgv.length===0);
  await launch(process.argv[2]);
 }catch{console.error('No reusable authorization. Inspect the private window record before considering a separately approved check.');process.exitCode=2;}
}
