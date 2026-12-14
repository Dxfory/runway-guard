import { Q, parseDecimal } from '../rational.ts';
import { canonicalJson, sha256Text } from '../canonical.ts';

export const hash = value => sha256Text(canonicalJson(value));
export const fail = code => { const e=new Error(code); e.code=code; throw e; };
export function ensure(ok, code='INVALID_INPUT'){ if (!ok) fail(code); }
export function q(value) {
  if(value instanceof Q) return value;
  ensure(typeof value==='string' && value.length<=130 && /^-?\d+([./]\d+)?$/.test(value),'INVALID_DECIMAL');
  if(value.includes('/')) { const [n,d] = value.split('/'); return new Q(BigInt(n),BigInt(d)); }
  return parseDecimal(value);
}
export const Z = Q.zero(), O = Q.fromBig(1n);
export const sumQ = values => values.reduce((a,b)=>a.add(b),Z);
export function decimal(value,places=12){
  const x=q(value), neg=x.n<0n, n=neg?-x.n:x.n;
  const whole=n/x.d, tail=((n%x.d)*(10n**BigInt(places))/x.d).toString().padStart(places,'0').replace(/0+$/,'');
  return (neg?'-':'')+whole+(tail?'.'+tail:'');
}
export function exact(value) {
  const x=q(value), s=decimal(x,24);
  return q(s).eq(x) ? s : x.toString();
}
const NAMES={
  sum:'Sum of inputs', max:'Largest position', positiveDiff:'max(0, first − second)',
  diff:'First − second', ratio:'First ÷ second', mul:'First × second',
  scale:'Raw amount ÷ 10^decimals', minimum:'floor(raw input × price ratio) × (1 − tighter limit), rounded down to base units',
  same:'Same value', compare:'Absolute difference', projected:'Current + change', age:'Observed time − source time'
};
function compute(op,inputs,unit){
  const vals=inputs.map(s=>q(s.value)), [x,y]=vals, [a,b]=inputs.map(s=>s.unit);
  ensure(inputs.length>0 && !!NAMES[op],'BAD_FORMULA');
  const count=n=>ensure(vals.length===n,'ARITY');
  const units=good=>ensure(good,'UNIT_MISMATCH');
  switch(op){
    case 'scale': count(2);units(a==='raw:'+unit && b==='decimals'); ensure(y.d===1n && y.n>=0n && y.n<=30n,'DECIMALS');return x.div(Q.fromBig(10n**y.n));
    case 'sum': case 'max': case 'projected':
      units(inputs.every(i=>i.unit===unit));
      return op==='max'?vals.reduce((a,b)=>a.max(b),Z):sumQ(vals);
    case 'compare':count(2);units(unit===a&&a===b);return x.sub(y).abs();
    case 'positiveDiff':case 'diff':count(2);units(unit===a&&a===b); return op==='diff'?x.sub(y):x.sub(y).max(Z);
    case 'mul': count(2); units(unit==='USD' && ((a==='USD/month'&&b==='months') || (b==='USD/'+a))); return x.mul(y);
    case 'ratio':count(2);units((unit==='ratio'&&a===b)||(unit==='months'&&a==='USD'&&b==='USD/month'));ensure(y.gt(Z),'ZERO_DENOMINATOR');return x.div(y);
    case 'same':count(1);units(a===unit);return x;
    case 'minimum': {
      count(7);
      const [raw,priceIn,priceOut,decIn,decOut,maxDev,maxImpact]=vals;
      const inMint=a.slice(4);units(a.startsWith('raw:')&&unit.startsWith('raw:')&&b==='USD/'+inMint&&inputs[2].unit==='USD/'+unit.slice(4)&&inputs[3].unit==='decimals'&&inputs[4].unit==='decimals'&&inputs[5].unit==='ratio'&&inputs[6].unit==='ratio');
      ensure(decIn.d===1n&&decOut.d===1n&&decIn.n>=0n&&decOut.n>=0n&&decIn.n<=30n&&decOut.n<=30n,'DECIMALS');
      const amount=raw.mul(priceIn).mul(Q.fromBig(10n**decOut.n)).div(priceOut.mul(Q.fromBig(10n**decIn.n))).floor();
      return Q.fromBig(Q.fromBig(amount).mul(O.sub(maxDev.min(maxImpact))).floor());
    }
    default:fail('UNKNOWN_FORMULA');
  }
}
export class Evidence {
  nodes=Object.create(null);
  leaf(id,name,unit,value,source){
    ensure(!Object.hasOwn(this.nodes,id)&&source.pointer.startsWith('/')&&(source.time||source.missingTime===true),'INVALID_SOURCE');
    const node={id,name,kind:'source',unit,value:exact(value),inputs:[],source:{...source,raw:String(value)}};
    node.digest=hash(node);this.nodes[id]=node;return id;
  }
  derive(id,name,unit,op,inputs){
    ensure(!Object.hasOwn(this.nodes,id),'DUPLICATE_ID');
    const refs=inputs.map(k=>this.get(k));
    const node={id,name,kind:'derived',unit,op,formula:NAMES[op],value:exact(compute(op,refs,unit)),inputs:[...inputs]};
    node.digest=hash({...node,parents:refs.map(n=>n.digest)});this.nodes[id]=node;return id;
  }
  get(id){ensure(Object.hasOwn(this.nodes,id),'UNKNOWN_INPUT');return this.nodes[id];}
  val(id){return q(this.get(id).value);}
}
export function verify(nodes,expected){
  const checked=new Set(),stack=new Set();
  function walk(id){
    ensure(Object.hasOwn(nodes,id)&&nodes[id].id===id,'MISSING_INPUT');
    if(checked.has(id))return;
    ensure(!stack.has(id),'CYCLIC_INPUT');stack.add(id);
    const {digest,...n}=nodes[id];
    ensure(Array.isArray(n.inputs),'INVALID_INPUTS');
    n.inputs.forEach(walk);
    const refs=n.inputs.map(k=>nodes[k]);
    if(n.kind==='source'){
      ensure(n.inputs.length===0&&n.source?.pointer?.startsWith('/')&&(n.source.time||n.source.missingTime===true)&&n.source.provider,'INVALID_SOURCE');
      ensure(q(n.source.raw).eq(q(n.value))&&hash(n)===digest,'SOURCE_CHANGED');
    }else{
      ensure(n.kind==='derived'&&n.formula===NAMES[n.op],'BAD_FORMULA');
      const result=compute(n.op,refs,n.unit);
      ensure(result.eq(q(n.value))&&digest===hash({...n,parents:refs.map(r=>r.digest)}),'DERIVATION_CHANGED');
    }
    stack.delete(id);checked.add(id);
  }
  for(const id of Object.keys(nodes))walk(id);
  const root=hash(Object.keys(nodes).sort().map(k=>[k,nodes[k].digest]));
  if(expected) ensure(root===expected,'ROOT_MISMATCH');
  return {root,count:checked.size};
}
export function prove(report,id){
  ensure(Object.hasOwn(report.nodes,id),'UNKNOWN_CLAIM');
  verify(report.nodes,report.evidenceRoot);
  const rows=[],seen=new Set();
  function add(k){if(seen.has(k))return;seen.add(k);const n=report.nodes[k];rows.push(n);n.inputs.forEach(add);}
  add(id);return {runId:report.runId,claimId:id,root:report.evidenceRoot,rows};
}
