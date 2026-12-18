'use strict';
// Post-hoc structured decoding. The frozen scalar scores go in, no label or text does.
const assert = require('node:assert/strict');
const {maximize} = require('../static/claim_alignment.js');
const R = require('../static/claim_ranker.js');
const {decode,fit} = require('./claim_ranking/evaluate.cjs');
const data = require('./claim_ranking/features.json');
const saved = require('./claim_ranking/results.json');
require('../static/claim_model.js');
const deployed = globalThis.MathPathClaimModel;
const round = x => Number(x.toFixed(8));
const sum = xs => xs.reduce((a,b) => a+b,0);

function bootstrap(deltas) {
  let seed = 20261218;
  const draw = () => (seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296;
  const distribution = Array.from({length:5000},() => {
    let total = 0, gain = 0;
    for (let k=0; k<deltas.length; k++) {
      const [n,d] = deltas[Math.floor(draw()*deltas.length)];
      total+=n; gain+=d;
    }
    return gain/total;
  }).sort((a,b) => a-b);
  return [round(distribution[125]),round(distribution[4874])];
}

function evaluateGroup(rows,score) {
  const n = rows.length;
  assert.ok(n>=2 && n<=60 && rows.every(r => r.xs.length===n));
  assert.equal(new Set(rows.map(r=>r.y)).size,n,'Only complete one-to-one records are eligible');
  const matrix = rows.map(r => r.xs.map(x=>score(x)));
  const orders = matrix.map(ss => ss.map((_,i)=>i).sort((a,b)=>ss[b]-ss[a]));
  const first = orders.map(order=>order[0]);
  const {assignment,total,penalties} = maximize(matrix);
  const permuted = maximize(matrix.slice().reverse().map(r => r.slice().reverse()));
  assert.equal(permuted.total,total);
  const restored = permuted.assignment.slice().reverse().map(i=>n-1-i);
  const local = first.map((j,i) => j===rows[i].y);
  const joint = assignment.map((j,i) => j===rows[i].y);
  assert.equal(new Set(assignment).size,n);
  const result = {n, single:local.filter(Boolean).length, matched:joint.filter(Boolean).length,
    collisions:n-new Set(first).size, changed:0, gains:0, losses:0, fromSecond:0, noSignal:0,
    noSignalCorrect:0, ties:0, permutationChanges:0};
  for (let i=0; i<n; i++) {
    assert.ok(penalties[i]>=0);
    if (penalties[i]===0) result.ties++;
    if (restored[i]!==assignment[i]) {
      assert.equal(penalties[i],0,'The optimum cannot depend on row order without a tie');
      result.permutationChanges++;
    }
    if (!R.hasSignal(rows[i].xs[assignment[i]])) {
      result.noSignal++;
      if (joint[i]) result.noSignalCorrect++;
    }
    if (assignment[i]!==first[i]) result.changed++;
    if (local[i] && !joint[i]) result.losses++;
    if (!local[i] && joint[i]) {
      result.gains++;
      if (orders[i][1]===assignment[i]) result.fromSecond++;
    }
  }
  assert.equal(result.matched-result.single,result.gains-result.losses);
  return result;
}
function measure(groups,score) {
  const stats = groups.map(g=>evaluateGroup(g,score));
  const all = Object.fromEntries(Object.keys(stats[0]).map(k=>[k,sum(stats.map(g=>g[k]))]));
  const summary = name=>({
    hits:all[name], rate:round(all[name]/all.n),
    recordMean:round(sum(stats.map(g=>g[name]/g.n))/stats.length),
    perfect:stats.filter(g=>g[name]===g.n).length
  });
  const changes = stats.map(g=>[g.n,g.matched-g.single]);
  return {...all,records:stats.length,single:summary('single'),matched:summary('matched'),
    net:all.matched-all.single,netRate:round((all.matched-all.single)/all.n),
    recordBootstrap95:bootstrap(changes),
    recordsWithCollisions:stats.filter(g=>g.collisions>0).length,
    improved:changes.filter(([,d])=>d>0).length,unchanged:changes.filter(([,d])=>d===0).length,
    declined:changes.filter(([,d])=>d<0).length};
}
function check() {
  assert.deepEqual(data.names,R.names);
  const transfer = decode(data,'transfer'), teaching = decode(data,'teaching');
  const reverse = decode(data,'train');
  const main = fit(reverse.flat());
  assert.deepEqual(main.weights,deployed.weights);
  const out={};
  for(const [name,groups,model] of [['transfer',transfer,main],['teaching',teaching,main],
    ['reverse',reverse,fit(transfer.flat())]]) {
    const result = out[name] = {tfidf:measure(groups,x=>x[1]),pairwise:measure(groups,x=>R.score(x,model))};
    if(name!=='reverse') for(const k of ['tfidf','pairwise'])
      assert.equal(result[k].single.hits,saved[name][k].hits);
  }
  return out;
}
if (require.main===module) {
  const result=check();
  if (process.argv.includes('--json')) console.log(JSON.stringify(result,null,2));
  else for (const [name,b] of Object.entries(result)) {
    console.log(name,'·',b.pairwise.records,'份整轮记录 ·',b.pairwise.n,'条意见');
    console.table(Object.fromEntries(Object.entries(b).map(([k,t])=>[k,{
      '逐条':t.single.hits,'整轮':t.matched.hits,'改对':t.gains,'改错':t.losses,'整轮全对':t.matched.perfect,
      '净增百分点':(t.netRate*100).toFixed(1),'按记录重抽样 95% 区间':t.recordBootstrap95.map(x=>(x*100).toFixed(1)).join(' ~ ')
    }])));
  }
}
module.exports={evaluateGroup,measure,check};
