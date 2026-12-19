'use strict';
// Validate anchors against the original, unranked text. Indices in the annotations start at 1.
const assert=require('node:assert/strict');
const {packets,routes}=require('./packets.cjs');
const labels=require('./labels.json');
function anchors(positions,lines,mayBeEmpty=false){
  assert.ok(Array.isArray(positions));
  assert.ok(mayBeEmpty||positions.length);
  let previous=0;
  for(const pos of positions){
    assert.ok(Number.isInteger(pos)&&pos>previous&&pos<=lines.length,[positions,lines.length]);
    assert.ok(!/^首错\s*=\s*\d+[。！]?$/.test(lines[pos-1]),lines[pos-1]);
    previous=pos;
  }
}
function records(){
  const rows=packets();
  assert.deepEqual(rows.map(r=>r.key),labels.map(a=>a.key));
  return rows.map((r,i)=>{
    try{
      const a=labels[i],valid=r.key[2]==='r',team=r.mode==='team';
      assert.equal(r.hash,a.hash);
      assert.equal(a.links.length,r.reviews.length);
      assert.ok(a.reason.length);
      a.links.forEach((item,j)=>{
        const header=/^首错\s*=\s*\d+[。！]?$/.test(r.reviews[j]);
        assert.equal(header,item==='H',r.reviews[j]);
        if(!['H','G','N'].includes(item))anchors(item,r.statements);
      });
      const sources={draft:r.statements,audit:r.reviews};
      if(team){
        const original=routes(r);
        assert.deepEqual(original.map(t=>t.hash),a.routesHash);
        for(const t of original)sources[t.role]=t.lines;
      }else{
        for(const key of ['attempt','explore','routesHash'])assert.ok(!(key in a));
      }
      for(const [name,lines] of Object.entries(sources)){
        assert.equal(a[name].length,valid?5:1);
        for(const item of a[name])anchors(item,lines,true);
      }
      for(const [where,type,pos,reply,why] of a.issues||[]){
        assert.ok(['draft','audit'].includes(where)&&['false','omission'].includes(type));
        anchors([pos],sources[where]);
        if(reply!==null){assert.equal(where,'draft');anchors([reply],r.reviews)}
        assert.ok(why.length);
      }
      return {...r,a,sources,valid,team};
    }catch(error){throw new Error(r.key+': '+error.message,{cause:error})}
  });
}
if(require.main===module){
  const all=records(),keys=process.argv.slice(2);
  console.log('Validated',all.length,'records and',all.reduce((s,r)=>s+r.reviews.length,0),'review segments.');
  for(const r of all.filter(r=>keys.includes(r.key)||keys.includes('--all'))){
    const tag={draft:'D',audit:'R',attempt:'P',explore:'X'};
    console.log('\n'+r.key,r.mode,r.raw.audit.verdict,r.a.reason);
    for(const [part,lines] of Object.entries(r.sources)){
      console.log(tag[part],r.a[part].map(steps=>steps.join('+')||'-').join(' / '));
      lines.forEach((line,i)=>{
        const link=r.a.links[i];
        const label=part==='audit'?' -> '+(Array.isArray(link)?link.map(j=>'D'+j).join(','):link):'';
        console.log(tag[part]+(i+1)+label+' '+line);
      });
    }
    if(r.a.issues)console.log(r.a.issues);
  }
}
module.exports={records};
