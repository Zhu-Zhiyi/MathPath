"""Optional Windows/WebView2 interaction regression; synthetic page, no account or model."""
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

PROJECT = Path(__file__).resolve().parents[1]
EXT = PROJECT / 'browser-extension' / 'mathpath-canvas'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--report', type=Path, required=True)
    args = parser.parse_args()
    results = {}
    with tempfile.TemporaryDirectory(prefix='mathpath-pointer-regression-') as tmp:
        root = Path(tmp)
        # Public assets only, served from a fresh fixture directory.
        for name in ['content.js', 'panel.css', 'reader.js', 'interface_text.js', 'accent.js']:
            shutil.copy2(EXT / name, root / name)
        vendor=root/'vendor/katex';vendor.mkdir(parents=True);shutil.copy2(EXT/'vendor/katex/katex.min.css',vendor/'katex.min.css')
        old_reader=(root/'reader.js').read_text(encoding='utf-8').replace('row.hidden=true;','').replace('row.hidden=false;','')
        (root/'baseline-reader.js').write_text(old_reader,encoding='utf-8')
        css = (root / 'panel.css').read_text(encoding='utf-8')
        (root / 'baseline.css').write_text(css.split('/* Shadow !important rules')[0], encoding='utf-8')
        content = (root / 'content.js').read_text(encoding='utf-8')
        start = content.index('  // Keep player-level bubble handlers')
        end = content.index('  root.innerHTML', start)
        (root / 'baseline.js').write_text(content[:start] + content[end:], encoding='utf-8')
        for kind in ['baseline', 'patched']:
            (root / (kind + '.html')).write_text('''<!doctype html><meta charset="utf-8"><title>MathPath interaction fixture</title>
<style>body{margin:0}#player{position:fixed;inset:0;background:#ddd}</style><button id="player">Synthetic player</button>
<script>
window.__playerClicks=0;window.__forbidden=0;window.__errors=[];window.addEventListener('error',e=>window.__errors.push(e.message));
document.addEventListener('click',e=>{if(e.target!==document.getElementById('player')){window.__playerClicks++;e.preventDefault();}});
const originalShadow=Element.prototype.attachShadow;
Element.prototype.attachShadow=function(o){const r=originalShadow.call(this,o);window.__root=r;return r;};
window.chrome={runtime:{getURL:p=>'/'+(p==='panel.css'?'CSS_FILE':p),onMessage:{addListener:()=>{}},sendMessage:async m=>{
 if(m.kind==='clock')return {ok:true,primary:null};
 if(m.kind==='bridge'){
  const data={lectures:[],workspaces:[],context:{},notesSettings:{directory:'synthetic',revision:'fixture'},uiPreferences:{language:'zh',theme:'light'},modelProfiles:{default:{model:'synthetic'},profiles:[]}};
  if(!Object.hasOwn(data,m.action)){window.__forbidden++;throw Error('unexpected synthetic action');}
  return {ok:true,data:data[m.action]};
 } return {ok:true};
}}};
</script><script src="/interface_text.js"></script><script src="/accent.js"></script><script src="/reader.js"></script>
<script>const createReader=MathPathReader.create;MathPathReader.create=(...args)=>window.__book=createReader(...args);</script>
<script src="/JS_FILE" onload="window.__ready=true"></script>'''.replace('src="/reader.js"','src="/baseline-reader.js"' if kind=='baseline' else 'src="/reader.js"').replace('CSS_FILE', 'baseline.css' if kind == 'baseline' else 'panel.css')
                              .replace('JS_FILE', 'baseline.js' if kind == 'baseline' else 'content.js'), encoding='utf-8')
        handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=tmp)
        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        origin = f'http://127.0.0.1:{server.server_port}'
        # content.js intentionally accepts HTTP only on /canvas-demo. Use fixture
        # aliases so the real content-script gate runs unchanged.
        windows = []
        for kind in ['baseline', 'patched']:
            script = (root / ('baseline.js' if kind == 'baseline' else 'content.js')).read_text(encoding='utf-8')
            # The route gate is tested elsewhere; fixture URLs are isolated here.
            script = script.replace('location.pathname !== "/canvas-demo"', '!["/baseline.html","/patched.html"].includes(location.pathname)')
            (root / ('baseline.js' if kind == 'baseline' else 'content.js')).write_text(script, encoding='utf-8')
            windows.append((kind, webview.create_window('MathPath ' + kind + ' control check', origin + '/' + kind + '.html', width=1100, height=850, hidden=True)))

        def inspect():
            try:
                for kind, window in windows:
                    deadline = time.monotonic() + 15
                    while not window.evaluate_js('Boolean(window.__ready && window.__root?.querySelector("link")?.sheet)'):
                        if time.monotonic() > deadline:
                            raise RuntimeError('fixture did not load: '+str(window.evaluate_js('({ready:window.__ready,root:!!window.__root,errors:window.__errors,protocol:location.protocol,hostname:location.hostname,pathname:location.pathname})')))
                        time.sleep(.1)
                    results[kind] = window.evaluate_js('''(() => {
                      const r=window.__root,h=r.host;
                      r.getElementById('launch').click();
                      const input=r.getElementById('note-enabled'),ir=input.getBoundingClientRect();
                      r.elementFromPoint(ir.x+ir.width/2,ir.y+ir.height/2)?.click();
                      const g=r.getElementById('generate-video'),rect=g.getBoundingClientRect();
                      const hit=r.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
                      const out={host_position:getComputedStyle(h).position,host_pointer:getComputedStyle(h).pointerEvents,
                        control_pointer:getComputedStyle(g).pointerEvents,button_hit:hit===g||g.contains(hit),
                        checkbox:input.checked,player_received_clicks:window.__playerClicks,button_rect:rect.toJSON(),hit_id:hit?.id||hit?.tagName,hit_html:hit?.outerHTML.slice(0,500),host_hit:hit===h,root_hit_list:r.elementsFromPoint(rect.x+rect.width/2,rect.y+rect.height/2).map(n=>n.id||n.tagName)};
                      h.hidden=true;out.hidden_host=getComputedStyle(h).display==='none';h.hidden=false;
                      r.getElementById('close').click();out.closed=r.getElementById('panel').hidden;
                      r.getElementById('launch').click();out.reopened=!r.getElementById('panel').hidden;
                      g.onclick=()=>window.__buttonIntent=true;g.click();out.button_handler=window.__buttonIntent===true;
                      window.__book.context({items:[{kind:'theorem',title:'Synthetic theorem',source_summary:'Fixture statement'}]});
                      out.theorem_visible=!r.querySelector('.reader-row').hidden&&r.querySelector('.reader-start').hidden;
                      window.__book.reset();out.reset_hides_empty_row=r.querySelector('.reader-row').hidden;
                      window.__book.context({items:[],clip_summary:{title:'Synthetic summary',overview:'Fixture overview'}});
                      out.summary_visible=!r.querySelector('.reader-row').hidden&&r.querySelector('.reader-start').hidden;
                      out.no_model_or_generation_requests=window.__forbidden===0;
                      return out;
                    })()''')
                baseline, fixed = results['baseline'], results['patched']
                assert baseline['host_position'] != 'fixed' and not baseline['checkbox'] and not baseline['hidden_host'], baseline
                assert fixed['host_position'] == 'fixed' and fixed['host_pointer'] == 'none' and fixed['control_pointer'] == 'auto', fixed
                assert all(fixed[k] for k in ['button_hit', 'checkbox', 'hidden_host', 'closed', 'reopened', 'button_handler', 'theorem_visible', 'reset_hides_empty_row', 'summary_visible', 'no_model_or_generation_requests']), fixed
                assert fixed['player_received_clicks'] == 0, fixed
                results.update(status='ok', real_model_calls=0, real_canvas=False, engine='WebView2', baseline_failure_reproduced=True)
            except Exception as error:
                results.update(status='failed', error=str(error))
            finally:
                args.report.write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding='utf-8')
                for _, window in windows:
                    window.destroy()
                server.shutdown()
        webview.start(inspect, gui='edgechromium', debug=False)
    print(json.dumps(results, ensure_ascii=False, indent=2))
    return 0 if results.get('status') == 'ok' else 1


if __name__ == '__main__':
    raise SystemExit(main())
