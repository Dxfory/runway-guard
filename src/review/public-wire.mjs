// Keyless reads only. Never shares a client, key, fallback or grant with Pro.
import {request,Agent} from 'node:https';
import {rootCertificates} from 'node:tls';
import {plannedEndpoint} from './operator-read.mjs';
import {ensure} from './evidence.mjs';
import {USDC,POOL} from './treasury-j1.mjs';
export const urls=Object.freeze({SOLANA:'https://api.mainnet.solana.com/'});
export function approvedRoute(env=process.env){
 const v=env.HTTPS_PROXY||env.https_proxy;
 if(!v)return {label:'DIRECT_TLS'};
 const [maj,min]=process.versions.node.split('.').map(Number);
 ensure(maj>24||maj===24&&min>=5||maj===22&&min>=21,'NODE_PROXY_UNAVAILABLE');
 // Existing local CONNECT route only. No credentials or off-box proxy.
 const u=new URL(v);
 ensure(/^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):[1-9][0-9]{0,4}\/?$/i.test(v)&&u.port&&!u.username&&!u.password,'ROUTE_DENIED');
 return {label:'LOCAL_CONNECT_TLS',proxyEnv:{HTTPS_PROXY:v}};
}
export function retryAt(s,now){
 if(typeof s!=='string')return null;
 const n=/^\d{1,9}$/.test(s)?now+Number(s)*1000:Date.parse(s);
 return Number.isSafeInteger(n)&&n>now?n:null;
}
export function makePublicReader(){
 const route=approvedRoute();
 return {route:route.label,send:async(channel,op,input,abort)=>{
  ensure(channel==='SOLANA','CHAIN_ONLY');
  const a=plannedEndpoint(channel,op,input);
  const url=urls.SOLANA;
  ensure(!!url&&a.method===(channel==='SOLANA'?'POST':'GET'),'CHANNEL');
  const signal=AbortSignal.any([abort,AbortSignal.timeout(9000)]);
  signal.throwIfAborted();
  const agent=new Agent({keepAlive:false, ...(route.proxyEnv?{proxyEnv:route.proxyEnv}:{})});
  return new Promise(done=>{
   let used=false,req,http=null,date=null,age=null,next=null;
   function finish(reason,raw){
    if(used)return;used=true;
    signal.removeEventListener('abort',timeout);
    req?.destroy();agent.destroy();
    done({http,raw,reason,date,age,next});
   }
   const timeout=()=>finish(abort.aborted?'CANCELLATION_OR_TIMEOUT':'TIMEOUT');
   signal.addEventListener('abort',timeout,{once:true});
   try{
    const headers={accept:'application/json','accept-encoding':'identity','cache-control':'no-cache'};
    if(a.body){headers['content-type']='application/json';headers['content-length']=Buffer.byteLength(a.body);}
    req=request(url,{agent,headers,method:a.method,signal,minVersion:'TLSv1.2',rejectUnauthorized:true,ca:rootCertificates},res=>{
     http=res.statusCode;
     const n=Date.parse(res.headers.date);if(Number.isSafeInteger(n))date=n;
     if(/^\d{1,9}$/.test(res.headers.age||''))age=Number(res.headers.age);
     next=retryAt(res.headers['retry-after'],Date.now());
     if(http!==200)return finish('NO_RESPONSE');
     if(!/^application\/(?:json|vnd\.api\+json)(?:[;\s]|$)/i.test(res.headers['content-type']||'')||!['identity',undefined].includes(res.headers['content-encoding']))return finish('MIME');
     let count=0;const parts=[];
     res.on('data',b=>{count+=b.length;if(count>1048576)return finish('BODY_LIMIT');parts.push(b);});
     res.once('error',()=>finish('NETWORK_OR_TIMEOUT'));res.once('aborted',()=>finish('EARLY_END'));
     res.once('end',()=>{
      if(!res.complete)return finish('EARLY_END');
      try{finish(null,new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts)));}
      catch{finish('INVALID_RESPONSE');}
     });
    });
    req.once('error',e=>finish(signal.aborted?'TIMEOUT':/CERT|TLS|SSL/.test(e.code)?'TLS_HANDSHAKE':/ENOTFOUND|EAI_AGAIN/.test(e.code)?'NAME_RESOLUTION':'NETWORK_OR_TIMEOUT'));
    req.end(a.body);
   }catch{finish('NO_RESPONSE');}
  });
 }};
}
