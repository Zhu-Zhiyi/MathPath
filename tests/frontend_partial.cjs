'use strict';
// Real Chrome/Chromium checks of both the offline file and the published page.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const site=process.argv[2]||pathToFileURL(path.resolve(__dirname,'../docs/index.html')).href;
const original=require('../evals/partial/round-43.json');
const sample=require('../evals/triage/samples.json').rounds;
const A=require('../static/claim_alignment.js');
require('../static/claim_model.js');
const model=globalThis.MathPathClaimModel;
const file=(data,name='material.json')=>({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
async function check(browser,width,height){
 const c=await browser.newContext({viewport:{width,height},locale:'zh-CN',reducedMotion:'reduce',offline:site.startsWith('file:')});
 const p=await c.newPage(),errors=[],network=[];
 p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(6000);
 p.on('request',q=>{if(!q.isNavigationRequest()&&q.url().startsWith('http'))network.push(q.url())});
 const el=q=>p.locator(q),click=q=>el(q).click(),text=q=>el(q).innerText(),show=q=>el(q).isVisible();
 const current=el('#batchList > li.current');
 const layout=async()=>{
   const stats=await p.evaluate(()=>[document.documentElement.scrollWidth,
    document.querySelectorAll('h1').length===0?0:[...document.querySelectorAll('h1')].filter(h=>h.offsetWidth).length,
    document.querySelectorAll('[id]').length-new Set([...document.querySelectorAll('[id]')].map(n=>n.id)).size]);
   assert.deepEqual(stats,[width,1,0]);
 };
 let lastDownload=0;
 async function download(selector){
   // Space the 17 user-initiated file exports. Headless Chrome sometimes
   // suppresses the eleventh download in a rapid burst on narrow screens.
   const delay=180-(Date.now()-lastDownload);
   if(delay>0)await new Promise(resolve=>setTimeout(resolve,delay));
   lastDownload=Date.now();
   const [d]=await Promise.all([p.waitForEvent('download'),click(selector)]);
   const object=JSON.parse(fs.readFileSync(await d.path(),'utf8'));await d.delete();return object;
 }
 async function row(i){
   if(width>650)await click('#pairOutline button[value="'+i+'"]');
   else await el('#mobileOpinion').selectOption(String(i));
 }
 const chooseData=async data=>{await el('#chooseRound').setInputFiles(file(data));};
 await p.goto(site+'?align=partial');await layout();
 assert.equal(await el('#subsetTopic').inputValue(),'T03');
 assert.equal(await el('#batchList>li').count(),6);
 assert.match(await current.locator('.whyShift').innerText(),/意见 6/);
 await click('#coverageStudy summary');await layout();
 assert.match(await text('#coverMetrics'),/73\.3%.*77\.3%.*16.*1.*7/);
 assert.equal(await el('#coveragePlot polyline').count(),2);
 assert.equal(await el('#coverOther button').count(),7);
 await click('#coverageStudy summary');
 assert.equal(await el('#unusedRows li').count(),6);
 assert.equal(await current.locator('.comparePair p').count(),2);
 assert.equal(await text('#subsetResult'),'');
 await click('#subsetTruth');assert.match(await text('#subsetResult'),/5 \/ 6.*6 \/ 6/);
 const initial=await download('#saveMap');
 assert.equal(initial.schema,'mathpath-alignment-2');assert.equal(initial.mode,'partial');
 assert.equal(initial.unused.length,6);assert.equal(initial.pairs[2].statement,8);
 assert.deepEqual(Array.from(new Set(initial.pairs.map(t=>t.statement).concat(initial.unused))).sort((a,b)=>a-b),
   Array.from({length:12},(_,i)=>i+1));
 await current.getByText('固定第 1 句',{exact:true}).click();
 assert.match(await text('#subsetResult'),/手动调整后/);
 assert.equal(await el('#unusedRows li').count(),6);
 const pinned=await download('#saveMap');assert.equal(pinned.pairs[2].statement,1);
 assert.equal(new Set(pinned.pairs.map(t=>t.statement)).size,6);
 await click('#releaseAll');assert.deepEqual(await download('#saveMap'),initial);
 await row(0);await current.getByText('暂不关联',{exact:true}).click();
 assert.equal((await download('#saveMap')).pairs[0].statement,null);
 assert.equal(await el('#unusedRows li').count(),7);
 await current.getByText('解除固定',{exact:true}).click();
 assert.deepEqual(await download('#saveMap'),initial);
 await click('#coverageStudy summary');await el('#coverOther').getByText('T02',{exact:true}).click();
 assert.equal(await el('#subsetTopic').inputValue(),'T02');
 await click('#coverageStudy summary');await click('#subsetTruth');
 assert.match(await text('#subsetResult'),/4 \/ 6.*3 \/ 6/);
 for(const [id,k]of [['T19',11],['T10',1],['T01',12],['T24',6]]){
   const g=sample.find(r=>r.id===id);
   await el('#subsetTopic').selectOption(id);await el('#subsetCount').selectOption(String(k));
   await el('#batchList li').first().waitFor({state:'attached'});
   const expected=require('../evals/partial/results.json').overall[k-1];
   assert((await el('#coverMetrics').textContent()).includes(expected.partialPct.toFixed(1)+'%'));
   const predicted=A.align(g.statements,g.reviews.slice(0,k).map(reason=>({reason})),[],model,'partial');
   assert.deepEqual((await download('#saveMap')).pairs.map(r=>r.statement),predicted.map(r=>r.index+1));
   assert.equal(await el('#unusedRows li').count(),12-k);await layout();
 }
 await click('#round');await click('#reviewOriginal');await layout();
 assert.match(await text('#deskTitle'),/43 点/);assert.equal(await el('#batchList li').count(),6);
 assert.match(await current.locator('strong').innerText(),/核查过程 2.*第 4 句/);
 await current.locator('.nearby summary').click();await current.locator('.nearby p').first().waitFor();
 assert.match(await current.locator('.nearby').innerText(),/第 5 句/);
 const packet=await download('#roundPacket');assert.deepEqual(packet,original);
 const ranked=await download('#saveMap');assert.deepEqual(ranked.pairs.map(r=>r.statement),[4,2,3,4,6,9]);
 assert.equal(ranked.mode,'independent');
 assert(!JSON.stringify(ranked).includes('候选推导'));
 await current.getByText('固定第 5 句',{exact:true}).click();
 const revisions=await download('#saveProgress');
 assert.deepEqual(revisions.pins,[{review:4,statement:5}]);
 assert.equal('targets' in revisions,false);assert.equal(revisions.mode,'independent');
 const changed=await download('#saveMap');assert.equal(changed.pairs[3].statement,5);
 assert.equal(changed.pairs[0].statement,4);
 await click('#resetDesk');await layout();
 assert.equal(await el('#statements').inputValue(),'');
 assert.equal(await el('#batchList li').count(),0);assert.equal(await el('#pairOutline button').count(),0);
 assert(!(await show('#saveMap')));
 await chooseData(revisions);
 await el('#deskTitle').filter({hasText:'继续核对原句'}).waitFor();
 assert.deepEqual(await download('#saveMap'),changed);
 await click('#releaseAll');assert.deepEqual(await download('#saveMap'),ranked);
 await click('#resetDesk');await chooseData(packet);await el('#deskTitle').filter({hasText:'四岗合稿与复核'}).waitFor();
 assert.deepEqual(await download('#saveMap'),ranked);
 await click('#editSource');await click('#clear');
 const privateText='LOCAL_ONLY <b>文本</b> 0.25';
 await el('#statements').fill(privateText+'\n红边\n蓝边');
 await el('#batchPanel summary').first().click();
 await el('#batchReasons').fill('红边\n蓝边');
 await el('#assignmentMode').selectOption('partial');
 await click('#assign');assert.match(await text('#batchStatus'),/核实/);
 await el('#confirmBatch').check();await click('#assign');await layout();
 assert.equal((await download('#saveMap')).unused[0],1);
 await click('#enterDesk');await layout();await click('#unusedCount');
 assert.equal(await el('#unusedRows b').count(),0);
 assert((await text('#unusedRows')).includes(privateText));
 await click('#editSource');
 await el('#assignmentMode').selectOption('independent');
 assert.equal(await el('#batchList li').count(),0);
 await el('#batchReasons').fill('红边\n红边\n苹果树\n蓝边');
 await click('#assign');
 const many=await download('#saveMap');assert.deepEqual(many.pairs.map(r=>r.statement),[2,2,null,3]);
 assert(!JSON.stringify(many).includes('LOCAL_ONLY'));
 await el('#batchList>li').nth(2).getByText('指定原句',{exact:true}).click();
 await el('#batchList>li').nth(2).locator('select').selectOption('1');
 await el('#batchList>li').nth(2).getByText('固定所选原句并重算',{exact:true}).click();
 assert.deepEqual((await download('#saveMap')).pairs.map(r=>r.statement),[2,2,2,3]);
 p.once('dialog',d=>d.dismiss());await click('#sampleRound');
 assert((await el('#statements').inputValue()).includes(privateText));
 p.once('dialog',d=>d.accept());await chooseData({...revisions,pins:[{review:0,statement:3}]});
 await el('#importStatus').getByText(/冲突/).waitFor();
 assert((await el('#statements').inputValue()).includes(privateText));
 await click('#clear');
 assert(!(await p.evaluate(t=>[...document.querySelectorAll('textarea,option')].some(el=>el.value.includes(t)),privateText)));
 assert(!(await text('body')).includes(privateText));
 await p.goto(site+'?align=round');
 await el('#deskTitle').filter({hasText:'43 点'}).waitFor();await layout();
 assert.deepEqual(await download('#saveMap'),ranked);
 await p.goto(site+'?align=own');assert(await show('#chooseRound'));await layout();
 await p.goto(site+'?trial=1&align=round');assert(await show('#task'));assert(!await show('#own'));
 assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
 console.log(width+' x '+height+' partial, repeatable, public round, download, restore, undo and reset OK');
 await c.close();
}
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 try{for(const [w,h]of [[1366,768],[768,1024],[390,844],[320,620]])await check(browser,w,h);}
 finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});