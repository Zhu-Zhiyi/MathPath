'use strict';
// Start through round_bridge.py, which verifies app inputs against the stored public prompt hashes.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
const fmt=require('../static/round_review.js');
const source=require('../evals/paired/responses.json').filter(r=>r.id==='B4v');
const base=process.argv[2];
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
async function run(browser,width,height){
  const p=await browser.newPage({viewport:{width,height},locale:'zh-CN',reducedMotion:'reduce'});
  p.setDefaultTimeout(8500);
  const errors=[],bad=[],hits=new Set();
  p.on('pageerror',e=>errors.push(e.message));
  p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+new URL(r.url()).pathname)});
  await p.route('**/*',r=>{
    const q=r.request();
    if(!q.url().startsWith(base+'/') || q.method()!=='GET'&&q.url().endsWith('/rounds')){
      bad.push('unexpected network or model request');return r.abort();
    }
    return r.continue();
  });
  async function download(loc){
    const [f]=await Promise.all([p.waitForEvent('download'),loc.click()]);
    const data=JSON.parse(fs.readFileSync(await f.path(),'utf8'));await f.delete();return data;
  }
  await p.goto(base+'/research-workbench',{waitUntil:'domcontentloaded'});
  const selectors=p.locator('#workspace');
  await selectors.locator('option').nth(2).waitFor({state:'attached'});
  const work=await selectors.locator('option').evaluateAll(options=>options.map(o=>o.value).filter(Boolean));
  assert.equal(work.length,2);
  for(const id of work){
    const loading=p.waitForResponse(r=>r.url()===base+'/research/lab/'+id);
    await selectors.selectOption(id);await loading;
    const box=p.locator('#round-history details.record').first();
    await box.locator('.review-transfer').waitFor();
    const exported=await download(box.getByText('下载本轮复核材料',{exact:true}));
    const row=source.find(r=>r.mode===exported.mode);
    assert.deepEqual(exported,fmt.excerpt(row));
    hits.add(row.mode);
    const open=box.getByText('逐条复核本轮推导',{exact:true});
    await open.click();
    const holder=p.locator('.round-dialog iframe');
    const frame=p.frameLocator('.round-dialog iframe');
    await frame.locator('#deskTitle').waitFor();
    assert.equal(await holder.getAttribute('src'),'/static/review.html?align=receive');
    const converted=fmt.unpack(exported);
    assert.equal(await frame.locator('#batchList > li').count(),converted.reviews.length);
    assert.equal(await frame.locator('#statements').inputValue(),converted.statements.join('\n'));
    assert.equal(await frame.locator('#assignmentMode').inputValue(),'independent');
    assert.equal(await frame.locator('body').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
    // A second message must not replace the round or unfinished work.
    await holder.evaluate(f=>f.contentWindow.postMessage({type:'mathpath.local-round',
      round:{schema:'mathpath-review-round-1',mode:'quick',argument:'甲。乙。',finding:'X',check:'Y'}},location.origin));
    const current=frame.locator('#batchList > li.current');
    await current.getByText(/^(换一句|指定原句)$/).click();
    await current.locator('.switchClaim select').selectOption('1');
    await current.getByText('固定所选原句并重算',{exact:true}).click();
    const result=await download(frame.locator('#saveMap'));
    assert.equal(result.pairs[0].statement,2);
    assert.equal(result.pairs[0].source,'manual');
    assert(!JSON.stringify(result).includes('特征多项式'));
    const progress=await download(frame.locator('#saveProgress'));
    assert.deepEqual(progress.statements,converted.statements);
    assert.deepEqual(progress.pins,[{review:1,statement:2}]);
    await p.locator('.round-dialog button').click();
    await p.locator('.round-dialog').waitFor({state:'detached'});
    assert(await open.evaluate(e=>e===document.activeElement));
    // Saved choices must not alter the source record.
    assert.deepEqual(await download(box.getByText('下载本轮复核材料',{exact:true})),exported);
  }
  assert.equal(hits.size,2);assert.deepEqual(bad,[]);assert.deepEqual(errors,[]);
  console.log(width+' x '+height+' quick and team app round to review page, save, restore focus and export OK');
  await p.close();
}
(async()=>{
 const b=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 try{for(const dims of [[1366,768],[390,844],[320,620]])await run(b,...dims);}
 finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});