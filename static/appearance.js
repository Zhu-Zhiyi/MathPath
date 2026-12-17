(() => {
  'use strict';
  const defaults={language:'zh',theme:'system',font:'sans',font_size:16,line_height:1.85,accent:'#6e56cf'};
  let saved={...defaults},current={...defaults},dialog,previousFocus;
  const fonts={sans:'"Segoe UI", "Microsoft YaHei UI", system-ui, sans-serif',serif:'"Noto Serif SC", SimSun, "Songti SC", Georgia, serif',mono:'"Cascadia Mono", Consolas, "Microsoft YaHei", monospace'};
  const text=globalThis.MathPathText?.watch(document.body,'zh');
  const t=s=>globalThis.MathPathText?.t(s,current.language)||s;
  function apply(value){
    current={...defaults,...value};const root=document.documentElement;
    globalThis.MathPathAccent?.apply(root,current.accent,current.theme);root.dataset.theme=current.theme;root.lang=current.language==='en'?'en':'zh-CN';root.dataset.language=current.language;
    root.style.setProperty('--reading-font',fonts[current.font]);root.style.setProperty('--reading-size',current.font_size+'px');root.style.setProperty('--reading-line',String(current.line_height));
    text?.set(current.language);window.dispatchEvent(new CustomEvent('mathpath-appearance',{detail:current}));
  }
  async function load(){try{const r=await fetch('/settings/appearance',{cache:'no-store'});if(!r.ok)throw Error();saved=await r.json();apply(saved);}catch{apply(defaults);}}
  const node=(tag,caption,parent)=>{const e=document.createElement(tag);if(caption!==undefined)e.textContent=caption;if(parent)parent.append(e);return e;};
  function build(){
    dialog=node('dialog',undefined,document.body);dialog.className='appearance-dialog';dialog.setAttribute('aria-labelledby','appearance-heading');
    const head=node('div',undefined,dialog);head.className='appearance-head';node('h2','设置',head).id='appearance-heading';const close=node('button','关闭',head);close.type='button';close.className='text-button';
    const workspaces=node('details',undefined,dialog);workspaces.className='settings-workspaces';node('summary','工作区',workspaces);
    node('p','选择一个本地文件夹作为工作区。notes 存放按课程归档的笔记，memory 共用学习与科研记忆；切换不会移动已有文件。',workspaces).className='appearance-description';
    const wf=node('form',undefined,workspaces);wf.id='settings-workspace-form';const row=node('label','工作区文件夹',wf),directory=node('input',undefined,row);directory.id='workspace-directory';directory.placeholder='选择或粘贴本地文件夹路径';directory.maxLength=1000;directory.required=true;
    const pick=node('button','选择文件夹…',wf);pick.type='button';pick.className='secondary-button';pick.onclick=async()=>{if(window.pywebview?.api?.choose_notes_folder){const path=await window.pywebview.api.choose_notes_folder();if(path)directory.value=path;}else{wsStatus.textContent='请粘贴本地文件夹路径；桌面版可直接选择文件夹。';directory.focus();}};
    const create=node('button','打开工作区',wf);create.type='submit';create.className='primary-button';const wsStatus=node('p',undefined,wf);wsStatus.setAttribute('role','status');const folders=node('div',undefined,workspaces);folders.className='workspace-folders';
    function workspaceValue(value){directory.value=value.directory||'';wsStatus.textContent=value.directory?'notes：'+value.notes_directory+'\n'+'memory：'+value.memory_directory:'尚未选择文件夹。已有笔记和记忆保留原位置。';folders.replaceChildren();for(const f of value.folders||[]){const b=node('button',f.name,folders);b.type='button';b.title=f.directory;b.onclick=()=>{directory.value=f.directory;wf.requestSubmit();};}}
    fetch('/settings/workspace',{cache:'no-store'}).then(r=>r.json()).then(workspaceValue).catch(()=>{});
    const legacy=node('button','返回原有资料位置',workspaces);legacy.type='button';legacy.className='text-button';legacy.onclick=()=>{directory.value='';directory.required=false;wf.requestSubmit();directory.required=true;};
    wf.onsubmit=async e=>{e.preventDefault();create.disabled=true;try{if(typeof flushHistory==='function')await flushHistory();const r=await fetch('/settings/workspace',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({directory:directory.value.trim()})});const value=await r.json();if(!r.ok)throw Error(typeof value.detail==='string'?value.detail:'工作区未能打开。');workspaceValue(value);window.dispatchEvent(new CustomEvent('mathpath-folder-workspace',{detail:value}));}catch(error){wsStatus.textContent=error.message;}finally{create.disabled=false;}};
    const tools=node('div',undefined,dialog);tools.className='settings-tools';const models=node('button','模型 / API 设置',tools);models.type='button';models.onclick=()=>{apply(saved);dialog.close();const b=document.getElementById('model-settings-button');if(b)b.click();else location.href='/?model_settings=1';};const plugin=node('a','Chrome 插件连接',tools);plugin.id='settings-chrome-guide';plugin.href='/canvas-setup#pair-section';const classroom=node('a','课堂视频',tools);classroom.href='/classroom';const help=node('a','使用说明',tools);help.href='/static/help.html';
    node('p','请选择一个预设主题，也可以调整字体与阅读大小。',dialog).className='appearance-description';
    const form=node('form',undefined,dialog);form.id='appearance-form';const fields={};
    for(const [name,label,options]of [
      ['language','语言',[['zh','中文'],['en','英文'],['dual','双语']]],
      ['theme','主题',[['system','跟随系统'],['light','浅色'],['dark','深色'],['paper','暖纸'],['navy','深蓝']]],
      ['font','字体',[['sans','无衬线'],['serif','宋体 / 衬线'],['mono','等宽']]],
      ['font_size','字号',Array.from({length:9},(_,i)=>[String(14+i),String(14+i)+' px'])],
      ['line_height','行距',[['1.5','1.5'],['1.65','1.65'],['1.85','1.85'],['2','2'],['2.2','2.2']]]
    ]){const row=node('label',label,form);row.className='appearance-field';const select=node('select',undefined,row);select.name=name;select.id='appearance-'+name;fields[name]=select;for(const [v,label]of options){const o=node('option',label,select);o.value=v;}}
    const accentRow=node('label','强调色',form);accentRow.className='appearance-field';const accent=node('input',undefined,accentRow);accent.type='color';accent.id='appearance-accent';accent.name='accent';fields.accent=accent;
    const swatches=node('div',undefined,form);swatches.className='accent-swatches';for(const [name,color]of [['紫罗兰','#6e56cf'],['海蓝','#2463b5'],['松绿','#147768'],['琥珀','#9a5b10'],['玫瑰','#b73d65'],['石墨','#50505b']]){const b=node('button',name,swatches);b.type='button';b.style.setProperty('--swatch',color);b.onclick=()=>{accent.value=color;apply(values());};}
    const preview=node('section',undefined,form);preview.className='appearance-preview';node('span','预览',preview).className='eyebrow';node('h3','定义 · 线性映射的核',preview);node('span','· Note',preview).className='recent-note';node('p','正文居中阅读，公式保留原样。',preview);node('p','ker T = {v ∈ V : T(v) = 0}',preview).className='appearance-formula';
    node('p','只影响界面及之后生成的内容；已有笔记保留原文。',form).className='appearance-description';
    const status=node('p',undefined,form);status.setAttribute('role','status');const buttons=node('div',undefined,form);buttons.className='appearance-actions';
    const reset=node('button','恢复默认',buttons);reset.type='button';reset.className='secondary-button';const submit=node('button','保存设置',buttons);submit.type='submit';submit.className='primary-button';
    function fill(v){v={...defaults,...v};for(const [k,e]of Object.entries(fields))e.value=String(v[k]);}
    function values(){const v=Object.fromEntries(Object.entries(fields).map(([k,e])=>[k,e.value]));v.font_size=Number(v.font_size);v.line_height=Number(v.line_height);return v;}
    const cancel=()=>{apply(saved);dialog.close();previousFocus?.focus();};close.onclick=cancel;
    dialog.addEventListener('cancel',e=>{e.preventDefault();cancel();});
    form.onchange=()=>apply(values());accent.oninput=()=>apply(values());reset.onclick=()=>{fill(defaults);apply(defaults);};
    form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;status.textContent='';try{const r=await fetch('/settings/appearance',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values())});const v=await r.json();if(!r.ok)throw Error(typeof v.detail==='string'?v.detail:'设置未保存');saved=v;apply(saved);status.textContent=t('设置已保存');}catch(e){status.textContent=e.message;}finally{submit.disabled=false;}};
    dialog.fill=()=>{fill(saved);status.textContent='';};
  }
  function open(){if(!dialog)build();previousFocus=document.activeElement;dialog.fill();dialog.showModal();text?.set(current.language);dialog.querySelector('select').focus();}
  window.MathPathAppearance={open,apply,get:()=>({...current})};
  globalThis.MathPathAccent?.watch(document.body);
  load().then(()=>{if(new URLSearchParams(location.search).get('preferences')==='1')open();});
})();
