'use strict';
// Export the text used by the shipped reader without ranks, labels or prices.
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const reader=require('../../static/round_review.js');
const pairs=require('../paired/responses.json');
const cases=require('../paired/cases.json');
const digest=o=>crypto.createHash('sha256').update(JSON.stringify(o)).digest('hex');
const resolve=id=>cases.find(c=>c.key===id.slice(0,2));
function packets(){
  const out=[];
  for(const id of [...new Set(pairs.map(r=>r.id))].sort()){
    const rows=pairs.filter(t=>t.id===id).map(raw=>{
      const {data,statements,reviews}=reader.unpack(raw);
      const texts=reviews.map(r=>r.reason);
      const hash=digest([data.argument,data.finding,data.check]);
      return {hash,problem:raw.problem,statements,reviews:texts,
        boundary:reader.split(data.finding).length,mode:raw.mode,raw};
    }).sort((a,b)=>a.hash<b.hash?-1:1);
    assert.equal(rows.length,2);assert.notEqual(rows[0].hash,rows[1].hash);
    assert.equal(rows[0].problem,rows[1].problem);
    rows.forEach((row,i)=>out.push({key:id+(i?'b':'a'),...row}));
  }
  assert.equal(out.length,48);
  assert.equal(out.reduce((s,r)=>s+r.reviews.length,0),427);
  return out;
}
function routes(r){
  assert.equal(r.mode,'team');
  return ['attempt','explore'].map(role=>{
    const text=r.raw.roles[role].argument;
    return {role,hash:digest(text),lines:reader.split(text)};
  });
}
if(require.main===module){
  const args=process.argv.slice(2),showRoutes=args.includes('--routes');
  const line=(prefix,items)=>items.map((s,i)=>prefix+(i+1)+' '+s).join('\n');
  for(const r of packets().filter(t=>args.includes(t.key.slice(0,3))||args.includes(t.key)||args.includes('--all'))){
    if(showRoutes&&r.mode!=='team')continue;
    if(!args.includes('--brief')&&(showRoutes||r.key.endsWith('a')))console.log(r.problem.slice(r.problem.indexOf('题目为')+3).trim());
    console.log('\n'+r.key);
    if(showRoutes){
      const [a,b]=routes(r);console.log(line('P',a.lines)+'\n'+line('X',b.lines));
    }else{
      console.log(line('D',r.statements)+'\n'+line('R',r.reviews));
    }
  }
}
module.exports={packets,routes,digest,resolve};
