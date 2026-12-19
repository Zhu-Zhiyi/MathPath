'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const url=process.argv[2]||pathToFileURL(path.resolve(__dirname,'../docs/index.html')).href;
const modes=require('../evals/paired/results.json');
const witnesses=require('../evals/paired/construction-results.json');
const proofData=require('../evals/paired/responses.json');
const topics=require('../evals/paired/cases.json');
const triage=require('../evals/triage/results.json').fresh;
const samples=require('../evals/triage/samples.json').rounds;
async function run(browser,width,height){
  const context=await browser.newContext({viewport:{width,height},offline:url.startsWith('file:'),reducedMotion:'reduce'});
  const page=await context.newPage(),errors=[],requests=[];
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(!r.isNavigationRequest()&&r.url().startsWith('http'))requests.push(r.url());});
  const el=q=>page.locator(q),click=q=>el(q).click(),text=q=>el(q).innerText(),visible=q=>el(q).isVisible();
  const layout=async()=>{
    const data=await page.evaluate(()=>({
      width:document.documentElement.scrollWidth, h1:[...document.querySelectorAll('h1')].filter(e=>e.offsetWidth).length,
      duplicates:[...document.querySelectorAll('[id]')].filter(e=>document.getElementById(e.id)!==e).length
    }));
    assert.deepEqual(data,{width,h1:1,duplicates:0});
  };
  async function capture(name){
    if(process.env.MP_BENCH_SHOTS){
      await page.evaluate(()=>scrollTo(0,0));
      await page.screenshot({path:path.join(process.env.MP_BENCH_SHOTS,name+'-'+width+'.png'),fullPage:true});
    }
  }
  await page.goto(url+'?round=compare');await layout();
  assert(await visible('#proofStudy'));assert.equal(await el('#proofTopic option').count(),12);
  assert.match(await text('#timeSummary'),new RegExp(modes.quick.meanSeconds.toFixed(1)+' 秒'));
  assert.match(await text('#timeSummary'),new RegExp(modes.team.meanSeconds.toFixed(1)+' 秒'));
  await el('#proofSteps button').nth(2).press('Enter');
  assert.match(await text('#proofHeading'),/一致.*第 3 步/);await layout();
  await capture('proof');
  for(let i=0;i<topics.length;i++) {
    if(width!==1366 && ![1,8,10].includes(i))continue;
    await el('#proofTopic').selectOption(String(i));
    for(const left of [true,false]){
      await click(left?'#proofLeft':'#proofRight');
      const k=topics[i].key+(Boolean(i%2)===left?'r':'v');
      const r=proofData.filter(t=>t.id===k);
      assert.equal(r.length,2);
      assert.equal(await el('#proofSteps button').count(),5);
      const step=await el('#proofSteps button span:last-child').allInnerTexts();
      assert.deepEqual(step,r[0].problem.split('\n').slice(2).map(s=>s.replace(/^\(\d\) /,'')));
      await click('#showProof');await layout();
      const rendered=await el('#proofOut>div>p').allTextContents();
      for(const [j,mode] of ['quick','team'].entries()){
        const answer=r.find(t=>t.mode===mode);
        assert.equal(rendered[j],answer.audit.finding);
        assert.equal(await el('#proofOut details:not(.beforeAudit) p').nth(j).textContent(),answer.audit.check);
        assert.equal(await el('#proofOut details.beforeAudit p').nth(j).textContent(),answer.draft.argument);
        assert.equal((await el('#proofOut details.beforeAudit summary').nth(j).textContent()).includes('论证缺口'),answer.audit.verdict==='gap');
      }
    }
  }
  await click('#proofOk');assert.match(await text('#proofHeading'),/判断一致|再看这一步/);
  await click('#witnessStudy summary');
  assert.match(await text('#witnessTotals'),new RegExp(witnesses.overall.pooled.total+' / 12.*'+witnesses.overall.team.total+' / 12'));
  for (let i=0;i<witnesses.trials.length;i++){
    const g=witnesses.trials[i];
    await el('#witnessRule').selectOption(String(i));
    assert.match(await text('#witnessCount'),new RegExp('共 '+g.orbits+' 种.*'+g.pooled+' 种.*'+g.team+' 种'));
    const allCandidates=await el('#witnessChoices button').allInnerTexts();
    for(const b of await el('#witnessChoices button').all()){
      await b.click();await layout();
      const category=(await b.innerText()).match(/^[A-F]/)?.[0];
      if(category){
        const same=allCandidates.filter(t=>t.startsWith(category)).length-1;
        assert.equal(await el('#witnessChoices .sameWitness').count(),same);
        assert.match(await text('#witnessVerdict'),new RegExp('类别 '+category));
      }
      if(await visible('#witnessPlot')){
        assert.equal(await el('#witnessPlot line').count(),10);
        assert.equal(await el('#witnessPlot circle').count(),5);
      }
    }
  }
  await click('#backRoles');assert(await visible('#roles'));
  await click('#openComparison');await click('#tabTriage');
  assert(await visible('#priorityStudy'));assert(!await visible('#proofStudy'));
  await layout();
  const totals=triage.primary;
  assert.match(await text('#priorityJoint'),/逐条找回 211 条，整轮找回 249 条/);
  assert.match(await text('#priorityReassign'),/改对 49 条，改错 11 条/);
  assert.deepEqual(await el('#priorityBars .barLine strong').allInnerTexts(),[totals.added,totals.closest,totals.expected].map(
    v=>(Number.isInteger(v)?v:v.toFixed(2))+' 条'));
  assert.match(await text('#priorityIntro'),new RegExp('共 '+totals.n+' 条.*错配 '+totals.errors+' 条.*'+totals.existingErrors+' 条.*'+totals.extra+' 条'));
  await click('#priorityReveal');assert(await visible('#priorityTruth'));await layout();
  await capture('priority');
  for(const [type,n] of [['extra',totals.extra],['different',totals.disagreement],['all',totals.n]]){
    if(!n)continue;
    await el('#prioritySet').selectOption(type);
    assert.equal(await text('#priorityPos'),'1 / '+n);
    for(let j=0;j<Math.min(n,width===1366&&type==='extra'?n:2);j++){
      assert(!await visible('#priorityTruth'));
      const txt=await text('#priorityTag');
      const [,id,idx]=txt.match(/(T\d+)\s+意见 (\d+)/);
      const row=samples.find(g=>g.id===id),selected=triage.predictions.find(g=>g.id===id);
      const i=Number(idx)-1;
      assert.equal(await el('#priorityReason').textContent(),row.reviews[i]);
      assert.equal(await el('#priorityClaims dd').first().textContent(),row.statements[selected.ranker[i]]);
      if(type==='extra')assert(selected.extra.includes(i));
      await click('#priorityReveal');
      assert.equal(await el('#priorityTruth p').textContent(),row.statements[row.targets[i]]);
      await layout();
      if(n>1)await click('#priorityNext');
    }
    if(n>1){await click('#priorityPrev');assert(!await visible('#priorityTruth'));}
  }
  await click('#priorityStudy summary');await layout();
  await click('#ownTriage');assert(await visible('#batchReasons'));
  await click('#pair');await click('#openPriority');await click('#backPairs');assert(await visible('#story'));
  await page.goto(url+'?round=compare&case=B4v');await layout();
  assert.match(await text('#proofHeading'),/第 1 步/);
  assert.match(await text('#proofOut'),/最小反例/);
  assert.match(await text('#proofOut .checkNote'),/最小性不成立/);
  await page.goto(url+'?round=compare&case=C2r');
  assert.match(await text('#proofOut .checkNote'),/11000001011/);
  await el('#proofOut details.beforeAudit summary').last().click();await layout();
  await page.goto(url+'?align=priority');await layout();assert(await visible('#priorityStudy'));
  await click('#seeWalk');assert.match(await text('#priorityTag'),/T19.*8/);
  await click('#priorityReveal');await click('#tryFraction');
  assert.match(await text('#wordingOut'),/从 10 条变为 12 条/);
  assert.match(await text('#wordingOut'),/第 12、2 句.*第 2、12 句/);
  await layout();await capture('fraction');
  await click('#tryFraction');assert(!await visible('#wordingOut'));
  await click('#seeCoset');assert.match(await text('#priorityTag'),/T14.*4/);
  await click('#priorityReveal');assert(!await visible('#tryFraction'));
  assert.match(await text('#priorityTruth'),/右陪集 Hg/);
  await page.goto(url+'?align=priority&item=T19-8');await layout();
  assert.match(await text('#priorityTag'),/T19.*8/);assert(!await visible('#priorityTruth'));
  await page.goto(url+'?align=priority&item=T14-4');await layout();
  assert.match(await text('#priorityTag'),/T14.*4/);
  await page.goto(url+'?round=compare&case=construction');await layout();
  assert(await visible('#witnessTotals'));await capture('construction');
  await page.goto(url+'?round=compare&case=construction&rule=G4');await layout();
  assert.equal(await el('#witnessRule').inputValue(),'3');
  assert.match(await text('#witnessCount'),/实际找到 4 种/);
  assert.match(await text('#witnessKey'),/共找到 5 种/);
  await click('#tabTriage');await click('#tabProof');assert(await visible('#proofStudy'));await layout();
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  await context.close();
  console.log(width+' × '+height+' proof and priority results checked against the two paper datasets');
}
(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  try{for(const [w,h]of [[1366,768],[768,1024],[390,844],[320,620]])await run(browser,w,h);}
  finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
