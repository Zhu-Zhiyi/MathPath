'use strict';
// Exercise the protected source, editable targets and matched-output export without sending texts anywhere.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const url=process.argv[2]||pathToFileURL(path.resolve(__dirname,'../docs/index.html')).href;
const docs=['点 3 和 18 的圆周距离为 15，连红边。','点 8 和 18 的圆周距离为 10，连蓝边。',
  '点 8 和 13 的圆周距离为 5，连蓝边。','点 3 和 13 的圆周距离为 10，连蓝边。'];
const reasons=['3 与 18 的差是 15 还是 10？需要检查有没有蓝边。','点 3 和 18 的差是不是决定红边？',
  '请核对点 8 和 18 的距离是否真的是 10。','需要确认 13 和 8 是否隔 5 格。'];
async function run(browser,width,height) {
  const context=await browser.newContext({viewport:{width,height},offline:url.startsWith('file:'),reducedMotion:'reduce'});
  const p=await context.newPage(),errors=[],network=[];
  p.setDefaultTimeout(8000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',q=>{if(!q.isNavigationRequest()&&q.url().startsWith('http'))network.push(q.url());});
  const el=q=>p.locator(q),click=q=>el(q).click(),text=q=>el(q).innerText();
  const visible=el('#batchList li:visible'), entries=el('#batchList li');
  const layout=async()=>assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
  const read=async()=>{
    const [file]=await Promise.all([p.waitForEvent('download'),click('#saveMap')]);
    const contents=fs.readFileSync(await file.path(),'utf8');
    await file.delete();assert(!contents.includes('圆周')&&!contents.includes('请核对'));
    return JSON.parse(contents);
  };
  await p.goto(url+'?align=1');await click('#toBatch');
  await el('#statements').fill(docs.join('\n'));await el('#batchReasons').fill(reasons.join('\n'));
  await el('#confirmBatch').check();await click('#assign');
  await layout();
  assert.equal(await visible.count(),4);
  const choose=k=>click('#batchFilters [data-view="'+k+'"]');
  await choose('extra');assert.equal(await visible.count(),1);
  assert.match(await visible.innerText(),/意见 4.*第 3 句/);
  await choose('compare');assert.equal(await visible.count(),2);
  assert.match(await text('#batchSummary'),/2 处.*1 处/);
  const card=entries.nth(3);
  assert.equal(await card.locator('.comparePair p').count(),2);
  assert.deepEqual(await card.locator('.comparePair p').allInnerTexts(),docs.slice(2));
  const initial=await read();
  assert.deepEqual(initial.pairs.map(t=>t.statement),[4,1,2,3]);
  assert.equal(initial.pairs[3].alternative,4);assert.equal(initial.pairs[3].flag,'method_disagreement');
  assert.equal(initial.pairs[0].flag,'changed');
  if(process.env.MP_TRIAGE_SHOTS) {
    await el('#batchFilters').scrollIntoViewIfNeeded();
    await p.evaluate(()=>document.getElementById('batchFilters').scrollIntoView({block:'start'}));
    await p.screenshot({path:path.join(process.env.MP_TRIAGE_SHOTS,'filters-'+width+'.png')});
  }
  await card.getByText('固定第 4 句',{exact:true}).press('Enter');await layout();
  assert.match(await card.innerText(),/已手动固定/);
  const after=await read();
  assert.equal(after.pairs[3].statement,4);assert.equal(after.pairs[3].source,'manual');
  assert.equal(after.pairs[3].flag,null);assert(!('alternative' in after.pairs[3]));
  assert.deepEqual(new Set(after.pairs.map(t=>t.statement)),new Set([1,2,3,4]));
  await choose('locked');assert.equal(await visible.count(),1);
  await card.getByText('解除固定',{exact:true}).click();
  assert.deepEqual(await read(),initial);assert.equal(await visible.count(),4);
  await choose('checks');assert.equal(await visible.count(),2);
  await card.getByText('固定第 3 句',{exact:true}).click();await click('#releaseAll');
  assert.deepEqual(await read(),initial);
  await el('#batchReasons').fill(reasons.slice(0,3).join('\n'));
  for(const key of ['batchSummary','batchFilters','saveMap'])assert(!await el('#'+key).isVisible());
  assert.equal(await entries.count(),0);
  await el('#batchReasons').fill('甲\n乙\n丙\n丁');await el('#confirmBatch').check();await click('#assign');
  await layout();assert.match(await text('#batchList'),/同分/);
  await click('#clear');assert.equal(await entries.count(),0);
  assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
  await context.close();
  console.log(width+' × '+height+' comparison, filtering, switching, undo and full export OK');
}
(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  try{for(const [w,h]of [[1366,768],[768,1024],[390,844],[320,620]])await run(browser,w,h);}
  finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
