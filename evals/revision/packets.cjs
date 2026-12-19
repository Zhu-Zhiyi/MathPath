'use strict';
// Split original text with the product and present it without source method,
// source indices in decision, ranking, costs or time. The prose may reveal style.
const {createHash}=require('node:crypto');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const split=require('../../static/round_review.js').split;
const cases=require('./cases.json');
const digest=o=>createHash('sha256').update(JSON.stringify(o),'utf8').digest('hex');
function blocks(record){
  const entries=Object.keys(record.events).filter(k=>!k.endsWith('review'));
  const groups=entries.map(source=>{
    const t=record.events[source].output;
    const review=source.endsWith('-merge')&&record.events[source.replace('-merge','-review')]?.output;
    const statements=split(t.argument), boundary=review?split(review.finding).length:0;
    const reviews=review?[...split(review.finding),...split(review.check)]:[];
    const fingerprint=digest([t.argument,review?.finding??null,review?.check??null]);
    return {fingerprint,source,statements,reviews,boundary};
  }).sort((a,b)=>a.fingerprint<b.fingerprint?-1:a.fingerprint>b.fingerprint?1:0);
  const base=record.key;
  assert.equal(groups.length,base.endsWith('r')?5:4);
  return groups.map((g,i)=>({key:base+String.fromCharCode(97+i),...g}));
}
function records(){
  return require('./responses.json').trials.slice().sort((a,b)=>a.key<b.key?-1:1);
}
function packet(record){
  const c=cases.find(t=>t.key===record.key.slice(0,2)),valid=record.key.endsWith('r');
  const rows=(prefix,lines)=>lines.map((s,i)=>prefix+(i+1)+' '+s);
  return [record.key+' '+record.problem.slice(record.problem.indexOf('题目为')+3).trim(),
    ...(valid?rows('标准',c.criteria):['判据 '+c.changed+' '+c.check]),
    ...blocks(record).flatMap(g=>['\n'+g.key,...rows('D',g.statements),...rows('R',g.reviews)])].join('\n');
}
function annotated(){
  const labels=require('./labels.json');
  const data=records().map(r=>{
    const c=cases.find(t=>t.key===r.key.slice(0,2)),valid=r.key.endsWith('r');
    const parts=blocks(r).map(b=>{
      const a=labels.find(x=>x.key===b.key);
      assert(a&&a.fingerprint===b.fingerprint,b.key);
      const verify=(rows,total)=>{
        for(const row of rows){
          assert(Array.isArray(row)&&row.every(k=>Number.isInteger(k)&&k>=1&&k<=total),b.key);
          assert.deepEqual(row,[...new Set(row)].sort((x,y)=>x-y));
        }
      };
      assert.equal(a.draft.length,valid?5:1,b.key);
      verify(a.draft,b.statements.length);
      if(b.boundary){
        assert.equal(a.review.length,valid?5:1,b.key);
        assert.equal(a.links.length,b.reviews.length,b.key);
        assert(a.links.every(l=>['H','G','N'].includes(l)||(Array.isArray(l)&&l.length)),b.key);
        verify(a.links.filter(Array.isArray),b.statements.length);
        verify(a.review,b.reviews.length);
      }else assert(!('links' in a)&&!('review' in a));
      return [b.source,{...b,a}];
    });
    return {case:c,valid,raw:r,parts:Object.fromEntries(parts)};
  });
  assert.equal(labels.length,data.reduce((s,r)=>s+Object.keys(r.parts).length,0));
  return data;
}
if(require.main===module){
  const args=process.argv.slice(2);
  if(args.includes('--check'))console.log(annotated().length,'input manuscripts checked.');
  else if(args[0]==='--private'){
    // A completed trial can be read while the other fixed items are collected.
    for(const file of args.slice(1))console.log(packet(JSON.parse(fs.readFileSync(path.resolve(file),'utf8'))));
  }else for(const r of records())if(args.includes(r.key)||args.includes('--all'))console.log(packet(r));
}
module.exports={blocks,packet,records,annotated,digest};
