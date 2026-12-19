'use strict';
// Start from the offline HTML or pass the public course URL as argument.
// Walk every case in the public reader. Verify against the raw output, not UI labels.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const site=process.argv[2]||pathToFileURL(path.resolve(__dirname,'../docs/index.html')).href;
const base=path.resolve(__dirname,'../evals/revision');
const source=require(path.join(base,'reader.cjs')).reader();
const results=require(path.join(base,'results.json')).report;
const {unpack}=require('../static/round_review.js');
const locator=require('../static/round_locator.js');
require('../static/claim_model.js');require('../static/round_weights.js');

async function check(browser,width,height){
 const page=await browser.newPage({viewport:{width,height},offline:site.startsWith('file:'),locale:'zh-CN',reducedMotion:'reduce'});
 page.setDefaultTimeout(9000);
 const errors=[],network=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',q=>{if(!q.isNavigationRequest()&&q.url().startsWith('http'))network.push(q.url())});
 const el=s=>page.locator(s),click=s=>el(s).click();
 async function layout(){
   const data=await page.evaluate(()=>[document.documentElement.scrollWidth,
     Array.from(document.querySelectorAll('h1')).filter(t=>t.offsetWidth).length,
     document.querySelectorAll('[id]').length-new Set(Array.from(document.querySelectorAll('[id]'),n=>n.id)).size]);
   assert.deepEqual(data,[width,1,0]);
 }
 let last=0;
 async function download(id){
   const delay=180-(Date.now()-last);
   if(delay>0)await new Promise(resolve=>setTimeout(resolve,delay));last=Date.now();
   const [d]=await Promise.all([page.waitForEvent('download'),click(id)]);
   const data=JSON.parse(fs.readFileSync(await d.path(),'utf8'));await d.delete();return data;
 }
 await page.goto(site+'?align=evidence&item=A1r&step=3');await layout();
 assert.equal(await el('#stepTopic option').count(),source.topics.length);
 assert.equal(await el('#stepOptions [aria-pressed="true"]').getAttribute('value'),'3');
 // The longer checks do not depend on paint speed. Select each row in the DOM.
 const checked=await page.evaluate(async db=>{
   const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
   const fail=(ok,code)=>{if(!ok)throw Error(code)};
   let n=0;
   for(const [key,r]of Object.entries(db.rounds)){
     const t=db.topics.find(t=>t.key===key.slice(0,2)),valid=key.endsWith('r');
     $('#stepTopic').value=t.key;$('#stepTopic').dispatchEvent(new Event('change'));
     $(valid?'#stepGood':'#stepBad').click();
     fail($('#stepQuestion').textContent===t.question,key);
     fail($('#stepLength').hidden!==valid,key);
     for(const [i,b]of all('#stepOptions button').entries()){
       b.click();n++;
       const step=Number(b.value);
       fail($('#stepSentence').textContent===(valid?t.steps[i]:t.variant),key);
       const context=t.steps.map((s,j)=>!valid&&j+1===t.changed?t.variant:s);
       fail(JSON.stringify(all('#stepContext li').map(el=>el.textContent))===JSON.stringify(context),key);
       fail($('#stepContext .selected').textContent===$('#stepSentence').textContent,key);
       for(const [j,k]of ['old','trace'].entries()){
         const box=all('#stepColumns article')[j];
         const focus=Array.from(box.querySelectorAll('li.selected'),li=>li.textContent);
         fail(JSON.stringify(focus)===JSON.stringify(r[k].anchors[i].map(p=>r[k].lines[p-1])),key);
       }
       const expected=r.trace.slots[step-1].refs.map(id=>r[id[0]][Number(id.slice(1))-1]).sort();
       const quotes=all('#stepQuotes p').map(p=>p.textContent).sort();
       fail(JSON.stringify(expected)===JSON.stringify(quotes),key);
       fail(document.documentElement.scrollWidth===innerWidth,'overflow '+key+' '+step);
     }
   }
   return n;
 },source);
 assert.equal(checked,108);
 await click('#computeDetails > summary');await click('#stepCompute');
 await page.waitForFunction(()=>!document.getElementById('stepCompute').disabled,null,{timeout:35000});
 assert.match(await el('#stepComputeStatus').innerText(),/复算完成/);
 await layout();
 const rendered=await page.locator('#stepComputed tbody').evaluateAll(tables=>tables.map(tb=>
   Array.from(tb.rows,tr=>Array.from(tr.cells,td=>td.textContent).slice(1))));
 const u=results.coverage.valid,v=results.localization.methods;
 assert.deepEqual(rendered[0],['old','long','trace'].map(k=>[u.good[k]+' / 90',u.complete[k]+' / 18']));
 assert.deepEqual(rendered[1],['legacy','bm25','selective'].map(k=>[v[k].first+' / '+v[k].local,
   v[k].correctBlank+' / '+v[k].unanswerable,v[k].total+' / '+v[k].n]));
 const links=el('.stepReportLinks button');
 assert.equal(await links.count(),u.beforeAfter.plus+u.beforeAfter.minus);
 if(await links.count()){
   await el('#stepComputed details summary').first().click();await layout();
   const [key,step]=(await links.first().innerText()).match(/[ABC][1-6]|\d+/g);
   await links.first().click();
   assert.equal(await el('#stepTopic').inputValue(),key);
   assert.equal(await el('#stepOptions [aria-pressed=true]').getAttribute('value'),step);
   assert.equal(await el('#stepColumns .proofMiss').count(),1);
 }else await click('#computeDetails > summary');
 await el('#stepTopic').selectOption('A1');
 await click('#stepGood');await click('#stepOptions button[value="3"]');
 await click('#proofContext > summary');await click('#stepOriginals > summary');await click('#stepLength > summary');await layout();
 await el('#stepColumns article').last().locator('button').click();
 await el('#deskOrigin').waitFor();await layout();
 assert.match(await el('#deskOrigin').innerText(),/分步定位/);
 const data=await download('#saveMap');
 assert.equal(data.stepReview,true);
 const r=unpack(source.rounds.A1r.trace.packet);
 const expected=r.reviews.map(row=>{
   const t=locator.locate(row.reason,r.statements,globalThis.MathPathClaimModel,globalThis.MathPathRoundWeights);
   return t.reason?null:t.order[0].index+1;
 });
 assert.deepEqual(data.pairs.map(row=>row.statement),expected);
 assert.equal(data.pairs[0].withheld,'status');
 await click('#returnEvidence');await layout();
 assert.equal(await el('#stepOptions [aria-pressed="true"]').getAttribute('value'),'3');
 await click('#stepsToRoles');await click('#openComparison');await click('#backRoles');await click('#openSteps');
 await el('#stepColumns article').last().locator('button').click();
 await click('#editSource');
 const item=el('#batchList>li').first();
 await item.getByText('指定原句',{exact:true}).click();
 await item.locator('select').selectOption('1');
 await item.getByText('固定所选原句并重算',{exact:true}).click();
 const pins=[{review:1,statement:2}];
 for(const mode of [false,true]){
   await click('#stepReview');await el('#saveProgress').waitFor();
   const saved=await download('#saveProgress');
   assert.equal(saved.stepReview,mode);assert.deepEqual(saved.pins,pins);
 }
 await click('#releaseAll');
 assert.deepEqual((await download('#saveMap')).pairs.map(t=>t.statement),expected);
 await page.goto(site+'?align=evidence&item=__proto__&step=999');
 await el('#stepQuestion').waitFor();
 assert.equal(await el('#stepTopic').inputValue(),source.topics[0].key);
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
 console.log(width+' × '+height+' checked '+checked+' step views, both recomputed tables, excerpts, scope, manual corrections and undo');
 await page.close();
}
(async()=>{
 const b=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 try{for(const [w,h]of [[1366,768],[768,1024],[390,844],[320,620]])await check(b,w,h);}
 finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
