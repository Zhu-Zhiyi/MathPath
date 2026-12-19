'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {inspect}=require('../static/step_notes.js');

test('feedback words, substantive steps and unnumbered conclusions stay distinct',()=>{
  const text='首错=0。\n第1步：已核验。\n第2步：常规处理均已验证。\n(3) x²−1=(x−1)(x+1)。\n第5步：前件成立。\n总判断：因此 x=1。';
  const rows=inspect(text,5);
  assert.deepEqual(rows.map(r=>r.warning),['brief','brief',null,'missing','brief']);
  assert.equal(rows[4].body,'前件成立。');
  assert.equal(rows[3].body,'');
  assert.equal(rows[0].step,1);
});

test('a subsequent calculation rescues a line marked only as checked',()=>{
  const text='**首错=2**\r\n- **第1步：** 正确。\r\n\r\na∈B，故有 a∈A。\r\n（2）错误。\r\n(2) 2×2=4。\r\n3、已核验。\r\n总评：两处说明见正文，3 不构成理由。';
  const rows=inspect(text,3);
  assert.deepEqual(rows.map(r=>r.warning),[null,null,'brief']);
  assert.equal(rows[1].body,'错误。\n2×2=4。');
  assert(!rows[2].body.includes('总评'));
});

test('the hint checks visible cues only and does not certify mathematical facts',()=>{
  const text='1. 2+2=5。\n2. 集合有限，故可枚举所有子集。\n第3步：待核对。\n第4步 已核验 x=97。';
  assert.deepEqual(inspect(text,4).map(r=>r.warning),[null,null,'brief',null]);
  assert.deepEqual(inspect('连续性由前提给出，代入即得 1。',2).map(r=>r.warning),['missing','missing']);
  assert.deepEqual(inspect('',0),[]);
});
