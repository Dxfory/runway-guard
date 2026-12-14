// Capability-bound; no browser-submitted provider, account, URL, amount, credentials or replay input.
export async function freshRoute(req,reply,fresh){
 const h=req.headers;
 if(!fresh||h.host!=='127.0.0.1:'+req.socket.localPort||h['sec-fetch-site']!=='same-origin'||h['x-rg-fresh']!=='1'||
  h['transfer-encoding']||h['content-encoding']||h.expect||h['x-forwarded-proto']||h.forwarded||!fresh.authorized(h.cookie))return reply(403,{error:'OWNER_ONLY'});
 const action=req.url.slice('/api/fresh/'.length);
 if(action==='status'){
  if(req.method!=='GET'||Number(h['content-length']??0)!==0)return reply(405,{error:'READ_ONLY'});
  return reply(200,fresh.status());
 }
 if(!['check','watch','stop'].includes(action)||req.method!=='POST'||h.origin!=='http://'+h.host||h['content-type']!=='application/json'||h['content-length']!=='2')return reply(400,{error:'NO_ARGUMENTS'});
 const timer=setTimeout(()=>req.destroy(),1600);
 try{
  const parts=[];for await(const b of req)parts.push(b);
  if(!req.complete||Buffer.concat(parts).toString('utf8')!=='{}')return reply(400,{error:'NO_ARGUMENTS'});
 }finally{clearTimeout(timer);}
 const ok=action==='check'?fresh.start():action==='watch'?fresh.watch():fresh.stop();
 return reply(ok?202:409,fresh.status());
}
