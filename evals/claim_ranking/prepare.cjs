'use strict';
// Read local research bundles and write non-lexical, quantized features only.
// node prepare.cjs TRAIN_ROOT MAIN_TEST_ROOT OTHER_TEST_ROOT [output.json]
const fs = require('node:fs'), path = require('node:path');
const R = require('../../static/claim_ranker.js');
const load = p => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
function *files(root) {
  for (const d of fs.readdirSync(root, {withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)) {
    if (d.isSymbolicLink() || d.name.startsWith('.') || ['node_modules','build','dist'].includes(d.name)) continue;
    const f = path.join(root,d.name);
    if (d.isDirectory()) yield* files(f);
    else if (d.name === 'record.json') {
      const assessment = [path.join(root,'review','assessment.json'),path.join(root,'assessment.json')].find(p=>fs.existsSync(p));
      if (assessment) yield [f,assessment];
    }
  }
}
function maskIDs(ids) {
  // Strip standalone identifiers. Keep ordinary one-letter mathematical variables.
  const names = ids.filter(x => typeof x === 'string' && x.length >= 2).map(x=>R.tidy(x)
    .replace(/[.*+?^$(){}|[\]\\]/g, '\\$&')).filter(Boolean).sort((a,b)=>b.length-a.length);
  if (!names.length) return value => R.tidy(value);
  const re = new RegExp('(?<![a-z0-9_])(?:' + names.join('|') + ')(?![a-z0-9_])','gu');
  return value => R.tidy(value).replace(re,' ').replace(/\s+/g,' ').trim();
}
function extract(records, seen) {
  const counts = {records:0, rawReviews:0, empty:0, ambiguous:0, tooSmall:0, duplicates:0,
    overlap:0, usedRecords:0, queries:0, pairs:0};
  const groups = [], own = new Set(), pairs = new Set();
  const key = s => R.tidy(s).replace(/\s/g,'');
  for (const [record, assessment] of records) {
    const a=load(record).claims, b=load(assessment).claims;
    if (!Array.isArray(a) || !Array.isArray(b)) continue;
    counts.records++; counts.rawReviews += b.length;
    const clean = maskIDs(a.map(c=>c.id));
    const candidates = a.map(c=>({id:c.id,t:typeof c.statement==='string'?clean(c.statement):''})).filter(c=>c.t && c.id);
    const ids = candidates.map(c=>c.id), texts=candidates.map(c=>key(c.t));
    const unique = candidates.filter((c,i)=>texts.indexOf(texts[i])===texts.lastIndexOf(texts[i]) &&
      ids.indexOf(c.id)===ids.lastIndexOf(c.id));
    const statements=unique.map(c=>c.t);
    const group = [];
    for (const r of b) {
      const q = typeof r.reason==='string' ? clean(r.reason) : '';
      const gold = unique.findIndex(c=>c.id===r.claim);
      if (!q) { counts.empty++;continue; }
      if (gold<0 || b.filter(v=>v.claim===r.claim).length!==1) {counts.ambiguous++;continue;}
      if (unique.length<2) {counts.tooSmall++;continue;}
      const keys=[q,...statements].map(key);
      if (keys.some(t=>seen.has(t))) {counts.overlap++;continue;}
      const pair=JSON.stringify([key(q),key(statements[gold])]);
      if (pairs.has(pair)) {counts.duplicates++;continue;}
      pairs.add(pair);
      const result=R.features(q,statements);
      const y=result.findIndex(row=>row.index===gold);
      group.push([y, ...result.map(row=>row.x.map(v=>Math.round(v*1000)))]);
      counts.queries++;counts.pairs+=result.length-1;
      keys.forEach(t=>own.add(t));
    }
    // Sort by non-text feature rows so the order of review and claim fields is not released.
    if (group.length) groups.push(group.sort((a,b)=>JSON.stringify(a.slice(1)).localeCompare(JSON.stringify(b.slice(1)),'en')));
  }
  counts.usedRecords=groups.length;
  for (const t of own) seen.add(t);
  return {counts, groups};
}
function build(roots) {
  const seen=new Set();
  return {version:1, names:R.names, scale:1000, train:extract(files(roots[0]),seen),
    transfer:extract(files(roots[1]),seen), teaching:extract(files(roots[2]),seen)};
}
if (require.main===module) {
  const roots=process.argv.slice(2,5);
  if (roots.length!==3) throw new Error('Expected train, transfer and teaching folders');
  const data=build(roots);
  for (const key of ['train','transfer','teaching']) console.log(key,data[key].counts);
  fs.writeFileSync(process.argv[5]||'features.local.json',JSON.stringify(data)+'\n',{flag:'wx'});
}
module.exports={files,extract,maskIDs,build};
