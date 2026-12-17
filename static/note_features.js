(() => {
  "use strict";
  const box=document.createElement("section");box.className="note-export-box";box.id="notes";
  // Styles live in theme.css (.note-export-box) so the box follows each page's theme.
  box.innerHTML=`<h2>保存对应笔记（可选）</h2><label><input id="note-enabled" type="checkbox">生成并保存笔记；不勾选时不调用笔记模型、不写入笔记目录</label>
  <p class="note-detail">AI 会自行维护定理记忆。这里的勾选只控制导出的学习笔记；生成笔记会使用当前数学模型，选中的内容与分类目录名会随请求发送。</p>
  <div class="note-row"><label>笔记类型<select id="note-type"><option value="A">Type A · 系统学习（结论在前，证明附录双链）</option><option value="B">Type B · 问题与答案</option><option value="C">Type C · 讲课笔记（含五项讲授要求）</option></select></label><label>内容 / 上课日期<input id="note-date" type="date"></label><label>课程分类<select id="note-category"><option value="auto">AI 按内容分类</option></select></label></div>
  <label>本次笔记的材料<select id="note-source"><option value="current">当前内容</option><option value="text">粘贴数学内容</option></select></label><label id="note-manual" hidden>要整理的材料<textarea id="note-text" rows="5" maxlength="15000" placeholder="粘贴一段定义、定理、推导或问题与答案"></textarea></label>
  <details><summary>保存位置与格式</summary><label>笔记根目录<input id="note-directory" maxlength="1000"></label><button id="note-pick" class="tool-button" type="button">选择文件夹…</button><label>同步目录（可留空）<input id="note-mirror" maxlength="1000"></label><button id="note-pick-mirror" class="tool-button" type="button">选择同步文件夹…</button><button id="note-save-settings" class="secondary-button" type="button">保存目录设置</button>
  <p class="note-detail">A/B 保存到课程分类目录，C 保存到“Type C 讲课笔记/课程”。每份用“日期_主题”新建，TeX/PDF 同名，保留旧笔记；不会追加到总笔记。</p><label><input id="note-pdf" type="checkbox" checked>同时编译 PDF（需要本机 XeLaTeX / TeX Live；缺少时保留 Markdown 与 TeX）</label><label><input id="note-sync" type="checkbox">同时同步到上面的目录并核对文件一致</label></details>
  <label><input id="note-auto" type="checkbox" checked>勾选生成笔记后，在下一次课堂解析完成或新内容生成时自动保存一份</label><div class="note-actions"><button id="note-generate" class="primary-button" type="button" disabled>生成并保存这份笔记</button><button id="note-new" class="secondary-button" type="button" disabled>重新整理为新笔记（另调用模型）</button></div><p id="note-status" role="status"></p><div id="note-files"></div>`;
  const main=document.querySelector("main");if(!main)return;(document.getElementById("classroom-export-slot")||document.getElementById("page-extensions")||main).append(box);
  const $=id=>box.querySelector("#"+id),state={current:null,history:null,config:null,lastKey:"",request:null,seen:new Set(),busy:false,queue:[]};
  // Both generating buttons call the model, so both follow the explicit opt-in checkbox.
  const syncButtons=()=>{const off=!$("note-enabled").checked||state.busy;$("note-generate").disabled=off;$("note-new").disabled=off;};
  const course=document.createElement('details');course.className='note-course-create';const cs=document.createElement('summary');cs.textContent='新建课程 / 主题';course.append(cs);const ci=document.createElement('input');ci.maxLength=160;ci.placeholder='例如：代数几何 2026 秋';ci.setAttribute('aria-label','课程或主题名称');course.append(ci);const cb=document.createElement('button');cb.type='button';cb.className='secondary-button';cb.textContent='创建课程文件夹';course.append(cb);$('note-category').closest('label').after(course);cb.onclick=async()=>{cb.disabled=true;try{const name=ci.value.trim();const v=await api('/notes/categories',{name});populate(v);$('note-category').value=name;course.open=false;ci.value='';message('课程文件夹已创建；同一课程的不同节会放在这里，尚未调用模型。');}catch(error){message(error.message);}finally{cb.disabled=false;}};
  const workspaceSelect=document.querySelector("select#workspace, select#research-workspace");
  const now=new Date();$("note-date").value=[now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
  const message=text=>{$("note-status").textContent=text;};
  async function api(path,body){const r=await fetch(path,{method:body?"POST":"GET",cache:"no-store",headers:body?{"Content-Type":"application/json",...(path==="/notes/generate"?(window.MathPathModels?.headers("study")||{}):{})}:{},...(body?{body:JSON.stringify(body)}:{})});const v=await r.json();if(!r.ok)throw Error(typeof v.detail==="string"?v.detail:"笔记选项或材料格式不合适，请检查后重试。");return v;}
  function populate(value){state.config=value;$("note-directory").value=value.directory;$("note-mirror").value=value.mirror_directory;$("note-sync").checked=Boolean(value.mirror_directory);const s=$("note-category"),previous=s.value;s.replaceChildren();for(const [label,id]of [["AI 按内容分类","auto"],...value.categories.map(x=>[x,x])]){const o=document.createElement("option");o.value=id;o.textContent=label;s.append(o);}if([...s.options].some(o=>o.value===previous))s.value=previous;message(value.latex_available?"保存目录已就绪，PDF 编译器可用。":"目录已就绪。本机未检测到 XeLaTeX，生成时可保留 Markdown 与 TeX。");}
  async function refreshSources(){const rows=await api("/notes/sources"),select=$("note-source");for(const [kind,records]of [["lecture",rows.lectures],["history",rows.histories]])for(const r of records){const o=document.createElement("option");o.value=kind+":"+r.id;o.textContent=(kind==="lecture"?"课堂 · ":"学习记录 · ")+r.title;select.append(o);}}
  function current(){if(state.current && (typeof currentHistory==="undefined" || state.history===(currentHistory?.id||null)))return state.current;if(typeof currentLecture!=="undefined"&&currentLecture?.id)return{source_kind:"lecture",source_id:currentLecture.id,source_title:currentLecture.filename};if(typeof currentHistory!=="undefined"&&currentHistory?.id)return{source_kind:"history",source_id:currentHistory.id,source_title:currentHistory.title};if(typeof graph!=="undefined"&&graph)return{source_kind:"text",source_text:JSON.stringify(graph),source_title:graph.nodes.find(n=>n.id===graph.target_id)?.label||"数学学习"};return null;}
  function options(){return{note_type:$("note-type").value,content_date:$("note-date").value,category:$("note-category").value,make_pdf:$("note-pdf").checked,sync:$("note-sync").checked,workspace_id:workspaceSelect?.value||null};}
  function lock(value){for(const id of ["note-type","note-date","note-category","note-directory","note-mirror","note-source","note-pdf","note-sync","note-pick","note-pick-mirror","note-save-settings","note-new"])$(id).disabled=value;}
  function source(){const v=$("note-source").value;if(v==="current")return current();if(v==="text")return{source_kind:"text",source_title:"手动选中的数学材料",source_text:$("note-text").value};const [kind,id]=v.split(":");return{source_kind:kind,source_id:id};}
  $("note-source").onchange=()=>{$("note-manual").hidden=$("note-source").value!=="text";};
  $("note-new").onclick=()=>{state.lastKey="";generate();};
  async function generate(override){
    if(!$("note-enabled").checked){message("未勾选，没有生成或保存笔记。");return;}
    const selected=override?.source_kind?override:source();if(!selected){message("请先打开课堂、学习记录或当前学习卡。");return;}
    if(state.busy)return;state.busy=true;lock(true);const selectedOptions=options();$("note-generate").disabled=true;message("正在整理并保存笔记；可能需要一些时间，请保留此页…");
    try{
      if(state.config && ($("note-directory").value!==state.config.directory || $("note-mirror").value!==state.config.mirror_directory)){
        state.config=await api("/notes/settings",{directory:$("note-directory").value,mirror_directory:$("note-mirror").value});state.lastKey="";
      }
      const payload={...selectedOptions,...selected,enabled:true,settings_revision:state.config?.revision||null};
      const key=JSON.stringify(payload);if(key!==state.lastKey){state.request=crypto.randomUUID();state.lastKey=key;}
      const r=await api("/notes/generate",{...payload,request_id:state.request});
      message(`${r.message} 分类：${r.category} · Type ${r.note_type}。${r.pdf.status==="completed"?`PDF 已生成 ${r.pdf.pages} 页，链接检查通过。`:r.pdf.message||"未请求 PDF。"}${r.sync.status==="completed"?" 同步文件哈希一致。":r.sync.message||""}`);
      const out=$("note-files");out.replaceChildren();for(const [format,path]of Object.entries(r.paths)){const p=document.createElement("p");p.textContent=path;out.append(p);const a=document.createElement("a");a.href=`/notes/files/${r.note_id}/${format}`;a.download="";a.textContent=`下载 ${format.toUpperCase()}`;out.append(a);}
    }catch(e){message(e.message+" 可重试同一请求，不会重复调用已完成的笔记生成。");}finally{state.busy=false;lock(false);syncButtons();if(state.queue.length && $("note-enabled").checked && $("note-auto").checked)generate(state.queue.shift());}
  }
  $("note-enabled").onchange=()=>{syncButtons();if(!$("note-enabled").checked){state.queue=[];message("已关闭后续笔记生成；AI 记忆仍会自动维护。"+(state.busy?"已发出的当前请求仍可能完成。":""));}};$("note-generate").onclick=()=>generate();
  for(const [button,target]of [["note-pick","note-directory"],["note-pick-mirror","note-mirror"]])$(button).onclick=async()=>{if(!window.pywebview?.api?.choose_notes_folder){message("当前在浏览器中，请在输入框粘贴文件夹路径；桌面程序内可以直接选择文件夹。");$(target).focus();return;}const path=await window.pywebview.api.choose_notes_folder();if(path)$(target).value=path;};
  $("note-save-settings").onclick=async()=>{try{populate(await api("/notes/settings",{directory:$("note-directory").value,mirror_directory:$("note-mirror").value}));state.lastKey="";}catch(e){message(e.message);}};
  window.addEventListener("mathpath-content-ready",e=>{state.current=e.detail;state.history=typeof currentHistory!=="undefined"?currentHistory?.id||null:null;const key=JSON.stringify(e.detail);if($("note-source").value==="current"&&$("note-enabled").checked&&$("note-auto").checked&&!state.seen.has(key)){const task={...options(),...e.detail};if(state.busy){if(state.queue.length<8){state.seen.add(key);state.queue.push(task);}else message("笔记队列已满，后续内容可手动选择保存。");return;}state.seen.add(key);generate(task);}});
  window.addEventListener("mathpath-note-preview",e=>{if(state.busy){message("当前保存请求仍在进行，请等它完成后再选择其他片段。");return;}state.current=e.detail;state.history=null;$("note-source").value="current";$("note-type").value=e.detail.note_type;$("note-enabled").checked=false;syncButtons();state.lastKey="";message("已选择材料："+e.detail.source_title+"。可先设置保存路径；勾选后才会调用模型生成并保存文件。");box.scrollIntoView({block:"nearest"});});
  window.addEventListener('mathpath-note-source',e=>{
    const {kind,id}=e.detail||{};const select=$("note-source");
    if(kind==='history'&&typeof id==='string'){
      const value='history:'+id;if(![...select.options].some(o=>o.value===value)){const o=document.createElement('option');o.value=value;o.textContent='所选学习记录';select.append(o);}select.value=value;
    }else select.value='current';
    $("note-enabled").checked=false;$("note-auto").checked=false;$("note-manual").hidden=true;syncButtons();message('已选择对应内容。勾选后点击生成，才会调用模型导出笔记。');
  });
  window.addEventListener("mathpath-folder-workspace",()=>{state.lastKey="";api("/notes/settings").then(populate).catch(e=>message(e.message));});
  api("/notes/settings").then(populate).catch(e=>message(e.message));refreshSources().catch(()=>{});
  if(location.hash==="#notes")box.scrollIntoView();
})();
