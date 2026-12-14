// A receipt checksum is not a provider signature. Compare the independent pin when available.
import {decode} from './archive.mjs';
import {inspectPacket} from './judge-session.mjs';
import {readFileSync,lstatSync} from 'node:fs';
try{
 const [file,pin,...other]=process.argv.slice(2);
 if(!file||other.length||!(/\.json$/i.test(file))||/^(?:[\\/]{2}|[a-z]+:\/\/)/i.test(file)||pin!==undefined&&!/^[a-f0-9]{64}$/i.test(pin))throw Error();
 const s=lstatSync(file);if(!s.isFile()||s.isSymbolicLink()||s.size>32768)throw Error();
 const packet=decode(readFileSync(file,'utf8'));
 const v=inspectPacket(packet,Date.now(),pin||null),r=packet.record;
 console.log(JSON.stringify({integrity:pin?'CHECKSUM_AND_REFERENCE':'CHECKSUM_ONLY',digest:packet.digest,decisionAtObservation:r.decision,observedAt:r.finishedAt,sourceSigned:false,currentDecision:'WITHHELD',reason:r.reason,...v},null,2));
}catch{console.error('Observation not verified. Do not use this file.');process.exitCode=2;}
