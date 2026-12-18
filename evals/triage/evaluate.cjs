'use strict';
// node evals/triage/evaluate.cjs [--history] [--check] [--out file]
// All observations are scored only after assigning both methods. No labels enter choose().
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path');
const A=require('../../static/claim_alignment.js'),R=require('../../static/claim_ranker.js');
const P=require('../../static/claim_priority.js');
const {decode,fit}=require('../claim_ranking/evaluate.cjs');
const archive=require('../claim_ranking/features.json');
require('../../static/claim_model.js');
const model=globalThis.MathPathClaimModel;
const rounded=n=>+n.toFixed(8);
function decodeRound(g){
  return g.reviews.map((q,i)=>{
    const candidates=R.features(q,g.statements);
    return {xs:candidates.map(t=>t.x),y:candidates.findIndex(t=>t.index===g.targets[i])};
  });
}
function solve(features,weights,reverse=false){
  const matrices=[x=>R.score(x,weights),x=>x[1]].map(score=>features.map(row=>row.map(score)));
  function match(matrix){
    if(!reverse) return A.maximize(matrix);
    const answer=A.maximize(matrix.slice().reverse().map(row=>row.slice().reverse()));
    return {assignment:answer.assignment.reverse().map(j=>matrix.length-1-j), penalties:answer.penalties.reverse()};
  }
  const [primary,lexical]=matrices.map(match);
  return features.map((row,i)=>{
    const index=primary.assignment[i],scores=matrices[0][i];
    return {index,lexical:lexical.assignment[i],independent:scores.indexOf(Math.max(...scores)),
      signal:R.hasSignal(row[index]),penalty:primary.penalties[i],forced:row.length===1,
      tie:primary.penalties[i]===0,lexicalTie:lexical.penalties[i]===0};
  });
}
function summarize(groups){
  const result=P.aggregate(groups);
  // Record-level paired bootstrap. Draw as many records as in the observed corpus.
  let seed=20261218;
  const draw=()=> (seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296;
  const values=Array.from({length:5000},()=>{
    let d=0;
    for(let j=0;j<groups.length;j++){
      const g=groups[Math.floor(draw()*groups.length)];
      d+=g.added-g.expected;
    }
    return d;
  }).sort((a,b)=>a-b);
  assert.equal(result.errors,result.poolErrors+result.existingErrors);
  assert.equal(result.extra,result.added+result.extraCorrect);
  assert(result.covered<=result.errors && result.extra<=result.pool);
  assert(result.closest<=result.extra && result.expected<=result.extra+1e-9);
  return {...result,expected:rounded(result.expected),gain:rounded(result.gain),
    gainBootstrap95:[rounded(values[125]),rounded(values[4874])]};
}
function evaluate(groups,weights){
  const measure=(g,reverse)=>P.measure(solve(g.map(r=>r.xs),weights,reverse),g.map(r=>r.y));
  const records=groups.map(g=>measure(g,false));
  const reversed=groups.map(g=>measure(g,true));
  return {primary:summarize(records),reverseOrder:summarize(reversed),
    records:records.map(r=>({...r,expected:rounded(r.expected)}))};
}
function historical(){
  const transfer=decode(archive,'transfer');
  const reverse=fit(transfer.flat());
  const history={};
  for(const [name,groups,weights] of [['transfer',transfer,model],['teaching',decode(archive,'teaching'),model],
    ['reverseTopic',decode(archive,'train'),reverse]]){
    const {primary,reverseOrder}=evaluate(groups,weights);
    history[name]={primary,reverseOrder};
  }
  const t=history.transfer.primary;
  assert.deepEqual([t.n,t.errors,t.existing,t.existingErrors,t.extra,t.added],[442,65,119,41,20,8]);
  return history;
}
function fresh(raw){
  const topics=require('./topics.json');
  assert.equal(raw.rounds.length,24);
  const predictions=[];
  const groups=raw.rounds.map((g,k)=>{
    assert.equal(g.id,'T'+String(k+1).padStart(2,'0'));
    assert.equal(g.topic,topics[k]);
    for(const list of [g.statements,g.reviews]){
      assert.equal(list.length,12);assert.equal(new Set(list).size,12);
      assert(list.every(t=>typeof t==='string'&&t.trim()!==''&&!/[\r\n]/.test(t)));
    }
    const rows=decodeRound(g);
    const live=A.align(g.statements,g.reviews.map(reason=>({reason})),[],model);
    const offline=solve(rows.map(r=>r.xs),model);
    predictions.push({
      id:g.id,ranker:live.map(t=>t.index),tfidf:live.map(t=>t.lexical),
      extra:P.choose(live).extra,closest:P.choose(live).close
    });
    for(const [i,statement] of live.entries()){
      const indices=R.features(g.reviews[i],g.statements).map(x=>x.index);
      for(const key of ['index','lexical','independent'])assert.equal(statement[key],indices[offline[i][key]]);
    }
    assert.deepEqual(P.measure(live,g.targets),P.measure(offline,rows.map(r=>r.y)));
    return rows;
  });
  const result=evaluate(groups,model);
  result.predictions=predictions;
  result.bySubject=['analysis','algebra','discrete'].map((subject,i)=>({
    subject,...summarize(groups.slice(i*8,i*8+8).map(g=>P.measure(solve(g.map(r=>r.xs),model),g.map(r=>r.y))))}));
  return result;
}
function run(file){
  const history=historical();
  const out={history};
  if(file)out.fresh=fresh(JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')));
  return out;
}
if(require.main===module){
  const args=process.argv, get=(flag,fallback)=>args.includes(flag)?args[args.indexOf(flag)+1]:fallback;
  const results=run(args.includes('--history')?null:get('--data',path.join(__dirname,'samples.json')));
  const record=path.join(__dirname,'results.json');
  if(args.includes('--check'))assert.deepEqual(results,JSON.parse(fs.readFileSync(record,'utf8')));
  if(args.includes('--out'))fs.writeFileSync(get('--out'),JSON.stringify(results,null,2)+'\n');
  console.log(JSON.stringify(results.fresh?.primary||results.history.transfer.primary,null,2));
}
module.exports={run,solve,historical,fresh,decodeRound,summarize};
