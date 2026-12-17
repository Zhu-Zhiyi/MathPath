'use strict';
// A descriptive ablation on the published threads, without calling a model.
// We do not use the literal quotation or the reviewer to generate the ranking query.
const assert=require('node:assert/strict'),records=require('../web/forum_examples.json');
const ranker=require('../static/claim_ranker.js');
require('../static/claim_model.js');
require('../static/forum_view.js');
const {search}=globalThis.MathPathForum,model=globalThis.MathPathClaimModel;
const counts={all:{first:0,two:0},parent:{first:0,two:0}};
let n=0,exact=0;
for(const t of records){
  for(const id of ['attempt_reply','explore_reply']){
    n++;
    const reply=t.posts[id],who=reply.parents[0],source=t.posts[who].data.argument;
    const {quote,reason}=reply.data;
    const literal=search(t,quote,ranker,model,who);
    if(literal.exact&&literal.items.some(o=>o.text===quote&&o.role===who))exact++;
    const starts=Array.from(source).slice(0,reply.location.char_start).join('').length;
    assert.equal(source.slice(starts,starts+quote.length),quote);
    const row=[];
    for(const mode of Object.keys(counts)){
      const result=search(t,reason,ranker,model,mode==='parent'?who:'all');
      const k=result.items.findIndex(o=>o.role===who&&o.start<=starts&&
          o.start+o.text.length>=starts+quote.length);
      if(k===0)counts[mode].first++;
      if(k>=0&&k<2)counts[mode].two++;
      row.push(k===-1?'miss':k+1);
    }
    console.log([t.id,id,...row].join('\t'));
  }
}
assert.equal(exact,n);
console.log(JSON.stringify({queries:n,ranks:counts,exact_quotes:exact}));
