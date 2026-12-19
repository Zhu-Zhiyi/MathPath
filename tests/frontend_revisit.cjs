'use strict';
// Start with step_bridge.py. All records live in a fresh temporary library.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const site=process.argv[2];
assert.match(site,/^http:\/\/127\.0\.0\.1:\d+$/);
const errors=[],paths=[];
async function page(b,width=1360){
  const p=await b.newPage({viewport:{width,height:900},locale:'zh-CN',reducedMotion:'reduce'});
  p.setDefaultTimeout(9500);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('response',r=>{if(r.status()>=400)errors.push([new URL(r.url()).pathname,r.status()])});
  await p.route('**/*',route=>{
    const req=route.request(),s=req.url(),url=new URL(s);
    if(url.origin!==site||/\/(analyze|chat|rounds|questions|recordings|login|generate|ask)$/.test(url.pathname)){
      errors.push('Unexpected external or generation request');return route.abort();
    }
    if(!url.pathname.startsWith('/static/'))paths.push(req.method()+' '+url.pathname+url.search);
    return route.continue();
  });
  return p;
}
async function sources(b,width){
  const p=await page(b,width);
  await p.goto(site+'/research-workbench');
  const ws=p.locator('#workspace');
  await ws.locator('option').nth(2).waitFor({state:'attached'});
  const ids=await ws.locator('option').evaluateAll(es=>es.map(e=>e.value).filter(Boolean));
  assert.equal(ids.length,2);
  const enabled=p.locator('#trace-steps');
  await p.locator('#engine-choice').selectOption('team');
  assert(await enabled.isChecked());assert(await enabled.isVisible());
  await p.locator('#engine-choice').selectOption('quick');
  assert(!await enabled.isVisible());
  let seen=0;
  for(const id of ids){
    const next=p.waitForResponse(r=>r.url()===site+'/research/lab/'+id);
    await ws.selectOption(id);
    const record=(await (await next).json()).rounds[0];
    const row=p.locator('#round-history details.record').first();
    await row.locator('.review-transfer').waitFor();
    const panel=row.locator('.step-evidence');
    if(!record.trace){await panel.waitFor({state:'detached'});continue;}
    seen++;
    await panel.locator('summary').click();
    const buttons=panel.locator('.step-picker button');
    assert.equal(await buttons.count(),5);
    for(const item of record.trace.items){
      await buttons.nth(item.step-1).click();
      const expected=item.refs.map(ref=>{
        const role=ref[0]==='P'?'attempt':'explore';
        const rows=require('../static/round_review.js').split(record.roles[role].argument);
        return rows[Number(ref.slice(1))-1];
      });
      assert.deepEqual(await panel.locator('blockquote p').allTextContents(),expected);
      assert.equal(await panel.locator('button[aria-pressed=true]').getAttribute('value'),String(item.step));
    }
    await row.getByText('逐条复核本轮推导',{exact:true}).click();
    const frame=p.frameLocator('.round-dialog iframe');
    await frame.locator('#deskOrigin').waitFor();
    assert.match(await frame.locator('#deskOrigin').innerText(),/分步定位/);
    assert.equal(await frame.locator('#batchList > li').first().getAttribute('data-source'),'unlinked');
    await p.locator('.round-dialog button').click();
    await p.locator('.round-dialog').waitFor({state:'detached'});
  }
  assert.equal(seen,1);
  await p.close();
  console.log('All five sets of references and round transfer checked at '+width+'px.');
}
async function learning(b){
  const p=await page(b);
  const e=s=>p.locator(s);
  await p.goto(site+'/');
  await e('#example-select option[value="rank_nullity"]').waitFor({state:'attached'});
  assert(await e('#example-select').isVisible());
  await e('#example-select').selectOption('rank_nullity');
  await e('#example-button').click();
  await p.waitForFunction(()=>document.getElementById('current-history-title').innerText.includes('秩'));
  async function card(q){
    await q.locator('#list-view-button').click();
    const nodes=q.locator('.node-browser-button:visible');
    await nodes.nth(5).waitFor();
    assert.equal(await nodes.count(),6);
    assert.match((await nodes.allTextContents()).join(' '),/求核/);
    await nodes.filter({hasText:/识别线性映射/}).first().click();
    await q.locator('#exercise-options input').nth(2).waitFor({state:'attached'});
    assert.match(await q.locator('#exercise-form').innerText(),/第三列/);
  }
  await card(p);
  const note='第三列给出了第三个标准基向量的像。';
  await e('#exercise-options input').nth(2).check();
  await e('#exercise-submit').click();
  await e('#exercise-feedback').waitFor();
  assert.match(await e('#exercise-feedback').innerText(),/与本卡参考答案一致/);
  const committed=p.waitForResponse(r=>r.request().method()==='PATCH'&&
    r.url().includes('/library/histories/') && (r.request().postData()||'').includes(note));
  await e('#lesson-notes').fill(note);
  assert((await committed).ok());
  await p.waitForFunction(()=>document.getElementById('history-save-status').textContent.includes('已保存'));
  await e('#lesson-close').click();
  await p.close();
  // The second page uses a separate browser context with no shared browser storage.
  const q=await page(b);
  await q.goto(site+'/');
  await q.locator('#recent-studies-toggle').click();
  await q.locator('aside button:visible').filter({hasText:/秩.*零度/}).first().click();
  await card(q);
  await q.waitForFunction(s=>document.getElementById('lesson-notes').value===s,note);
  await q.getByText(/保存 1 次记录.*独立完成 1 次/).first().waitFor({state:'attached'});
  assert(paths.includes('GET /example?example_id=rank_nullity'));
  assert(paths.includes('POST /study/feedback'));
  await q.close();
  console.log('Visible offline sample, 6 concepts, checked answer, persisted note and attempt in a fresh context.');
}
(async()=>{
  const b=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  try{
    for(const w of [1360,390])await sources(b,w);
    await learning(b);
    assert.deepEqual(errors,[]);
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
