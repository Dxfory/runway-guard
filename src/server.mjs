// 4.4.7: real observations only. No legacy examples or browser credentials. A separate, explicitly enabled planner may receive de-identified categories.
import {watchRoute} from './review/watch.mjs';
import {freshRoute} from './review/public-route.mjs';
import {seatRoute} from './review/seat.mjs';
import {judgeRoute} from './review/judge-session.mjs';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

// The browser never sees a key. A one-use local capability is bound to the
// active app's host. It is not a substitute for hosted authentication.
import {randomBytes} from 'node:crypto';
import {decode} from './review/archive.mjs';
import {configurePlanner} from './review/provider.mjs';
import {inspectSession} from './review/session-review.mjs';
import {planInput} from './review/review-tools.mjs';
function gate(){
 const tokens=new Map();
 function expire(){
  const now=Date.now();
  for(const [k,v] of tokens)if(v.until<=now)tokens.delete(k);
 }
 return {
  issue(host){
   expire();
   if(tokens.size>=80)return null;
   const value=randomBytes(24).toString('hex');
   tokens.set(value,{host,until:Date.now()+45000});
   return value;
  },
  use(host,value){
   expire();const c=tokens.get(value);
   if(!c||c.host!==host)return false;
   tokens.delete(value);return true;
  }
 };
}
async function plannerRoute(req,res,reply,planner,access,fresh){
 const paired=req.url.startsWith('/api/fresh/');
 const owner=()=>!!fresh&&req.headers.host==='127.0.0.1:'+req.socket.localPort&&!req.headers.forwarded&&!req.headers['x-forwarded-proto']&&fresh.authorized(req.headers.cookie)&&!['CLOCK_ERROR','EXPIRED'].includes(fresh.status().phase);
 if(paired&&!owner())return reply(403,{error:'OWNER_ONLY'});
 const h=req.headers,name=h.host+(paired?'/owner':'/archive');
 if(h['sec-fetch-site']!=='same-origin'||h['x-runway-review']!=='1'||h['transfer-encoding']||h['content-encoding']||h['expect'])return reply(403,{error:'LOCAL_REVIEW_ONLY'});
 if(req.url.endsWith('/review-ticket')){
  if(req.method!=='GET'||Number(h['content-length']??0)!==0)return reply(405,{error:'ONLY_TICKET'});
  const ticket=access.issue(name);
  return ticket?reply(200,{ticket,state:planner.state()}):reply(429,{error:'LOCAL_CAP'});
 }
 if(req.method!=='POST'||h.origin!=='http://'+h.host||h['content-type']!=='application/json'||!/^[1-9][0-9]{0,2}$/.test(h['content-length']??'')||Number(h['content-length'])>384)return reply(400,{error:'REVIEW_SHAPE'});
 if(!access.use(name,h['x-review-ticket']))return reply(403,{error:'NEW_TICKET_REQUIRED'});
 let body;
 try{
  const timer=setTimeout(()=>req.destroy(),2200);
  const arr=[];let n=0;
  try{for await(const b of req){n+=b.length;if(n>384)throw Error();arr.push(b);}}finally{clearTimeout(timer);}
  if(!req.complete||n!==Number(h['content-length']))throw Error();
  body=decode(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(arr)));
  if(!planInput(body)&&!(paired&&body?.archive==='CURRENT'&&planInput({...body,archive:'J1'})))throw Error();
 }catch{return reply(400,{error:'REVIEW_SHAPE'});}
 if(paired&&!owner()||!paired&&body.mode==='REQUEST_MODEL'&&fresh)return reply(403,{error:'OWNER_ONLY'});
 const client=new AbortController();
 res.once('close',()=>{if(!res.writableFinished)client.abort();});
 if(!paired||body.archive!=='CURRENT')return reply(400,{error:'CURRENT_ONLY'});
 const item=await inspectSession(body,planner,fresh,{signal:client.signal});
 if(paired&&!owner())return reply(403,{error:'OWNER_ONLY'});
 if(!client.signal.aborted)return reply(200,{...item,planning:planner.info(),reviewedAt:new Date().toISOString()});
}

