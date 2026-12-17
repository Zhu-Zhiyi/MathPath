"""Real WebView2 DOM/controller acceptance with synthetic media and a fake bridge."""
import argparse
import functools
import http.server
import json
from pathlib import Path
import shutil
import tempfile
import threading
import time
import webview

EXT=Path(__file__).resolve().parents[1]/'browser-extension'/'mathpath-canvas'


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--report',type=Path,required=True);args=parser.parse_args()
    result={}
    with tempfile.TemporaryDirectory(prefix='mathpath-sequence-dom-') as tmp:
        root=Path(tmp)
        for name in ['content.js','panel.css','reader.js','recording_metadata.js','direct_video.js','interface_text.js','accent.js']:shutil.copy2(EXT/name,root/name)
        script=(root/'content.js').read_text(encoding='utf-8').replace('location.pathname !== "/canvas-demo"','location.pathname !== "/fixture.html"')
        (root/'content.js').write_text(script,encoding='utf-8')
        vendor=root/'vendor/katex';vendor.mkdir(parents=True);shutil.copy2(EXT/'vendor/katex/katex.min.css',vendor/'katex.min.css')
        (root/'fixture.html').write_text('''<!doctype html><meta charset="utf-8"><title>课堂实录</title>
<style>header{height:70px}video{width:500px;height:300px;background:#ddd}.episode{display:block;width:300px;height:60px}</style>
<header><h1>代数</h1><span id="recorded">2026-11-11 08:00~08:50</span></header>
<video></video><button class="episode" data-index="0">第9周 - 周三 第1节<br>2026-11-11 08:00 东上院102</button><button class="episode" data-index="1">第9周 - 周三 第2节<br>2026-11-11 09:00 东上院102</button><button class="episode" data-index="2">第9周 - 周三 第3节<br>2026-11-11 10:00 东上院102</button>
<script>
window.__calls=[];window.__downloads=[];window.__errors=[];window.addEventListener('error',e=>__errors.push(e.message));
const video=document.querySelector('video');let source='http://127.0.0.1/fixture-0.mp4';let current=33;let paused=false;
Object.defineProperties(video,{duration:{get:()=>300},currentSrc:{get:()=>source},currentTime:{get:()=>current,set:v=>current=v},paused:{get:()=>paused}});video.pause=()=>paused=true;video.play=async()=>paused=false;
for(const b of document.querySelectorAll('.episode'))b.onclick=()=>{source='http://127.0.0.1/fixture-'+b.dataset.index+'.mp4';document.getElementById('recorded').textContent='2026-11-11 '+String(8+Number(b.dataset.index)).padStart(2,'0')+':00~'+String(8+Number(b.dataset.index)).padStart(2,'0')+':50';current=0;video.dispatchEvent(new Event('loadstart'));};
const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const r=attach.call(this,o);window.__root=r;return r;};
window.fetch=async url=>{__downloads.push(url);return new Response(new Uint8Array([0,0,0,24,102,116,121,112,105,115,111,109,0,0,0,0]),{status:200,headers:{'Content-Type':'video/mp4','Content-Length':'16'}});};
let serial=0,group=null;const jobs=new Map();let importing=null;
window.chrome={runtime:{getURL:p=>'/'+p,onMessage:{addListener:()=>{}},sendMessage:async m=>{
 if(m.kind==='clock')return {ok:true,primary:null};if(m.kind!=='bridge')return {ok:true};__calls.push(m);
 const id=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111';let data;
 switch(m.action){
 case 'lectures':case 'workspaces':data=[];break;
 case 'context':data={items:[]};break;
 case 'notesSettings':data={directory:'fixture',revision:'fixture'};break;
 case 'uiPreferences':data={language:'zh',theme:'light'};break;
 case 'modelProfiles':data={default:{model:'default'},profiles:[{id:'a'.repeat(32),name:'GPT',model:'gpt-synthetic'},{id:'b'.repeat(32),name:'DeepSeek',model:'deepseek-synthetic'}]};break;
 case 'videoSettings':data={configured:true};break;
 case 'videoBinding':data={lecture:null};break;
 case 'videoImport':importing={id:id(++serial),filename:m.body.filename,status:'uploaded',completed_chunks:0};data={import_id:importing.id};break;
 case 'videoChunk':data={offset:m.body.offset+atob(m.body.data).length};break;
 case 'videoFinish':jobs.set(importing.id,importing);data=importing;break;
 case 'videoJob':data=jobs.get(m.body.job_id);break;
 case 'sequenceCreate':group={id:id(99),...m.body,status:'ready',active_index:0};data=group;break;
 case 'sequenceAnalyze':data=group={...group,status:'analyzing'};break;
 case 'sequenceGet':data=group={...group,status:'failed',error:'Synthetic pause',entries:group.entries.map((e,i)=>({...e,status:i?'failed':'completed'}))};break;
 default:throw Error('Unexpected action '+m.action);
 }return {ok:true,data};
}}};
</script><script src="/recording_metadata.js"></script><script src="/direct_video.js"></script><script src="/interface_text.js"></script><script src="/accent.js"></script><script src="/reader.js"></script><script src="/content.js" onload="window.__ready=true"></script>''',encoding='utf-8')
        server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=tmp))
        threading.Thread(target=server.serve_forever,daemon=True).start()
        window=webview.create_window('MathPath consecutive-class fixture',f'http://127.0.0.1:{server.server_port}/fixture.html',width=1200,height=900,hidden=True)

        def wait(expression,seconds=15):
            deadline=time.monotonic()+seconds
            while time.monotonic()<deadline:
                if window.evaluate_js(expression):return
                time.sleep(.1)
            raise AssertionError('DOM condition failed: '+expression+' '+str(window.evaluate_js('__errors')))

        def inspect():
            try:
                wait('Boolean(window.__ready&&window.__root?.querySelector("link")?.sheet)')
                window.evaluate_js('__root.getElementById("launch").click()')
                wait('__root.getElementById("reader-generate-model").options.length===3')
                assert window.evaluate_js('__downloads.length')==0
                window.evaluate_js('''(() => {const r=__root;r.getElementById('reader-generate-model').value='a'.repeat(32);r.querySelector('.reader-start details').open=true;})()''')
                wait('__root.querySelectorAll(".reader-start details input").length===3')
                window.evaluate_js('''(() => {const r=__root;for(const c of r.querySelectorAll('.reader-start details input'))c.click();[...r.querySelectorAll('button')].find(b=>b.textContent==='按顺序连续解析').click();})()''')
                wait('__calls.some(c=>c.action==="sequenceAnalyze")')
                wait('document.getElementById("recorded").textContent.includes("08:00")')
                wait('__root.querySelector(".reader-group-status").textContent.includes("当前节失败")')
                snapshot=window.evaluate_js('({calls:__calls.filter(c=>["videoImport","sequenceCreate","sequenceAnalyze","videoAnalyze","generateNotes"].includes(c.action)),downloads:__downloads.length,restoredTime:document.querySelector("video").currentTime,paused:document.querySelector("video").paused,modelEnabled:!__root.getElementById("reader-generate-model").disabled,errors:__errors})')
                imports=[c for c in snapshot['calls'] if c['action']=='videoImport']
                assert [c['body']['filename'] for c in imports]==[f'2026-11-11_{i+8:02d}-00_代数.mp4' for i in range(3)],snapshot
                assert all(c.get('profile')=='a'*32 for c in imports),snapshot
                generated=[c for c in snapshot['calls'] if c['action']=='sequenceAnalyze']
                assert len(generated)==1 and generated[0]['profile']=='a'*32 and not generated[0]['body']['save_notes'],snapshot
                assert not any(c['action'] in ['videoAnalyze','generateNotes'] for c in snapshot['calls']),snapshot
                assert snapshot['downloads']==3 and snapshot['restoredTime']==33 and not snapshot['paused'] and snapshot['modelEnabled'] and not snapshot['errors'],snapshot
                result.update(status='ok',engine='WebView2',real_canvas=False,real_model_calls=0,checks=snapshot)
            except Exception as error:result.update(status='failed',error=str(error))
            finally:
                args.report.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8');window.destroy();server.shutdown()
        webview.start(inspect,gui='edgechromium',debug=False)
    print(json.dumps(result,ensure_ascii=False,indent=2));return 0 if result.get('status')=='ok' else 1


if __name__=='__main__':raise SystemExit(main())
