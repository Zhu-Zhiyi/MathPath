'use strict';
// Real v0.3 file -> local FastAPI database -> new browser page -> malformed reimport.
const assert = require('node:assert/strict');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {createInterface} = require('node:readline');
const {chromium} = require('playwright');

module.exports = async function checkLegacyLibrary(input) {
  const project=path.resolve(__dirname,'..');
  const python=process.env.MATHPATH_TEST_PYTHON ||
    path.join(project,'.venv',...(process.platform==='win32'?['Scripts','python.exe']:['bin','python']));
  const server=spawn(python,['-B',path.join(__dirname,'serve_ephemeral.py')],{
    cwd:project,windowsHide:true,stdio:['pipe','pipe','inherit']});
  let browser, timer;
  const lines=createInterface({input:server.stdout});
  const closed=once(server,'close');
  try {
    const [port]=await Promise.race([once(lines,'line'),closed.then(()=>{throw Error('Local test server stopped');}),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Local test server timed out')),20000);})]);
    clearTimeout(timer);
    assert.match(port,/^\d+$/);
    const base='http://127.0.0.1:'+port;
    browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
    const page=await browser.newPage({viewport:{width:390,height:844}});
    const created=[],errors=[];
    page.setDefaultTimeout(10000);
    page.on('pageerror',err=>errors.push(err.message));
    page.on('request',r=>{
      if(r.method()==='POST'&&r.url()===base+'/library/histories')created.push(r.postDataJSON().goal);
    });
    await page.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
    await page.goto(base+'/');
    // A fresh profile creates a starter history. Wait for it before validating the import.
    await page.waitForFunction(()=>libraryInitialized && libraryAvailable && currentHistory?.id && !historySwitching);
    const before=created.length;
    const posted=page.waitForResponse(r=>r.url()===base+'/library/histories'&&r.request().method()==='POST' &&
      r.request().postDataJSON().goal===input.draft);
    const file=page.locator('#import-file');
    await file.setInputFiles({name:'v03-workspace.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(input))});
    const response=await posted;
    assert(response.ok());
    const record=await response.json();
    assert.deepEqual(record.state.mastery.base,input.mastery.base);
    await page.waitForFunction(()=>[...knownIds].includes('base'));
    const snapshot=await page.evaluate(()=>({known:[...knownIds],goal:currentHistory.goal}));
    assert.deepEqual(snapshot.known,['base']);assert.equal(snapshot.goal,input.draft);
    assert.equal(created.length,before+1);
    await page.reload();
    await page.waitForFunction(()=>libraryInitialized&&[...knownIds].includes('base'));
    assert.equal(await page.evaluate(()=>currentHistory.goal),input.draft);
    for(const payload of ['{broken',JSON.stringify({...input,source:'unknown'}),JSON.stringify({...input,unexpected:true})]){
      await page.evaluate(()=>setGenerationError(''));
      await file.setInputFiles({name:'malformed.json',mimeType:'application/json',buffer:Buffer.from(payload)});
      await page.waitForFunction(()=>ui.generationError.textContent.includes('格式'));
      assert.deepEqual(await page.evaluate(()=>[...knownIds]),['base']);
      assert.equal(created.length,before+1);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS v0.3 file migration on current local library: persisted mastery, fresh reload and rejected malformed imports.');
  } finally {
    clearTimeout(timer);
    server.stdin.end('\n');
    lines.close();
    if(browser)await browser.close();
    await closed;
  }
};
