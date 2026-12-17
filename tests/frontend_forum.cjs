'use strict';
// Local examples only. The optional workbench check expects the isolated 'reading' trial.
// No browser test submits an online model request or sends feedback.
const {chromium}=require('playwright');
const path=require('node:path'), {pathToFileURL}=require('node:url'), assert=require('node:assert/strict');
const archive=require('../web/forum_examples.json');
const local=s=>pathToFileURL(path.resolve(__dirname,s)).href;
const widthChecks=async p=>{
  const over=await p.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,
    ...Array.from(document.querySelectorAll('.mp-forum,.mf-tab,.mf-result,.mf-pair article,.mf-seat,.mf-search'),
                 el=>el.scrollWidth-el.clientWidth)]);
  assert(Math.max(...over)<=1,JSON.stringify(over));
};
async function offline(b,width,height,source){
  const p=await b.newPage({viewport:{width,height},locale:'zh-CN'});
  p.setDefaultTimeout(6500);
  const errors=[],requests=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(!r.isNavigationRequest()&&/^https?:/.test(r.url()))requests.push(r.url());});
  const q=s=>p.locator(s),click=s=>q(s).click();
  const stage=k=>click('.mf-tab[data-stage="'+k+'"]');
  const url=new URL(source);url.searchParams.set('forum','1');url.searchParams.set('trial','1');
  await p.goto(url.href);
  assert(await q('#forumTask').isVisible());
  assert.equal(await q('#topic option').count(),archive.length);
  assert.equal(await q('.mf-seat').count(),4);
  await widthChecks(p);
  const checks=await p.evaluate(()=>{
    const all=[];
    for(const t of globalThis.MathPathForumExamples){
      for(const id of ['attempt_reply','explore_reply']){
        const post=t.posts[id];
        const res=globalThis.MathPathForum.search(t,post.data.quote,globalThis.MathPathRank,globalThis.MathPathClaimModel);
        all.push(res.exact&&res.items.some(x=>x.role===post.parents[0]&&x.text===post.data.quote));
      }
    }
    return all;
  });
  assert.equal(checks.length,2*archive.length);assert(checks.every(Boolean));
  for(const t of archive){
    await q('#topic').selectOption(t.id);
    assert.equal(await q('#forumProblem').innerText(),t.problem);
    assert.deepEqual(await q('.mf-model').allInnerTexts(),Object.values(t.roles).map(v=>v.provider==='gemini-cli'?'Gemini':'Codex'));
    await stage('start');await widthChecks(p);
    await stage('replies');
    for(const id of ['explore_reply','attempt_reply']){
      await click('.mf-choice[data-reply="'+id+'"]');
      const expected=t.posts[id];
      assert.equal(await q('.mf-source mark').textContent(),expected.data.quote);
      assert.equal(await q('.mf-source').textContent(),t.posts[expected.parents[0]].data.argument);
      await click('.mf-quote');assert(await q('.mf-source mark.mf-target').isVisible());
      await widthChecks(p);
    }
    await stage('merge');assert((await q('.mf-content').textContent()).includes(t.posts.merge.data.decision));
    await stage('review');await widthChecks(p);
    const review=await q('.mf-content').textContent();
    assert(review.includes(t.problem)&&review.includes(t.posts.merge.data.argument)&&!review.includes(t.posts.merge.data.decision));
    await click('.mf-go');
    assert((await q('.mf-result').count())>0,t.id+' default search');
    await widthChecks(p);
    await q('.mf-result').first().click();
    const hit=await q('.mf-target').textContent();
    assert(['attempt','explore'].some(k=>t.posts[k].data.argument.includes(hit)));
    if(t.id==='reading'){
      await q('.mf-query').fill('大家必须读同一本书吗？');
      await click('.mf-go');
      const both=await q('.mf-result').allTextContents();
      assert(both.some(x=>x.startsWith('主攻'))&&both.some(x=>x.startsWith('探索')));
      await q('.mf-who').selectOption('explore');
      assert.equal(await q('.mf-result').count(),0);
      await click('.mf-go');
      const subset=await q('.mf-result').allTextContents();
      assert(subset.length>0&&subset.every(x=>x.startsWith('探索')));
      await q('.mf-result').first().click();
      assert(t.posts.explore.data.argument.includes(await q('.mf-target').textContent()));
    }
    await widthChecks(p);
  }
  await q('.mf-query').fill('𧅄𧅅𧅆');await click('.mf-go');assert.equal(await q('.mf-result').count(),0);
  await click('#forumFeedback');
  await q('[name=outcome][value=part]').check();await q('#understand').selectOption('unknown');await q('#ease').selectOption('3');
  await q('#comment').fill('AUTOMATED TEST ONLY');
  await click('#response button[type=submit]');assert(await q('#receipt').isHidden());
  await q('.consent input').check();await click('#response button[type=submit]');
  const receipt=JSON.parse(await q('#copyText').inputValue());
  assert.equal(receipt.schema,'mathpath-forum-1');
  assert.deepEqual(receipt.actions,{quote:true,review:true,merge:true});
  assert(!JSON.stringify(receipt).includes('𧅄'));
  await click('#example');assert(await q('#lookup').isVisible());assert(await q('#forumPage').isHidden());
  await click('#feedbackLink');assert.equal(await q('#comment').inputValue(),'');assert(await q('#receipt').isHidden());
  await click('#forumNav');await click('#forumFeedback');
  assert.equal(await q('#comment').inputValue(),'AUTOMATED TEST ONLY');assert(!await q('.consent input').isChecked());
  await q('.consent input').check();await click('#response button[type=submit]');
  await click('#another');assert.equal(await q('#comment').inputValue(),'');assert(await q('#forumPage').isVisible());
  assert.equal(await q('#topic').inputValue(),archive[0].id);
  await click('#personal');assert(await q('#own').isVisible());
  await click('#forumNav');await widthChecks(p);
  await p.goto(local('../evals/feedback_review.html'));
  await q('#raw').fill([receipt,receipt,{...receipt,consent:false}].map(x=>JSON.stringify(x)).join('\n'));
  await click('#read');
  assert.match(await q('#report').innerText(),/论坛试用 1 份/);
  assert.equal(await q('#quotes blockquote').count(),1);
  await click('#reset');assert.equal(await q('#quotes blockquote').count(),0);
  await p.close();
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);console.log(width,height,'forum, roles, search, feedback OK');
}
async function workbench(b,base){
  assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(base));
  const p=await b.newPage({viewport:{width:1340,height:820},locale:'zh-CN'}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(6500);
  const submissions=[];
  await p.route('**/*',async r=>{
    const req=r.request();
    if(!req.url().startsWith(base+'/')){errors.push('unexpected remote request');return r.abort();}
    if(req.method()==='POST'&&req.url().endsWith('/rounds')){
      submissions.push(req.postDataJSON());
      return r.fulfill({status:409,json:{detail:'TEST STOP BEFORE MODEL'}});
    }
    return r.continue();
  });
  const q=s=>p.locator(s);
  await p.goto(base+'/research-workbench');
  await q('#workspace option').nth(1).waitFor({state:'attached'});
  await q('#workspace').selectOption({label:archive[0].title});
  await q('#round-history .mp-forum').first().waitFor();
  assert.equal(await q('#engine-choice').inputValue(),'quick');
  await q('#engine-choice').selectOption('forum');
  await q('#forum-controls small').filter({hasText:/不同模型/}).waitFor({state:'attached'});
  assert.equal(await q('#forum-controls select').count(),4);
  assert.equal(await q('#forum-controls textarea').count(),2);
  await q('#forum-controls textarea[data-role=attempt]').fill('验证任务传递');
  for(const [role,v] of Object.entries(archive[0].roles)){
    const s=q('#forum-controls select[data-role='+role+']');
    if(await s.locator('option[value="'+v.provider+'"]').count())await s.selectOption(v.provider);
  }
  const first=q('#round-history .mp-forum').first();
  await first.locator('.mf-tab[data-stage=replies]').click();
  await first.locator('.mf-quote').click();
  assert.equal(await first.locator('mark').innerText(),archive[0].posts.explore_reply.data.quote);
  await first.locator('.mf-query').fill('每人读过的书可以不同吗？');await first.locator('.mf-go').click();
  assert(await first.locator('.mf-result').count());
  await q('#round-problem').fill(archive[0].problem);
  await q('#round-form button[type=submit]').click();
  await q('#round-status').filter({hasText:'TEST STOP BEFORE MODEL'}).waitFor({state:'attached'});
  assert.equal(submissions.length,1);assert.equal(submissions[0].mode,'forum');
  assert.equal(submissions[0].focus.attempt,'验证任务传递');
  assert.equal(Object.keys(submissions[0].assignments).length,4);
  await q('#engine-choice').selectOption('team');
  assert(await q('#forum-controls').isHidden());
  assert.deepEqual(errors,[]);
  console.log('isolated workbench loaded real records, bound four seats and prepared a POST without sending it');
  await p.close();
}
(async()=>{
  const b=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  try{
    if(process.argv[2]==='--workbench')await workbench(b,process.argv[3]);
    else for(const [w,h] of [[1366,768],[1280,720],[390,844],[320,620]])await offline(b,w,h,process.argv[2]||local('../docs/index.html'));
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
