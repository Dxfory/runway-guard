import {randomBytes,timingSafeEqual} from 'node:crypto';
// Local, one-use process capability. No upstream token is accepted from the browser.
export function seatFor(mode,session,clock=Date.now) {
 if(!['watch','judge','fresh'].includes(mode)||!/^[a-f0-9]{64}$/.test(session?.cap))throw Error('Denied');
 const ticket=randomBytes(32).toString('hex'),issued=clock();
 let used=false;
 return {ticket,claim(text){
  const now=clock();
  if(used||now<issued||now-issued>=28000||typeof text!=='string'||!/^[a-f0-9]{64}$/.test(text)||!timingSafeEqual(Buffer.from(ticket),Buffer.from(text)))return null;
  used=true;
  if(!session.status().canStart)return null;
  return (mode==='fresh'?'rgFresh=':mode==='watch'?'rgWatch=':'rgJ1=')+session.cap+'; HttpOnly; SameSite=Strict; Path=/api/'+mode+'; Max-Age='+(mode==='fresh'?1800:mode==='watch'?1200:300);
 }};
}
export async function seatRoute(req,res,reply,seat){
 const h=req.headers;
 if(!seat||h.host!=='127.0.0.1:'+req.socket.localPort||h.origin!=='http://'+h.host||h['x-runway-seat']!=='1'||h['sec-fetch-site']!=='same-origin'||h['x-forwarded-proto']||h.forwarded||h['transfer-encoding']||h['content-encoding']||h.expect)return reply(403,{error:'LOCAL_ONLY'});
 if(req.method!=='POST'||h['content-length']!=='64'||h['content-type']!=='text/plain')return reply(400,{error:'INVALID_SCOPE'});
 const timer=setTimeout(()=>req.destroy(),1500);
 try{
  const all=[];for await(const b of req)all.push(b);
  const c=req.complete?seat.claim(Buffer.concat(all).toString('utf8')):null;
  if(!c)return reply(403,{error:'INACTIVE'});
  res.setHeader('Set-Cookie',c);
  return reply(200,{active:true});
 }finally{clearTimeout(timer);}
}
