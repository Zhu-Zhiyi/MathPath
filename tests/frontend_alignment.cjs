'use strict';
// Browser-level checks on the built single page, without remote model calls or external data.
const {chromium}=require('playwright'), {pathToFileURL}=require('node:url');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {claims,prompts}=require('../web/examples.js');
const file=process.argv[2] || pathToFileURL(path.resolve(__dirname,'../docs/index.html')).href;
const fixture=(name,claims)=>({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify({claims}))});
async function run(browser,width,height){
  const context=await browser.newContext({viewport:{width,height},locale:'zh-CN',
    offline:file.startsWith('file:'),reducedMotion:'reduce'});
  const p=await context.newPage(),errors=[],external=[];
  p.setDefaultTimeout(6500);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(!r.isNavigationRequest()&&r.url().startsWith('http'))external.push(r.url());});
  const el=s=>p.locator(s),click=s=>el(s).click(),text=s=>el(s).innerText(),show=s=>el(s).isVisible();
  const layout=async()=>{
    const info=await p.evaluate(()=>({
      width:innerWidth,actual:document.documentElement.scrollWidth,
      duplicateIDs:[...document.querySelectorAll('[id]')].filter(e=>document.getElementById(e.id)!==e).length,
      titles:[...document.querySelectorAll('h1')].filter(e=>e.offsetWidth).length
    }));
    assert.deepEqual(info,{width,actual:width,duplicateIDs:0,titles:1});
  };
  await p.goto(file+'?round=1');await layout();
  assert(await show('#roles'));assert(!(await show('#lookup')));
  assert.match(await text('#roleTitle'),/合稿/);
  const records=[['Attempt',21,7],['Explore',16,6],['Merge',16,6],['Review',16,6]];
  for (const [key,fifth,count] of records){
    await el('#role'+key).press('Enter');
    assert.equal(await el('#lastPoint').inputValue(),String(fifth));
    assert.equal(await el('#rolePlot circle').count(),5);
    assert.equal(await el('#rolePlot .blueLine').count(),10);
    assert.match(await text('#roleValues'),new RegExp(count+' 种距离'));
    assert.equal(await el('#roleEdges tr').count(),10);
    await layout();
  }
  assert.match(await text('#roleInput'),/仅有原题和合并推导/);
  await click('#roleRecord summary');await click('#problemText summary');await layout();
  assert.match(await text('#roleQuote'),/通过本次有限检查/);
  await click('#alterPoint');await click('#roleTable summary');await layout();
  assert.equal(await el('#rolePlot .redLine').count(),1);
  assert.equal(await el('#roleEdges td.red').count(),1);
  assert.match(await text('#roleWhy'),/点 3 和 18 的距离为 15/);
  await click('#fromRole');assert.equal(await text('#items .top .tag'),'C');
  await click('#useExtracted');assert.match(await text('#oneResult'),/唯一的红边/);
  await click('#round');await click('#undoPoint');assert.equal(await el('#lastPoint').inputValue(),'16');
  await click('#pair');await layout();
  assert.match(await text('#storyHead'),/从 A 改配到 C/);
  assert.match(await text('#storyExplain'),/27\.40/);
  await click('#fromStory');assert.equal(await text('#items li:first-child .tag'),'A');
  await click('#pair');await el('#wording').selectOption('15');await layout();
  assert.match(await text('#storyCaution'),/配错/);
  assert.equal((await el('#storyRows strong').allInnerTexts()).filter(s=>s==='—').length,3);
  for(const q of await el('#storyRows button').all()){await q.click();await layout();}
  await el('#wording').selectOption('0');assert.match(await text('#storyHead'),/都选 C/);
  await click('#pairExperiment');await layout();
  assert.match(await text('#jointRate'),/377.*442.*85\.3/);
  assert.match(await text('#singleRate'),/318.*442/);
  assert.match(await text('#labCounts'),/78 条.*19 条/);
  assert.equal(await el('#labRecord option').count(),29);
  await click('#labLoss');assert.match(await text('#labHead'),/由对改错/);
  await click('#labGain');assert.match(await text('#labHead'),/由错改对/);
  await el('#labMethod').selectOption('tfidf');assert.match(await text('#jointRate'),/361.*442/);
  await el('#labRecord').selectOption('28');await layout();
  await click('#toBatch');await layout();assert(await show('#batchReasons'));
  await el('#statements').fill(claims.join('\n'));
  await el('#batchReasons').fill(prompts.map(t=>t[0]).join('\n'));
  await click('#assign');assert.match(await text('#batchStatus'),/核实/);
  await el('#confirmBatch').check();await click('#assign');await layout();
  const items=el('#batchList li');
  assert.equal(await items.count(),4);
  const heading=async()=>el('#batchList li strong').allInnerTexts();
  const before=await heading();
  const fix=items.nth(1);
  await fix.getByText('换一句',{exact:true}).click();
  await fix.locator('select').selectOption('2');
  assert.equal(await fix.locator('.switchClaim p').innerText(),claims[2]);await layout();
  await fix.getByText('固定所选原句并重算',{exact:true}).click();
  assert.match(await text('#batchStatus'),/手动固定 1 条.*另有 1 条/);
  assert.match((await heading())[1],/第 3 句/);assert.match((await heading())[2],/第 2 句/);
  await click('#example');await click('#personal');assert.match((await heading())[1],/第 3 句/);
  const [download]=await Promise.all([p.waitForEvent('download'),click('#saveMap')]);
  const snapshot=JSON.parse(fs.readFileSync(await download.path(),'utf8'));await download.delete();
  assert.equal(snapshot.schema,'mathpath-alignment-1');
  assert.equal(snapshot.pairs[1].source,'manual');assert.equal(snapshot.pairs[2].source,'suggestion');
  assert.deepEqual(snapshot.pairs.map(t=>t.statement),[1,3,2,4]);
  assert(!JSON.stringify(snapshot).includes('五点组'));
  await click('#releaseAll');assert.deepEqual(await heading(),before);
  await items.first().getByText('固定这句',{exact:true}).click();
  await items.first().getByText('解除固定',{exact:true}).click();assert.deepEqual(await heading(),before);
  await el('#batchReasons').fill('一条意见');assert.equal(await items.count(),0);
  assert(!(await show('#saveMap')));assert(!(await el('#confirmBatch').isChecked()));
  await el('#confirmBatch').check();await click('#assign');assert.match(await text('#batchStatus'),/同样多/);
  const local='LOCAL_INPUT_ONLY <b>unknown</b>';
  await el('#choose').setInputFiles(fixture('record.json',[{id:'a1',statement:'蓝色五点组'}, {id:'b2',statement:local}]));
  await el('#importStatus').getByText(/已读取 2 条陈述/).waitFor();
  await el('#chooseReview').setInputFiles(fixture('assessment.json',[{reason:'蓝色'}, {claim:'a1',reason:local}]));
  await el('#importStatus').getByText(/已读取 2 条意见/).waitFor();
  await el('#confirmBatch').check();await click('#assign');await layout();
  assert.match(await items.nth(1).innerText(),/编号直连/);
  assert.equal(await items.nth(1).getByText('换一句').count(),0);
  assert.equal(await el('#batchList b').count(),0);assert.match(await items.first().innerText(),/只剩/);
  await items.nth(1).getByText('单独查这条意见').click();
  assert.equal(await text('#stateTag'),'编号直连');
  await el('#chooseReview').setInputFiles(fixture('assessment.json',[{claim:'a1',reason:'甲'}, {claim:'a1',reason:'乙'}]));
  await p.waitForFunction(()=>document.getElementById('batchReasons').value==='甲\n乙');
  await el('#confirmBatch').check();await click('#assign');
  assert.match(await text('#batchStatus'),/多条意见引用同一句/);assert.equal(await items.count(),0);
  await click('#useManual');assert.equal(await el('#batchReasons').inputValue(),'');
  await click('#clear');assert.equal(await el('#statements').inputValue(),'');
  assert.equal(await el('#reviews option').count(),0);
  assert(!await p.evaluate(t=>[...document.querySelectorAll('textarea,option')].some(el=>el.value.includes(t)),local));
  await p.goto(file+'?align=paper');assert(await show('#lab'));
  await p.goto(file+'?align=1');assert(await show('#story'));
  await p.goto(file+'?round=1&trial=1');assert(await show('#task'));
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  await context.close();console.log(width+' x '+height+' alignment and roles OK');
}
(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  try{for(const [w,h]of [[1366,768],[768,1024],[390,844],[320,620]])await run(browser,w,h);}
  finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
