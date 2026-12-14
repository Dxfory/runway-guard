// Fixed read path for a separately commissioned operator. No host supplied by a user.
// Keep the Solana body independent from the only request that receives a credential.
import {request} from 'node:https';
import {rootCertificates} from 'node:tls';
import {setTimeout as delay} from 'node:timers/promises';
import {OWNER,USDC,POOL,marketURL,evaluate} from './treasury-j1.mjs';
import {PROGRAMS} from './snapshot.mjs';
import {validKey,validSlot} from './rail-wire.mjs';
import {buildPacket,inspectPacket} from './judge-session.mjs';
const RPC='https://api.mainnet-beta.solana.com/';
const requireIt=v=>{if(!v)throw Error('Read boundary');};
const sortKeys=x=>Object.keys(x).sort().join();
export function rpcBody(x){
 const {op,seq}=x;
 requireIt(Number.isSafeInteger(seq)&&seq>0&&seq<=7&&op===['GENESIS','CLASSIC','EXTENDED','SNAPSHOT','BLOCK','BLOCK','BLOCK'][seq-1]);
 const hasSlot=seq>=3;
 requireIt(sortKeys(x)===(op==='SNAPSHOT'?'accounts,op,seq,slot':hasSlot?'op,seq,slot':'op,seq'));
 const conf={commitment:'finalized',encoding:'jsonParsed'};
 if(hasSlot){requireIt(validSlot(x.slot));conf.minContextSlot=x.slot;}
 const rpc=(method,...params)=>JSON.stringify({jsonrpc:'2.0',id:1,method,params});
 if(op==='GENESIS')return rpc('getGenesisHash');
 if(op==='BLOCK')return rpc('getBlockTime',x.slot);
 if(op==='SNAPSHOT'){
  const a=x.accounts;
  requireIt(Array.isArray(a)&&a.length>0&&a.length<=12&&a.every(k=>validKey(k)&&![USDC,POOL,OWNER].includes(k))&&new Set(a).size===a.length);
  return rpc('getMultipleAccounts',[USDC,...a,POOL],conf);
 }
 return rpc('getTokenAccountsByOwner',OWNER,{programId:PROGRAMS[op==='CLASSIC'?0:1]},conf);
}
export function plannedEndpoint(channel,operation,input){
 if(channel==='SOLANA'){
  const args=JSON.parse(input);requireIt(args.op===operation);
  return {url:RPC,method:'POST',body:rpcBody(args)};
 }
 requireIt(channel==='COINGECKO'&&['PRICE','POOLS','TRADES'].includes(operation));
 const url=marketURL(operation,operation==='TRADES'?POOL:USDC);
 requireIt(url===input&&new URL(url).origin==='https://pro-api.coingecko.com');
 return {url,method:'GET'};
}
function wire({url,method,body},secret,abort){
 return new Promise(done=>{
  let status=null,ended=false,requesting;
  const finish=(reason,raw)=>{
   if(ended)return;ended=true;
   requesting?.destroy();done({http:status,reason,raw});
  };
  try{
   abort.throwIfAborted();
   const headers={accept:'application/json','accept-encoding':'identity'};
   if(method==='GET'){
    requireIt(new URL(url).origin==='https://pro-api.coingecko.com'&&Buffer.isBuffer(secret)&&secret.length>=8);
    headers['x-cg-pro-api-key']=secret.toString('ascii');
   }else{
    requireIt(url===RPC&&secret===undefined);
    headers['content-type']='application/json';headers['content-length']=Buffer.byteLength(body);
   }
   requesting=request(url,{method,headers,signal:abort,agent:false,minVersion:'TLSv1.2',rejectUnauthorized:true,ca:rootCertificates},res=>{
    status=res.statusCode;
    if(status!==200)return finish('NO_RESPONSE');
    if(!/^application\/json(?:[;\s]|$)/i.test(res.headers['content-type']??'')||!['identity',undefined].includes(res.headers['content-encoding']))return finish('MIME');
    let n=0;const chunks=[];
    res.on('data',b=>{n+=b.length;if(n>1048576)finish('BODY_LIMIT');else chunks.push(b);});
    res.once('aborted',()=>finish('EARLY_END'));res.once('error',()=>finish('NETWORK_OR_TIMEOUT'));
    res.once('end',()=>{
     if(!res.complete)return finish('EARLY_END');
     try{finish(null,new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}
     catch{finish('INVALID_RESPONSE');}
    });
   });
   requesting.once('error',()=>finish('NETWORK_OR_TIMEOUT'));
   requesting.end(body);
  }catch{finish('NO_RESPONSE');}
 });
}
export function reader({secret,mode,once,transport=wire}){
 requireIt(Buffer.isBuffer(secret)&&secret.length>=8&&secret.length<=192&&secret.every(x=>x>=48&&x<=57||x>=65&&x<=90||x>=97&&x<=122||[95,45,46].includes(x)));
 requireIt(typeof once==='function'&&['judge','watch'].includes(mode));
 let used=0,busy=false,ended=false,remaining=mode==='judge'?3:9;
 return async({signal,claim,progress=()=>{}})=>{
  requireIt(!busy&&!ended&&used<(mode==='judge'?1:3)&&typeof claim==='string'&&signal?.aborted===false);
  busy=true;used++;
  let meta=null;
  try{
   once(claim,used);
   const result=await evaluate({mode:'OPERATOR_LIVE',clock:Date.now,pause:ms=>delay(ms,undefined,{signal}),
    write:(file,v)=>{
      if(file.startsWith('step-'))progress(file.endsWith('claim.json')?'issued':'closed',v);
      if(file==='metadata.json')meta=structuredClone(v);
    },
    read:file=>{requireIt(file==='metadata.json');return structuredClone(meta);},
    send:async(channel,op,input)=>{
     signal.throwIfAborted();const plan=plannedEndpoint(channel,op,input);
     if(channel==='COINGECKO')requireIt(remaining-- > 0);
     return transport(plan,channel==='COINGECKO'?secret:undefined,AbortSignal.any([signal,AbortSignal.timeout(9000)]));
    }
   });
   const packet=buildPacket(result,result.transportAndEvidenceComplete?meta:null);
   const check=inspectPacket(packet);
   if(!check.complete||check.expired||remaining===0)ended=true;
   return {result,receipt:check.complete?meta:null,packet};
  }catch{ended=true;throw Error('No verified observation');}
  finally{busy=false;if(ended||mode==='judge')secret.fill(0);}
 };
}
