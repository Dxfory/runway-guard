// Explicit owner-only mode. Copy the short-lived local link only into your own browser.
import {configurePlanner} from './provider.mjs';
import {start} from '../server.mjs';
import {freshSession} from './public-refresh.mjs';
import {seatFor} from './seat.mjs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
export async function launchPublic({mode='PUBLIC_CHAIN',port=0,lang='en',planner=configurePlanner({enable:false})}={}){
 if(mode!=='PUBLIC_CHAIN')throw Error('The public market lane is suspended pending provider authorization.');
 if(lang!=='en')throw Error('Language');
 const fresh=freshSession({mode}),seat=seatFor('fresh',fresh);
 const {service,base}=await start({port,fresh,seat,planner});
 let closed=false;
 const close=()=>{
  if(closed)return;closed=true;clearTimeout(limit);fresh.stop();service.closeAllConnections();service.close();
 };
 const limit=setTimeout(close,1800000);limit.unref();
 return {url:base+'/?lang='+lang+'&case=J1#operator-'+seat.ticket,base,close};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2);
 try{
  if(args.some(x=>!['--en','--planner'].includes(x))||new Set(args).size!==args.length)throw Error('Unsupported arguments');
  const mode='PUBLIC_CHAIN';
  const planner=configurePlanner({enable:args.includes('--planner')});
  const run=await launchPublic({mode,planner,lang:'en'});
  console.log('Runway Guard 4.4.7 / '+mode+' / Review: '+planner.state());
  console.log('Open the private local link below once in your browser within 28s. Do not share. Ctrl+C to close.');
  console.log(run.url);
  process.on('SIGINT',run.close);process.on('SIGTERM',run.close);
 }catch{console.error('Cannot start the local review. Check Node, package integrity, clock and HTTPS route. No provider call was started.');process.exitCode=1;}
}
