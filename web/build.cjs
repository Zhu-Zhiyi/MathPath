'use strict';
// Rebuild the single HTML file for the desktop package and GitHub Pages. No bundler or network.
const fs = require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read = name => fs.readFileSync(path.resolve(__dirname,name),'utf8').replace(/\r\n/g,'\n');
const js = ['../static/claim_ranker.js','../static/claim_model.js','../static/claim_alignment.js',
  '../static/cyclic_check.js','roles.js','examples.js','pairs.js','batch.js','review.js']
  .map(read).join('\n');
assert(!/<\/script/i.test(js));
new (require('node:vm').Script)(js); // Catch syntax errors before writing either copy.
// Only the published transfer split's anonymous integer features and targets.
const publicRows = JSON.parse(read('../evals/claim_ranking/features.json'));
const sample = JSON.stringify(publicRows.transfer.groups);
assert(publicRows.scale===1000 && /^[\d,[\]]+$/.test(sample));
const out=read('review.html').replace('<!-- ROLES -->',()=>read('roles.html'))
  .replace('<!-- PAIRS -->',()=>read('pairs.html')).replace('/* DATA */',()=>sample)
  .replace('/* STYLE */',()=>read('review.css')+'\n'+read('study.css')).replace('/* SCRIPT */',()=>js);
for(const dest of ['../docs/index.html','../static/review.html']){
  if(process.argv.includes('--check')) assert.equal(read(dest),out,dest+' needs rebuilding');
  else fs.writeFileSync(path.resolve(__dirname,dest),out);
}
console.log('MathPath review HTML ready ('+Buffer.byteLength(out)+' bytes).');