const assets=new Map([['/',['index.html','text/html']],['/mark.svg',['mark.svg','image/svg+xml']],['/style.css',['style.css','text/css']],...['ui.mjs','reads.mjs','decision.mjs','memory.mjs','plan.mjs'].map(leaf=>['/'+leaf,[leaf,'text/javascript']])]);
export async function start({port=4331,planner=configurePlanner(),judge=null,watch=null,fresh=null,seat=null,...flags}={}){
 if(planner.info().channel==='DIRECT_HTTPS'&&!fresh)throw Error('An owner-paired launch is required for provider access.');
 if([judge,watch,fresh].filter(Boolean).length>1||seat&&!judge&&!watch&&!fresh||fresh&&!seat||Object.keys(flags).length||!Number.isInteger(port)||port<0||port>65535)throw Error('Unsupported: this release is loopback only.');
 const access=gate();
 const service=createServer({headersTimeout:4500,requestTimeout:5500,maxHeaderSize:8192,keepAliveTimeout:3000},async(req,res)=>{
   const reply=(code,body,mime='application/json')=>{
     res.writeHead(code,{'Content-Type':mime+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Cross-Origin-Resource-Policy':'same-origin',
       'Permissions-Policy':'camera=(), microphone=(), geolocation=(), clipboard-read=(), payment=()',
       'Content-Security-Policy':"default-src 'none'; img-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'"});
     res.end(mime==='application/json'?JSON.stringify(body):body);
   };
   try{
     const name=req.headers.host,actual=service.address().port;
     if(!['127.0.0.1:'+actual,'localhost:'+actual].includes(name)||req.headers.origin&&req.headers.origin!=='http://'+name||
        ['cross-site','same-site'].includes(req.headers['sec-fetch-site'])||req.headers['x-forwarded-host']||req.headers['x-forwarded-for'])return reply(403,{error:'LOCAL_ONLY'});
     if(['/api/fresh/status','/api/fresh/check','/api/fresh/watch','/api/fresh/stop'].includes(req.url))return await freshRoute(req,reply,fresh);
     if(req.url==='/api/seat')return await seatRoute(req,res,reply,seat);
     if(['/api/watch/status','/api/watch/start','/api/watch/stop'].includes(req.url))return await watchRoute(req,reply,watch);
     if(req.url==='/api/judge/status'||req.url==='/api/judge/observe')return await judgeRoute(req,reply,judge);
     if(['/api/fresh/review-ticket','/api/fresh/review-plan'].includes(req.url))return await plannerRoute(req,res,reply,planner,access,fresh);
     if(req.method!=='GET'||req.headers['transfer-encoding']||Number(req.headers['content-length']??0)!==0)return reply(405,{error:'READ_ONLY'});
     if(req.url.length>240||!req.url.startsWith('/')||req.url.startsWith('//')||/[\\%]/.test(req.url)||req.url.includes('..'))return reply(400,{error:'INVALID_URL'});
     const {pathname:path,search,searchParams}=new URL(req.url,'http://'+name);
     if(path!=='/'&&search)return reply(400,{error:'NO_INPUT'});
     if(path==='/'&&[...searchParams.entries()].some(([k,v])=>searchParams.getAll(k).length!==1||!(k==='lang'&&['zh-CN','zh','en'].includes(v)||k==='case'&&/^(?:C[1-4]|H[1-5]|J1)$/.test(v)||k==='run'&&['judge','watch'].includes(v))))return reply(400,{error:'ONLY_LANGUAGE_OR_CASE_ID'});
     if(assets.has(path)){
       const [leaf,type]=assets.get(path);
       return reply(200,await readFile(new URL('../docs/'+leaf,import.meta.url)),type);
     }
     return reply(404,{error:'NOT_AVAILABLE'});
   }catch{return reply(422,{error:'EVIDENCE_UNAVAILABLE',currentDecision:'WITHHELD'});}
 });
 service.maxConnections=40;
 await new Promise((ok,no)=>{service.once('error',no);service.listen(port,'127.0.0.1',ok);});
 return {service,base:'http://127.0.0.1:'+service.address().port};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const s=await start({port:0});
 console.log('Local replay only. Open '+s.base+'   Ctrl+C to stop.');
}
