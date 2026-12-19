'use strict';
// Rebuild the single HTML file for the desktop package and GitHub Pages. No bundler or network.
const fs = require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read = name => fs.readFileSync(path.resolve(__dirname,name),'utf8').replace(/\r\n/g,'\n');
const js = ['../static/claim_ranker.js','../static/claim_model.js','../static/source_guard.js','../static/source_model.js','../static/round_locator.js','../static/round_weights.js','../static/step_notes.js','../static/claim_alignment.js','../static/round_review.js',
  '../static/cyclic_check.js','../static/claim_priority.js','../static/witness_check.js','witness.js','roles.js','examples.js','pairs.js','batch.js','reader.js','experiments.js','course.js','recompute.js','evidence.js','review.js']
  .map(read).join('\n');
assert(!/<\/script/i.test(js));
new (require('node:vm').Script)(js); // Catch syntax errors before writing either copy.
// Only the published transfer split's anonymous integer features and targets.
const publicRows = JSON.parse(read('../evals/claim_ranking/features.json'));
const sample = JSON.stringify(publicRows.transfer.groups);
assert(publicRows.scale===1000 && /^[\d,[\]]+$/.test(sample));
// Embed only public text, row labels and measured response sizes. Never insert user HTML.
const cases=JSON.parse(read('../evals/paired/cases.json'));
const responses=JSON.parse(read('../evals/paired/responses.json'));
const {rounds}=JSON.parse(read('../evals/triage/samples.json'));
assert(cases.length===12 && responses.length===48 && rounds.length===24);
const proofs=cases.map(({key,question,title,steps,changed,variant,witness})=>{
  const g={key,question,title};
  for(const v of ['r','v']){
    const lines=steps.slice();
    if(v==='v')lines[changed-1]=variant;
    const part=g[v]={target:v==='r'?0:changed,lines,witness};
    for(const mode of ['quick','team']){
      const trials=responses.filter(t=>t.id===key+v && t.mode===mode);
      assert.equal(trials.length,1);
      const {wall,audit,ledger,draft}=trials[0];
      const tokens=Object.values(ledger).reduce((s,r)=>s+r.calls.at(-1).usage.total_tokens,0);
      part[mode]={finding:audit.finding,check:audit.check,verdict:audit.verdict,
        draft:draft.argument,seconds:wall,tokens};
    }
  }
  return g;
});
const trials=JSON.parse(read('../evals/paired/witnesses.json'));
const rules=JSON.parse(read('../evals/paired/rules.json'));
assert.equal(rules.length,6);assert.equal(trials.length,18);
for(const r of rules)for(const role of ['quick1','quick2','team']){
  const t=trials.find(row=>row.id===r.key+'-'+role);r[role]=t.audit.finding;
}
const round=JSON.parse(read('../evals/partial/round-43.json'));
assert.deepEqual(round,require('../static/round_review.js').excerpt(round));
const report=JSON.parse(read('../evals/partial/results.json'));
const coverage={overall:report.overall,byRecord:report.byRecord.map(({id,counts})=>({
  id,counts:counts.map(({sets,items,ind,partial})=>({sets,items,ind,partial}))}))};
assert.equal(coverage.byRecord.length,rounds.length);
const exercises=require('../evals/source_check/lessons.cjs').data();
const check=JSON.parse(read('../evals/source_check/results.json')).validation;
const heldout=JSON.parse(read('../evals/source_check/samples.json')).rounds;
assert.equal(heldout.length,24);
assert(heldout.every((g,i)=>g.id==='V'+String(i+1).padStart(2,'0') && g.reviews.length===12));
assert.equal(check.averages.k,230);
const sourceCheck={heldout,present:check.present,missing:check.missing,averages:check.averages,interval:check.interval};
const revision=require('../evals/revision/reader.cjs').reader();
assert.equal(revision.topics.length,18);
assert.equal(Object.keys(revision.rounds).length,36);
const materials={proofs,rounds,rules,round,coverage,exercises,sourceCheck,revision};
const records=JSON.stringify(materials).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026');
assert.deepEqual(JSON.parse(records),materials);
const out=read('review.html').replace('<!-- COURSE -->',()=>read('course.html')).replace('<!-- ROLES -->',()=>read('roles.html'))
  .replace('<!-- EVIDENCE -->',()=>read('evidence.html'))
  .replace('<!-- EXPERIMENTS -->',()=>read('experiments.html')).replace('/* STUDY_DATA */',()=>records)
  .replace('<!-- PERSONAL -->',()=>read('personal.html')).replace('<!-- PAIRS -->',()=>read('pairs.html')).replace('/* DATA */',()=>sample)
  .replace('/* STYLE */',()=>read('review.css')+'\n'+read('study.css')+'\n'+read('experiments.css')+'\n'+read('reader.css')+'\n'+read('course.css')+'\n'+read('evidence.css')).replace('/* SCRIPT */',()=>js);
for(const dest of ['../docs/index.html','../static/review.html']){
  if(process.argv.includes('--check')) assert.equal(read(dest),out,dest+' needs rebuilding');
  else fs.writeFileSync(path.resolve(__dirname,dest),out);
}
console.log('MathPath review HTML ready ('+Buffer.byteLength(out)+' bytes).');
