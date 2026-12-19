'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const db=require('../evals/triage/samples.json').rounds;
const lesson=require('../evals/source_check/lessons.cjs');
const site=process.argv[2]||pathToFileURL(path.resolve(__dirname,'../docs/index.html')).href;
const fixture=(name,claims)=>({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify({claims}))});
async function test(browser,width,height){
  const c=await browser.newContext({viewport:{width,height},offline:site.startsWith('file:'),locale:'zh-CN',reducedMotion:'reduce'});
  const p=await c.newPage(),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(!r.isNavigationRequest()&&r.url().startsWith('http'))errors.push('Network request')});
  p.setDefaultTimeout(7500);
  const el=x=>p.locator('#'+x),click=x=>el(x).click(),txt=x=>el(x).innerText();
  const open=query=>p.goto(site+'?'+query,{timeout:27000});
  async function layout(){
    const stats=await p.evaluate(()=>{
      const buttons=[...document.querySelectorAll('header button,header .brand')].map(e=>e.getBoundingClientRect());
      const collision=buttons.some((a,i)=>buttons.slice(0,i).some(b=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom));
      return [document.documentElement.scrollWidth,document.querySelectorAll('[id]').length-new Set([...document.querySelectorAll('[id]')].map(e=>e.id)).size,
        [...document.querySelectorAll('h1')].filter(e=>e.offsetWidth).length,collision];
    });
    assert.deepEqual(stats,[width,0,1,false]);
  }
  await open('align=lesson');await layout();
  assert.equal(await p.locator('#lessonList button').count(),6);
  assert.match(await txt('lessonCompare'),/题 3[\s\S]+题 2/);
  await click('revealLessons');assert.match(await txt('lessonScore'),/5 \/ 6.*6 \/ 6/);
  assert.equal(await p.locator('.exerciseRow .isWrong').count(),1);
  for(const [i,t]of lesson.data().targets.entries()){
    await p.locator('#lessonList button').nth(i).click();
    await click('practiceQuestion');
    const q=lesson.data().questions[t];
    assert.equal(await txt('exercisePrompt'),q.question);
    const buttons=p.locator('#exerciseChoices button');
    await buttons.nth((q.correct+1)%4).click();assert.match(await txt('exerciseResponse'),/再想/);
    await buttons.nth(q.correct).click();assert.match(await txt('exerciseResponse'),/答对/);
    await click('closeExercise');assert(!await el('exerciseDialog').isVisible());
  }
  const [d]=await Promise.all([p.waitForEvent('download'),click('exportExercises')]);
  assert.deepEqual(JSON.parse(fs.readFileSync(await d.path(),'utf8')),lesson.packet(lesson.data()));
  await d.delete();await layout();await click('openOmission');
  assert.equal(await el('omissionTopic').inputValue(),'T14');
  assert.match(await txt('carefulAdvice'),/第 3 句/);await click('omitReference');
  assert.match(await txt('carefulAdvice'),/不突出/);assert.match(await txt('standardAdvice'),/第 10 句/);
  assert.match(await txt('omissionSource'),/右陪集/);assert.match(await txt('omissionFirst'),/左陪集/);
  assert.equal(await p.locator('#omissionOptions li').count(),11);
  await p.locator('#omissionList summary').click();await layout();
  await click('omitReference');assert.equal(await p.locator('#omissionOptions li').count(),12);
  await el('omissionItem').selectOption('1');assert.match(await txt('omissionExplain'),/放弃正确/);
  await el('omissionTopic').selectOption('T19');await el('omissionItem').selectOption('11');
  await click('omitReference');assert.match(await txt('omissionExplain'),/仍突出/);
  await p.locator('.courseReport summary').click();
  assert.match(await txt('guardReport'),/288.*3168/);
  assert.match(await txt('guardMatched'),/576.*230.*11/);
  const v=require('../evals/source_check/samples.json').rounds;
  assert.equal(await p.locator('#omissionTopic option').count(),48);
  assert.equal(await p.locator('#omissionTopic optgroup').count(),2);
  await el('omissionTopic').selectOption('V24');await layout();
  assert.match(await txt('omissionLabel'),/留出检验.*V24/);
  assert.equal(await txt('omissionText'),v[23].reviews[10]);
  await open('align=source&item=V01-1&drop=1');
  assert.match(await txt('omissionLabel'),/留出检验.*V01/);
  assert.equal(await txt('omissionText'),v[0].reviews[0]);
  assert.equal(await p.locator('#omissionOptions li').count(),11);
  await click('omitReference');await layout();
  await click('tryOwn');await layout();
  const g=db[13],i=3,q=g.reviews[i],lines=g.statements.filter((_,j)=>j!==g.targets[i]);
  await el('statements').fill(lines.join('\n'));await el('query').fill(q);
  await click('locate');assert.match(await txt('resultHeading'),/优先核对/);
  const order=()=>p.locator('#items .tag').allTextContents();
  const orig=await order();await el('cautious').check();
  assert.equal(await p.locator('#items .top').count(),0);
  assert.match(await txt('resultHeading'),/待核实/);assert.deepEqual(await order(),orig);
  await click('tryOmission');await click('tryOwn');assert.equal(await el('query').inputValue(),q);
  await el('choose').setInputFiles(fixture('record.json',[{id:'x',statement:'蓝色小球'},{id:'y',statement:'红色卡片'}]));
  await el('importStatus').getByText(/已读取 2 条陈述/).waitFor();
  await el('chooseReview').setInputFiles(fixture('assessment.json',[{claim:'x',reason:'红色卡片'},{claim:'z',reason:'红色卡片'}]));
  await el('reviews').waitFor();await click('locate');
  assert.equal(await txt('stateTag'),'编号直连');assert.equal(await txt('items .top .tag'),'1');
  await el('reviews').selectOption('1');await el('cautious').uncheck();await click('locate');
  assert.match(await txt('rankStatus'),/无法确认出处/);assert.equal(await p.locator('#items .top').count(),0);
  await click('clear');assert.equal(await el('statements').inputValue(),'');
  await open('align=source&item=T14-4&drop=1');
  assert.match(await txt('candidateCount'),/11/);await layout();
  await click('courseTab');assert(await el('exerciseView').isVisible());
  await open('trial=1&align=source');assert(await el('task').isVisible());assert(!await el('course').isVisible());
  assert.deepEqual(errors,[]);await c.close();
  console.log(width+' x '+height+' six exercises, source toggles, ID precedence, without-source behavior and export OK');
}
(async()=>{
 const b=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 try{for(const [w,h]of [[1366,768],[768,1024],[390,844],[320,620]])await test(b,w,h);}
 finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
