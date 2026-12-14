// A provider can select one ephemeral evidence tool. It cannot add claims,
// call other tools, read prices or use a secret in the URL. No service SDK,
// proxy, redirect, provider retry or browser credential is accepted.
import {request as httpsRequest} from 'node:https';
import {decode} from './archive.mjs';
import {parseWire} from './rail-wire.mjs';
const maxBytes=24576,fields=['nonce','tool','evidenceId','claim'];
const providers=Object.freeze({
 openai:{endpoint:'https://api.openai.com/v1/responses',key:'RUNWAY_OPENAI_API_KEY',model:/^(?:gpt-|o[1-9])[a-zA-Z0-9.-]{1,72}$/},
 xai:{endpoint:'https://api.x.ai/v1/responses',key:'RUNWAY_XAI_API_KEY',model:/^grok-[A-Za-z0-9._-]{1,64}$/}
});
const rejected=code=>{const e=new Error('The review planner is unavailable.');e.code=code;throw e;};
const valid=(v,c='INVALID_OUTPUT')=>{if(!v)rejected(c);};
const transient=new Set(['UNREACHABLE','TIMEOUT','REFUSED','INVALID_OUTPUT','RATE_LIMITED','AUTHORIZATION','REJECTED','CANCELLED','INCOMPLETE','BILLING']);
export function direct(url,{key,body,signal}){
 return new Promise((ok,no)=>{
  const fail=()=>no(new Error('No response.'));
  if(!Object.values(providers).some(p=>url===p.endpoint))return fail();
  const q=httpsRequest(url,{method:'POST',agent:false,rejectUnauthorized:true,signal,headers:{
   'Content-Type':'application/json','Accept':'application/json','Accept-Encoding':'identity',
   'Authorization':'Bearer '+key,'Content-Length':Buffer.byteLength(body)
  }},r=>{
   const status=r.statusCode,contentType=String(r.headers['content-type']??'').split(';')[0].trim().toLowerCase();
   if(status!==200||contentType!=='application/json'||Number(r.headers['content-length']??0)>maxBytes){
    ok({status,contentType,raw:''});r.destroy();return;
   }
   const chunks=[];let n=0;
   r.on('error',fail);r.on('aborted',fail);
   r.on('data',chunk=>{n+=chunk.length;if(n>maxBytes){ok({status,contentType,raw:''});r.destroy();return;}chunks.push(chunk);});
   r.on('end',()=>{if(!r.complete)return fail();try{ok({status,contentType,raw:new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))});}catch{fail();}});
  });
  q.on('error',fail);q.end(body);
 });
}
function wire(model,plan){
 const properties=Object.fromEntries(fields.map(k=>[k,{type:'string',enum:k==='nonce'?[plan.nonce]:[...new Set(plan.choices.map(q=>q[k]))]}]));
 return JSON.stringify({model,store:false,stream:false,tools:[],max_output_tokens:1024,
  input:[{role:'system',content:'Read one categorical review intent. Pick exactly one evidence tool that best explains the risk within that intent. Use only a whole offered tuple plus the supplied nonce. There is no authorization to value or pay. Do not explain in free text.'},
         {role:'user',content:JSON.stringify(plan)}],
  text:{format:{type:'json_schema',name:'readonly_review_choice',strict:true,schema:{type:'object',properties,required:fields,additionalProperties:false}}}});
}
function checked(reply,plan){
 const {status,contentType,raw}=reply;
 if(status===401||status===403)rejected('AUTHORIZATION');
 if(status===402)rejected('BILLING');
 if(status===429)rejected('RATE_LIMITED');
 if(status!==200)rejected('REJECTED');
 valid(contentType==='application/json'&&typeof raw==='string'&&Buffer.byteLength(raw)<=maxBytes);
 let resp;try{resp=parseWire(raw,false);}catch{rejected('INVALID_OUTPUT');}
 if(resp?.status==='incomplete')rejected('INCOMPLETE');
 valid(resp?.status==='completed'&&!resp.error&&Array.isArray(resp.output)&&resp.output.length<=6);
 valid(resp.output.every(o=>o?.type==='message'||o?.type==='reasoning'));
 const m=resp.output.filter(o=>o.type==='message');
 valid(m.length===1&&m[0].role==='assistant'&&(!m[0].status||m[0].status==='completed')&&Array.isArray(m[0].content)&&m[0].content.length===1);
 const item=m[0].content[0];
 if(item?.type==='refusal')rejected('REFUSED');
 valid(item?.type==='output_text'&&typeof item.text==='string'&&item.text.length<=640);
 let v;try{v=decode(item.text);}catch{rejected('INVALID_OUTPUT');}
 valid(v&&!Array.isArray(v)&&typeof v==='object'&&Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k)&&typeof v[k]==='string'));
 valid(v.nonce===plan.nonce);
 const choice=plan.choices.find(c=>c.tool===v.tool&&c.evidenceId===v.evidenceId&&c.claim===v.claim);
 valid(!!choice);return choice;
}
// Default is completely inert. Only a local operator's explicit flag plus a
// short-lived environment and manual button press can reach direct().
export function configurePlanner({enable=false,env=process.env,transport=direct,timeoutMs=12000}={}){
 const inactive=status=>Object.freeze({state:()=>status,info:()=>({state:status,channel:'NONE',provider:null,remaining:0,cap:0}),select:async()=>({status})});
 if(enable!==true)return inactive('OFF');
 if(env.RUNWAY_LLM_AUTHORIZED!=='YES')return inactive('NOT_AUTHORIZED');
 const provider=env.RUNWAY_LLM_PROVIDER,model=env.RUNWAY_LLM_MODEL,cap=env.RUNWAY_LLM_CALL_LIMIT;
 if(!Object.hasOwn(providers,provider)||!providers[provider].model.test(model??'')||!/^[1-6]$/.test(cap??''))return inactive('BAD_CONFIG');
 const p=providers[provider],key=env[p.key];
 if(typeof key!=='string'||!/^[!-~]{12,320}$/.test(key))return inactive('NO_KEY');
 let left=Number(cap),inFlight=false,fault=null;
 const state=()=>fault??(inFlight?'BUSY':left>0?'READY':'BUDGET');
 const info=()=>({state:state(),channel:transport===direct?'DIRECT_HTTPS':'LOCAL_CONTRACT',provider:transport===direct?provider:null,remaining:left,cap:Number(cap)});
 return Object.freeze({state,info,async select(plan,client){
  if(state()!=='READY')return {status:state()};
  if(client?.aborted)return {status:'CANCELLED'};
  const ctl=new AbortController();
  let handle,close;
  const timeout=new Promise((_,no)=>{
   const stop=kind=>{const e=new Error('Planner stopped.');e.code=kind;no(e);ctl.abort();};
   close=()=>stop('CANCELLED');
   handle=setTimeout(()=>stop('TIMEOUT'),Math.min(14000,Math.max(10,timeoutMs)));
   client?.addEventListener('abort',close,{once:true});
  });
  inFlight=true;left--;
  try{
   const answer=await Promise.race([transport(p.endpoint,{body:wire(model,plan),key,signal:ctl.signal}),timeout]);
   if(ctl.signal.aborted||client?.aborted)rejected('CANCELLED');
   const choice=checked(answer,plan);
   return {status:'SELECTED',choice};
  }catch(e){
   // Ambiguous failure, refusal or invalid output ends this enabled launch.
   fault=transient.has(e?.code)?e.code:'UNREACHABLE';
   return {status:fault};
  }finally{
   clearTimeout(handle);client?.removeEventListener('abort',close);inFlight=false;
  }
 }});
}
