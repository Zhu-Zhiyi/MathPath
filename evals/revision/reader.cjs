'use strict';
// Package just the public sentences, provenance IDs and fixed annotations.
// No credentials, prompts, local workspaces, ledger, prices or saved edits.
const assert=require('node:assert/strict');
const fmt=require('../../static/round_review.js');
const {annotated}=require('./packets.cjs');
function reader(groups=annotated()){
  const topics=[],rounds={};
  for(const {case:c,raw:r,parts,valid}of groups){
    if(!topics.some(x=>x.key===c.key))topics.push(c);
    const item={P:parts.attempt.statements,X:parts.explore.statements};
    assert.equal(r.trace.items.length,5);
    for(const mode of valid?['old','trace','long']:['old','trace']){
      const k=mode+'-merge';
      const t=parts[k],draft=r.events[k].output;
      const entry={lines:t.statements,anchors:t.a.draft,size:Array.from(draft.argument).length};
      if(mode!=='long'){
        entry.links=t.a.links;
        const packet=fmt.excerpt({mode:'team',draft,audit:r.events[mode+'-review'].output});
        assert.deepEqual(fmt.split(packet.argument),t.statements);
        assert.deepEqual([...fmt.split(packet.finding),...fmt.split(packet.check)],t.reviews);
        if(t.statements.length>=2){
          fmt.unpack(packet);
          entry.packet=packet;
        }else entry.queries=t.reviews;
      }
      if(mode==='trace'){
        entry.slots=r.trace.items;
        if(!entry.packet)entry.text=draft.argument;
        for(const [i,s]of entry.slots.entries()){
          assert.equal(i+1,s.step);
          for(const id of s.refs)assert(item[id[0]][Number(id.slice(1))-1]);
        }
      }
      item[mode]=entry;
    }
    rounds[r.key]=item;
  }
  return {topics,rounds};
}
module.exports={reader};
