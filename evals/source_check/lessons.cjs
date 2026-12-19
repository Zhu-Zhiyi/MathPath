'use strict';
// The teaching example is a separate illustration. It never enters fitting.
const assert=require('node:assert/strict');
const lessons=require('../../examples/rank_nullity_lessons.json');
const A=require('../../static/claim_alignment.js');
require('../../static/claim_model.js');

function data(){
  const order=['rn_linear_map','rn_basis_dimension','rn_kernel','rn_image_rank','rn_basis_extension','rn_rank_nullity'];
  const exercises=order.map(id=>lessons[id].exercise);
  const targets=[5,0,4,2,1,3];
  const questions=exercises.map(({question,options,correct_index})=>({question,options,correct:correct_index}));
  const reasons=targets.map(j=>exercises[j].explanation);
  return {questions,reasons,targets};
}
function packet(set){
  return A.progress({schema:'mathpath-review-progress-1',rowBase:1,mode:'complete',
    ids:[],statements:set.questions.map(q=>q.question),reviews:set.reasons.map(reason=>({reason,claim:''})),pins:[]});
}
function verify(){
  const db=data(),p=packet(db);
  assert(!p.reviews.some(r=>r.claim));assert.deepEqual(p.ids,[]);assert.deepEqual(p.pins,[]);
  const model=globalThis.MathPathClaimModel;
  const lookup=mode=>A.align(p.statements,p.reviews,[],model,mode).map(t=>t.index);
  assert.deepEqual(lookup('independent'),[5,0,4,2,2,3]);
  assert.deepEqual(lookup('complete'),db.targets);
  const prep=A.prepare(p.statements,p.reviews,[],model);
  let res;do{res=prep.next();}while(!res.done);
  const matrix=p.reviews.map((_,i)=>p.statements.map((_,j)=>res.value.candidates.get(i).find(x=>x.index===j).score));
  const totals=[];
  function recurse(seq,unused,value){
    if(!unused.length)return totals.push({seq,value});
    for(const j of unused)recurse([...seq,j],unused.filter(k=>k!==j),value+matrix[seq.length][j]);
  }
  recurse([],[0,1,2,3,4,5],0);
  totals.sort((a,b)=>b.value-a.value);
  assert.equal(totals.length,720);assert.deepEqual(totals[0].seq,db.targets);
  assert.ok(totals[0].value-totals[1].value>1e-7);
  console.log('Six curated exercises. Independent 5/6, joint 6/6. Unique optimum over 720 assignments.');
}
if(require.main===module)verify();
module.exports={data,packet,verify};
