/* Desktop shell: navigation on the left, one focused workspace at a time. */
(() => {
  'use strict';
  const page=document.querySelector('.page,.research-page,.classroom-page');if(!page)return;
  const home=location.pathname==='/',research=location.pathname==='/research-workbench'||location.pathname==='/canvas-setup';
  document.body.classList.add('desktop-shell');
  const node=(tag,text,parent)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(parent)parent.append(e);return e;};
  function showNotes(id){
    const box=document.getElementById('notes');if(!box)return;
    if(id)window.dispatchEvent(new CustomEvent('mathpath-note-source',{detail:{kind:'history',id}}));
    else window.dispatchEvent(new CustomEvent('mathpath-note-source',{detail:{kind:'current'}}));
    let d=document.getElementById('context-note-dialog');if(!d){d=node('dialog',undefined,document.body);d.id='context-note-dialog';d.className='context-note-dialog';const close=node('button','关闭',d);close.type='button';close.className='text-button';close.onclick=()=>d.close();d.append(box);}d.showModal();
  }
  let searchDialog,searchVersion=0;
  function openSearch(){
    if(!searchDialog){
      searchDialog=node('dialog',undefined,document.body);searchDialog.className='local-search-dialog';searchDialog.id='local-search-dialog';
      const head=node('div',undefined,searchDialog);head.className='appearance-head';node('h2','搜索已学与研究内容',head);const close=node('button','关闭',head);close.type='button';close.onclick=()=>searchDialog.close();
      const f=node('form',undefined,searchDialog);const input=node('input',undefined,f);input.type='search';input.maxLength=200;input.placeholder='输入定理、关键词或研究问题';input.setAttribute('aria-label','搜索关键词');const submit=node('button','搜索',f);submit.type='submit';
      const status=node('p','只搜索保存在本机的内容，不调用模型。',searchDialog);status.setAttribute('role','status');const results=node('div',undefined,searchDialog);results.className='local-search-results';
      f.onsubmit=async e=>{e.preventDefault();const q=input.value.trim(),token=++searchVersion;if(!q){results.replaceChildren();return;}submit.disabled=true;status.textContent='正在搜索…';try{const r=await fetch('/library/search?q='+encodeURIComponent(q),{cache:'no-store'});const data=await r.json();if(!r.ok)throw Error('搜索未完成，请重试。');if(token!==searchVersion)return;results.replaceChildren();status.textContent=`${data.items.length} 条匹配`+(data.truncated?' · 请缩小关键词范围':'')+(data.warnings.length?' · '+data.warnings.join('；'):'');for(const item of data.items){const article=node('article',undefined,results);const a=node('a',item.title,article);a.href=item.url;a.setAttribute('data-original-content','');const kinds={note:'课程笔记',study:'学习记录',workspace:'工作区',theorem:'定理',paper:'研究材料',question:'研究问题',evidence:'研究证据'};node('small',kinds[item.kind]||item.kind,article);node('p',item.snippet,article).setAttribute('data-original-content','');if(home&&item.kind==='study')a.onclick=async e=>{e.preventDefault();await openHistory(item.id);setView('study');searchDialog.close();};}}catch(error){status.textContent=error.message;}finally{if(token===searchVersion)submit.disabled=false;}};
    }
    searchDialog.showModal();searchDialog.querySelector('input').focus();
  }
  // Reveal the destination before scrolling, including content hidden by a view.
  document.addEventListener('click',e=>{const a=e.target.closest?.('a[href^="#"]');if(!a)return;const hash=a.getAttribute('href');if(hash==='#notes'){e.preventDefault();showNotes();return;}if(hash.startsWith('#node:')&&home){const id=decodeURIComponent(hash.slice(6));if(typeof nodeById!=='undefined'&&nodeById.has(id)){e.preventDefault();setView('study');openLesson(id);}return;}const target=document.getElementById(decodeURIComponent(hash.slice(1)));if(!target)return;e.preventDefault();if(home){if(target.closest('.study-sections'))setView('review');else if(target.closest('#workspace'))setView('study');}if(research){const section=target.closest('.panel');if(section)window.MathPathResearchSection?.(section.id);}for(let p=target;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;history.replaceState(null,'',hash);target.scrollIntoView({block:'start',behavior:'smooth'});target.setAttribute('tabindex','-1');target.focus({preventScroll:true});});
  function revealResearchLink(){const id=location.hash.slice(1);if(!/^(theorem|paper|question|evidence)-[0-9a-f-]{36}$/.test(id))return;const target=document.getElementById(id);if(!target)return;window.MathPathResearchSection?.(id.startsWith('theorem-')?'memory':'paper-library');for(let p=target;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;target.querySelector('details')?.setAttribute('open','');target.scrollIntoView({block:'center'});target.classList.add('search-target');}
  window.addEventListener('mathpath-content-rendered',revealResearchLink);window.addEventListener('hashchange',revealResearchLink);
  const sidebar=node('aside',undefined,document.body);sidebar.className='desktop-sidebar';sidebar.id='desktop-sidebar';sidebar.setAttribute('aria-label','MathPath 导航');
  const top=node('div',undefined,sidebar);top.className='desktop-side-head';const brand=node('a','MathPath',top);brand.href='/';brand.className='desktop-brand';
  const toggle=node('button','◧',top);toggle.type='button';toggle.className='desktop-collapse';toggle.setAttribute('aria-label','收起侧栏');
  const reopen=node('button','◧',document.body);reopen.className='desktop-reopen';reopen.type='button';reopen.setAttribute('aria-label','展开侧栏');reopen.hidden=true;
  function collapse(on){document.body.classList.toggle('sidebar-collapsed',on);sidebar.hidden=on;reopen.hidden=!on;if(!on)toggle.focus();else reopen.focus();}
  toggle.onclick=()=>collapse(true);reopen.onclick=()=>collapse(false);
  const nav=node('nav',undefined,sidebar);nav.className='desktop-navigation';const buttons=new Map();
  function action(label,fn){const b=node('button',label,nav);b.type='button';b.onclick=fn;return b;}
  const header=document.querySelector('.app-bar,.classroom-header');
  let mode='start',requested=false;
  function setView(view){if(typeof activeLessonId!=='undefined'&&activeLessonId&&typeof closeLesson==='function')closeLesson(false);mode=view;document.body.dataset.workspaceView=view;for(const [key,b]of buttons)b.setAttribute('aria-current',String(key===view));if(view==='start')document.getElementById('goal-input')?.focus();window.scrollTo({top:0});}
  if(home){
    buttons.set('start',action('新学习',()=>setView('start')));
    const composer=document.querySelector('.composer');
    if(composer){
      const opts=document.querySelector('.composer-options');const submit=document.getElementById('generate-button');
      const details=node('details',undefined,composer);details.className='desktop-generation-options';node('summary','生成选项',details);
      if(opts){details.append(opts);if(submit)document.getElementById('goal-form').append(submit);}
      const info=document.querySelector('.composer-notes');if(info){const d=node('details',undefined,composer);d.className='desktop-generation-options';node('summary','说明与来源',d);d.append(info);}
      const examples=document.querySelector('.example-tools');
      if(examples){
        const label=examples.querySelector('label');
        if(label)label.textContent='离线样例 · 无需配置模型';
        document.getElementById('goal-form').after(examples);
      }
      document.getElementById('generate-button')?.addEventListener('click',()=>{requested=true;});
      document.getElementById('example-button')?.addEventListener('click',()=>{requested=true;setView('study');});
      const title=document.getElementById('current-history-title');
      if(title)new MutationObserver(()=>{if(requested){requested=false;setView('study');}window.MathPathTree?.refresh();}).observe(title,{childList:true,characterData:true,subtree:true});
    }
    const lesson=document.getElementById('lesson-panel');if(lesson){document.body.append(lesson);const body=lesson.querySelector('.lesson-body'),controls=node('details',undefined,body);controls.className='reader-learning-tools';node('summary','先修与学习记录',controls);for(const id of ['lesson-context','lesson-prerequisites']){const part=document.getElementById(id);if(part)controls.append(part);}const mastery=lesson.querySelector('.mastery-section');if(mastery)controls.append(mastery);const content=document.getElementById('lesson-content');if(content)content.before(controls);}
    const studyTools=node('div',undefined,page);studyTools.className='desktop-study-tools';const library=document.getElementById('library-button');if(library){library.textContent='历史 / 项目';studyTools.append(library);}
    const back=node('button','学习地图',studyTools);back.type='button';back.onclick=()=>setView('study');
    const review=node('button','复习与练习',studyTools);review.type='button';review.onclick=()=>setView('review');
    const problems=document.getElementById('problems-button');if(problems)studyTools.append(problems);
    const notes=node('button','· Note',studyTools);notes.type='button';notes.className='context-note';notes.title='导出当前内容笔记';notes.onclick=()=>showNotes();
    const menu=document.getElementById('more-menu');if(menu)studyTools.append(menu);
    for(const [label,selector]of [['依赖图','.graph-card'],['建议学习路线','.learning-card']]){
      const b=node('button',label,studyTools);b.type='button';b.onclick=()=>{page.dataset.studyPanel=selector==='.graph-card'?'map':'path';};
    }
    page.dataset.studyPanel='map';const workspace=document.getElementById('workspace');if(workspace)workspace.before(studyTools);
    setView('start');
  }else{const a=node('a','新学习',nav);a.href='/';}
  // Keep the current study or research session intact behind the local workbench.
  const courseButton=action('原句复核',()=>{
    let dialog=document.getElementById('course-dialog');
    if(!dialog){
      dialog=node('dialog',undefined,document.body);
      dialog.id='course-dialog';dialog.setAttribute('aria-label','原句复核工作台');
      const head=node('div',undefined,dialog);head.className='course-frame-head';
      node('strong','原句复核',head);
      node('small','在本机运行 · 退出应用前请保存个人材料',head);
      const close=node('button','返回应用',head);
      close.id='course-close';close.type='button';close.onclick=()=>dialog.close();
      const frame=node('iframe',undefined,dialog);
      frame.id='course-frame';frame.title='原句复核与学习练习';
      frame.src='/static/review.html?align=lesson';
      dialog.onclose=()=>courseButton.focus();
    }
    dialog.showModal();
  });
  courseButton.id='course-workbench';
  const notebook=node('a','我的笔记',nav);notebook.href='/notes/library';
  const searchButton=action('搜索',()=>openSearch());searchButton.id='desktop-search-button';
  if(research){
    const sections=[['研究起点','start'],['研究问题','research-lab'],['读论文','paper-library'],['定理记忆','memory'],['近期方向','directions'],['连接 Canvas','pair-section']];
    function focus(id){document.body.dataset.researchSection=id;for(const [label,key]of sections){const e=document.getElementById(key);if(e)e.classList.toggle('desktop-section-active',key===id);}window.scrollTo({top:0});}
    const tabs=node('nav',undefined,page);tabs.className='desktop-content-tabs';tabs.setAttribute('aria-label','当前研究内容');page.prepend(tabs);for(const [label,id]of sections){const b=node('button',label,tabs);b.type='button';b.onclick=()=>{focus(id);history.replaceState(null,'','#'+id);};}window.MathPathResearchSection=focus;
    const picker=node('div',undefined,page);picker.className='desktop-project-picker';const project=node('label','当前问题背景',picker);const note=node('button','· Note',picker);note.type='button';note.className='context-note';note.onclick=async()=>{const id=document.getElementById('workspace')?.value;if(!id){window.MathPathAppearance?.open();return;}note.disabled=true;try{const r=await fetch('/research/lab/'+encodeURIComponent(id)+'/markdown',{cache:'no-store'});if(!r.ok)throw Error();const material=await r.text();showNotes();window.dispatchEvent(new CustomEvent('mathpath-note-preview',{detail:{source_kind:'text',source_text:material.slice(0,15000),source_title:document.getElementById('workspace').selectedOptions[0].textContent,note_type:'A'}}));}catch{note.textContent='打开失败，请重试';}finally{note.disabled=false;}};const ws=document.getElementById('workspace');if(ws){const old=ws.closest('label');project.append(ws);if(old&&!old.textContent.trim())old.remove();}page.prepend(picker);
    if(location.pathname==='/canvas-setup')picker.hidden=true;
    focus(location.hash.startsWith('#theorem-')?'memory':sections.some(([l,k])=>k===location.hash.slice(1))?location.hash.slice(1):location.pathname==='/canvas-setup'?'pair-section':'research-lab');
  }
  const bottom=node('div',undefined,sidebar);bottom.className='desktop-side-bottom';
  const preferences=node('button','设置',bottom);preferences.type='button';preferences.onclick=()=>window.MathPathAppearance?.open();
  const badge=node('small','MathPath · v0.6.18',bottom);
  if(header)header.classList.add('desktop-old-header');
  const lectures=document.querySelector('.lecture-library');if(lectures){const d=node('details',undefined,page);d.className='desktop-classroom-library';node('summary','我的课堂',d);d.append(lectures);page.prepend(d);}
  if(innerWidth<=600)collapse(true);
  matchMedia('(max-width: 600px)').addEventListener('change',event=>{if(event.matches)collapse(true);});
  function revealAnchor(){const hash=location.hash;if(!hash||hash==='#notes')return;const target=document.getElementById(decodeURIComponent(hash.slice(1)));if(!target)return;if(home&&target.closest('.study-sections'))setView('review');for(let p=target;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;target.scrollIntoView({block:'start'});}
  window.MathPathShell={setView,showNotes,revealAnchor};
  if(home){const lesson=document.getElementById('lesson-content');if(lesson){const tools=node('div',undefined,lesson);tools.className='lesson-document-tools';const b=node('button','重新生成学习卡（调用模型）',tools);b.type='button';b.className='text-button';b.onclick=()=>{if(typeof activeLessonId!=='undefined'&&activeLessonId)requestLesson(activeLessonId);};node('small','已有内容保留原文；重新生成会使用当前数学模型。',tools);}}
  if(location.hash==='#notes')showNotes();

  if(home&&new URLSearchParams(location.search).get('model_settings')==='1')document.getElementById('model-settings-button')?.click();
})();
