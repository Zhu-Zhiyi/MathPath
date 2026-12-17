'use strict';
// Rebuild the single HTML file for the desktop package and GitHub Pages. No bundler or network.
const fs = require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read = name => fs.readFileSync(path.resolve(__dirname,name),'utf8').replace(/\r\n/g,'\n');
const examples=JSON.stringify(JSON.parse(read('forum_examples.json'))).replace(/</g,'\\u003c');
const js = 'globalThis.MathPathForumExamples='+examples+';\n'+
  ['../static/claim_ranker.js','../static/claim_model.js','../static/cyclic_check.js','../static/forum_view.js','review.js']
    .map(read).join('\n');
assert(!/<\/script/i.test(js));
const out=read('review.html').replace('/* STYLE */',()=>read('review.css')+'\n'+read('../static/forum_view.css')).replace('/* SCRIPT */',()=>js);
for(const dest of ['../docs/index.html','../static/review.html']){
  if(process.argv.includes('--check')) assert.equal(read(dest),out,dest+' needs rebuilding');
  else fs.writeFileSync(path.resolve(__dirname,dest),out);
}
console.log('MathPath review HTML ready ('+Buffer.byteLength(out)+' bytes).');
