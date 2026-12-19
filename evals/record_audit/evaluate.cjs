'use strict';
// Run from any directory with Node.js. No network, no user records and no API credentials.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {records}=require('./references.cjs');
const {training,retrieval,retrievalReport,strip,methods}=require('./rank.cjs');
const {factors}=require('./factors.cjs');
const {quality,disagreement,headerTest}=require('./quality.cjs');
const file=path.join(__dirname,'results.json');
function evaluate(){
  const input=records(),weights=training();
  const original=retrieval(input,weights,false),masked=retrieval(input,weights,true);
  const report=retrievalReport(input,original),stripped=retrievalReport(input,masked);
  const changed=part=>input.flatMap(r=>r[part]).filter(t=>t!==strip(t)).length;
  const factorial={T:factors('T',weights),V:factors('V',weights)};
  return {weights,report,stripped,changed:{queries:changed('reviews'),candidates:changed('statements')},
    disagreement:disagreement(input,original),headerTest:headerTest(input,original),factorial,quality:quality(input),original,masked};
}
function show(out){
  console.log('Trained on',out.weights.train,'old queries. New output and source data were not fitted.');
  for(const [name,r] of [['original',out.report],['step labels removed',out.stripped]]){
    console.log(name,r.local,'targeted of',r.queries,'segments. Rounds repeating a sole target:',r.shared.length);
    for(const k of methods){
      const t=r.methods[k];
      console.log(k,'top 1 / 2',t.first,t.second,'MRR',t.mrr,'full multi-target coverage',t.all2,'of',r.multi);
    }
  }
  for(const [name,r] of Object.entries(out.factorial)){
    console.log(name,r.count,'per method. Individual / joint / min and max hits over joint optima');
    for(const k of methods)console.log(k,...r.aggregate[k].correct,...r.aggregate[k].bounds);
  }
  for(const [mode,group] of Object.entries(out.quality))for(const [kind,g] of Object.entries(group)){
    console.log(mode,kind,Object.entries(g.stages).map(([k,v])=>k+' '+v.evidence+'/'+v.units).join(' '),
      'omitted',g.summary.missed,'restated',g.summary.restored);
  }
}
function inspect(key){
  const out=JSON.parse(fs.readFileSync(file,'utf8'));
  const r=records().find(t=>t.key===key),row=out.original.find(t=>t.key===key);
  assert.ok(r&&row,'Use a packet key such as C3vb.');
  r.statements.forEach((line,i)=>console.log('D'+(i+1),line));
  row.predictions.forEach((p,i)=>{
    console.log('R'+(i+1),r.reviews[i]);
    console.log('  targets',r.a.links[i],'display',p.ui,'top two',methods.map(k=>k+' '+p[k].slice(0,2).join('/')).join(', '));
  });
}
if(require.main===module){
  const mode=process.argv[2]||'--check';
  if(mode==='--inspect')inspect(process.argv[3]);
  else{
    assert.ok(['--check','--write'].includes(mode));
    const result=evaluate();
    if(mode==='--write')fs.writeFileSync(file,JSON.stringify(result,null,1)+'\n');
    else assert.deepEqual(result,JSON.parse(fs.readFileSync(file,'utf8')));
    show(result);
    console.log(mode==='--check'?'All results reproduced.':'Wrote results.json');
  }
}
module.exports={evaluate};
