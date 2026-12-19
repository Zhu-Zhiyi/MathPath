'use strict';
// Offline browser replay of every query, including the price of suppression.
// node tests/frontend_source_replay.cjs   (requires Playwright + Chromium)
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const path=require('node:path'),{pathToFileURL}=require('node:url');
const reference=require('../evals/source_check/results.json');
const sets={dev:require('../evals/triage/samples.json'),validation:require('../evals/source_check/samples.json')};
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 try{
  const context=await browser.newContext({viewport:{width:1366,height:768},offline:true,locale:'zh-CN',reducedMotion:'reduce'});
  const p=await context.newPage(),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(r.url().startsWith('http'))errors.push('Unexpected outbound request')});
  await p.goto(pathToFileURL(path.resolve(__dirname,'../docs/index.html')).href+'?align=own');
  for(const field of ['#statements','#query','#locate','#cautious'])assert(await p.locator(field).isVisible(),field);
  for(const [label,{rounds}]of Object.entries(sets)){
   let done=0;
   for(const [g,record]of rounds.entries()){
    const table=await p.evaluate(({statements,reviews,targets})=>{
     const $=sel=>document.querySelector(sel);
     function fill(s,x){const el=$(s);el.value=x;el.dispatchEvent(new Event('input',{bubbles:true}));}
     const line=()=>({shown:0,correct:0});
     const create=()=>({n:0,hits:0,eligible:line(),cautious:line()});
     const data={full:create(),present:create(),missing:create()};
     for(let d=-1;d<12;d++){
      const ids=statements.map((_,j)=>j).filter(j=>j!==d);
      fill('#statements',ids.map(j=>statements[j]).join('\n'));
      for(let i=0;i<12;i++){
       const group=d<0?'full':d===targets[i]?'missing':'present';
       const a=data[group];a.n++;
       fill('#query',reviews[i]);
       let initial=null;
       for(const mode of ['eligible','cautious']){
        $('#cautious').checked=mode==='cautious';
        $('#locate').click();
        const top=$('#items li.top');
        const picked=$('#resultHeading').textContent==='优先核对这一句';
        if(!!top!==picked)throw Error('Wrong heading');
        const order=Array.from(document.querySelectorAll('#items .tag'),x=>Number(x.textContent)-1);
        if(!order.length||!Number.isInteger(order[0]))throw Error('No row numbers');
        if(initial&&JSON.stringify(initial)!==JSON.stringify(order))throw Error('Hint reordered hits');
        const correct=ids[order[0]]===targets[i];
        if(!initial){
          initial=order;
          if($('#stateTag').textContent!=='原文顺序')a.hits+=Number(correct);
        }
        a[mode].shown+=Number(picked);
        a[mode].correct+=Number(picked&&correct);
       }
      }
     }
     return data;
    },record);
    const expected=reference[label].byTopic[g];
    assert.equal(expected.id,record.id);
    for(const [which,row]of Object.entries(table)){
     // A query with no overlap displays the original order, so the offline
     // ranker's forced first place is intentionally not compared to UI order.
     assert.equal(row.n,expected[which].n);
     for(const k of ['eligible','cautious'])assert.deepEqual(row[k],expected[which][k],label+' '+which+' '+record.id+' '+k);
     done+=row.n;
    }
   }
   assert.equal(done,3744);
   console.log(label,done,'query variants, both visible rules, no changes to ordering.');
  }
  assert.deepEqual(errors,[]);await context.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
