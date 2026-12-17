/* Progressive sidebar index. Listing/opening an index never generates content. */
(() => {
  'use strict';
  const nav=document.querySelector('.desktop-navigation');if(!nav)return;
  const home=location.pathname==='/',research=['/research-workbench','/canvas-setup'].includes(location.pathname);
  const node=(tag,text,parent)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(parent)parent.append(e);return e;};
  const query=new URLSearchParams(location.search),expandedStudies=new Set(),expandedWorkspaces=new Set(),studyRows=new Map(),workspaceRows=new Map();
  let records=[],lectures=[],sequences=[],workspaces=[],refreshVersion=0,selectionVersion=0,loadingHistory=false,nextStudy=null;
  const lectureRows=new Map();
  const sequenceRows=new Map();
  async function api(path){const r=await fetch(path,{cache:'no-store'});if(!r.ok)throw Error('目录暂时无法读取，请重试。');return r.json();}
  function section(label,id){
    const box=node('section');box.className='sidebar-tree-section';nav.insertBefore(box,document.getElementById('desktop-search-button'));
    const b=node('button',undefined,box);b.className='sidebar-tree-heading';b.type='button';b.id=id+'-toggle';b.setAttribute('aria-expanded','false');b.setAttribute('aria-controls',id+'-items');
    const arrow=node('span','›',b);arrow.className='tree-arrow';arrow.setAttribute('aria-hidden','true');node('span',label,b);
    const list=node('div',undefined,box);list.id=id+'-items';list.className='sidebar-tree-items';list.hidden=true;
    const set=open=>{list.hidden=!open;b.setAttribute('aria-expanded',String(open));};b.onclick=()=>{set(list.hidden);if(!list.hidden)refresh();};return {box,b,list,set};
  }
  const recent=section('最近学习','recent-studies'),projects=section('科研','research-workspaces');
  const raw=(tag,text,parent)=>{const e=node(tag,text,parent);e.setAttribute('data-original-content','');return e;};
  function row(parent,title,id){
    const box=node('div',undefined,parent);box.className='sidebar-tree-record';box.dataset.record=id;
    const line=node('div',undefined,box);line.className='sidebar-tree-line';const arrow=node('button','›',line);arrow.type='button';arrow.className='tree-record-toggle';arrow.setAttribute('aria-label','展开目录：'+title);arrow.setAttribute('aria-expanded','false');
    const button=raw('button',title,line);button.type='button';button.className='tree-record-title';button.title=title;
    const items=node('div',undefined,box);items.className='sidebar-content-index';items.id='index-'+id;items.hidden=true;arrow.setAttribute('aria-controls',items.id);
    return {box,line,arrow,button,items};
  }
  function openRow(r,open){r.items.hidden=!open;r.arrow.setAttribute('aria-expanded',String(open));r.box.classList.toggle('is-expanded',open);}
  function orderedNodes(graph){
    // Stable topological order: prerequisites first, same order as the learning map.
    const layers=new Map(),rows=graph.nodes||[];
    const depth=id=>{if(layers.has(id))return layers.get(id);const n=rows.find(n=>n.id===id),deps=(n?.prerequisite_sets||[]).flat();const d=deps.length?1+Math.max(...deps.map(depth)):0;layers.set(id,d);return d;};
    return rows.map((n,i)=>({n,i,d:depth(n.id)})).sort((a,b)=>a.d-b.d||a.i-b.i).map(x=>x.n);
  }
  function currentHistoryId(){return home&&typeof currentHistory!=='undefined'?currentHistory?.id:null;}
  function activeNode(){return home&&typeof activeLessonId!=='undefined'?activeLessonId:null;}
  function highlight(){
    for(const [id,r]of studyRows){const current=id===currentHistoryId();r.button.setAttribute('aria-current',current?'page':'false');for(const b of r.items.querySelectorAll('[data-node]'))b.setAttribute('aria-current',current&&b.dataset.node===activeNode()?'location':'false');}
    for(const [id,r]of lectureRows)r.button.setAttribute('aria-current',location.pathname==='/classroom'&&new URLSearchParams(location.search).get('lecture')===id?'page':'false');
    for(const [id,r]of sequenceRows)r.button.setAttribute('aria-current',new URLSearchParams(location.search).get('sequence')===id?'page':'false');
    const current=research?document.getElementById('workspace')?.value:query.get('workspace');
    for(const [id,r]of workspaceRows){r.button.setAttribute('aria-current',id===current?'page':'false');for(const a of r.items.querySelectorAll('[data-anchor]'))a.setAttribute('aria-current',id===current&&a.dataset.anchor===location.hash.slice(1)?'location':'false');}
  }
  async function openStudy(id,nodeId){
    const ticket=++selectionVersion;recent.set(true);expandedStudies.add(id);
    if(!home){location.href='/?history='+encodeURIComponent(id)+(nodeId?'&node='+encodeURIComponent(nodeId):'');return;}
    if(loadingHistory){nextStudy={id,nodeId};return;}
    loadingHistory=true;
    try{
      if(currentHistoryId()!==id)await openHistory(id);
      if(ticket!==selectionVersion||currentHistoryId()!==id)return;
      window.MathPathShell?.setView('study');
      const r=studyRows.get(id);if(r){openRow(r,true);await studyIndex(id,r);}
      if(ticket!==selectionVersion)return;
      if(nodeId&&typeof openLesson==='function')openLesson(nodeId);
      history.replaceState(null,'','/?history='+encodeURIComponent(id)+(nodeId?'&node='+encodeURIComponent(nodeId):''));
      highlight();
    }finally{loadingHistory=false;if(nextStudy){const next=nextStudy;nextStudy=null;openStudy(next.id,next.nodeId);}}
  }
  async function studyIndex(id,r){
    if(r.loaded)return;
    if(r.pending)return r.pending;
    r.pending=(async()=>{r.items.replaceChildren();node('small','正在读取目录…',r.items);try{
      const data=await api('/library/histories/'+encodeURIComponent(id));r.items.replaceChildren();
      for(const [i,n]of orderedNodes(data.graph).entries()){
        const b=raw('button',`知识点 ${i+1} · ${n.label}`,r.items);b.type='button';b.dataset.node=n.id;b.title=b.textContent;b.onclick=()=>openStudy(id,n.id);
      }
      r.loaded=true;highlight();
    }catch(error){r.items.replaceChildren();const retry=node('button','重新读取目录',r.items);retry.type='button';retry.title=error.message;retry.onclick=()=>studyIndex(id,r);}finally{r.pending=null;}})();return r.pending;
  }
  async function researchIndex(id,r){
    if(r.loaded)return;if(r.pending)return r.pending;
    r.pending=(async()=>{r.items.replaceChildren();
      function link(label,anchor){const a=raw('a',label,r.items);a.href='/research-workbench?workspace='+encodeURIComponent(id)+'#'+anchor;a.dataset.anchor=anchor;a.onclick=e=>{if(research){e.preventDefault();openWorkspace(id,anchor);}};return a;}
      for(const [text,anchor]of [['研究起点','start'],['研究问题','research-lab'],['读论文','paper-library'],['定理记忆','memory'],['近期方向','directions']])link(text,anchor);
      try{const [lab,theorems]=await Promise.all([api('/research/lab/'+encodeURIComponent(id)),api('/research/theorems')]);
        for(const [i,p]of lab.papers.entries())link(`文献 ${i+1} · ${p.title}`,'paper-'+p.id);
        for(const [i,q]of lab.questions.entries())link(`问题 ${i+1} · ${q.question}`,'question-'+q.id);
        for(const [i,t]of theorems.entries())link(`定理 ${i+1} · ${t.name}`,'theorem-'+t.id);
        r.loaded=true;highlight();
      }catch{const retry=node('button','重新读取目录',r.items);retry.type='button';retry.onclick=()=>researchIndex(id,r);}finally{r.pending=null;}})();return r.pending;
  }
  function openWorkspace(id,anchor='research-lab'){
    projects.set(true);expandedWorkspaces.add(id);const r=workspaceRows.get(id);if(r){openRow(r,true);researchIndex(id,r);}
    if(!research){location.href='/research-workbench?workspace='+encodeURIComponent(id)+'#'+anchor;return;}
    const select=document.getElementById('workspace');if(!select||![...select.options].some(o=>o.value===id))return;
    const changed=select.value!==id;select.value=id;history.replaceState(null,'','?workspace='+encodeURIComponent(id)+'#'+anchor);
    if(changed)select.dispatchEvent(new Event('change'));
    window.MathPathResearchSection?.(anchor.startsWith('theorem-')?'memory':/^(paper|evidence|question)-/.test(anchor)?'paper-library':['start','memory','directions'].includes(anchor)?anchor:'research-lab');
    window.dispatchEvent(new Event('hashchange'));highlight();
  }
  async function refresh(){
    const version=++refreshVersion;
    const [studies,spaces,classes,groups]=await Promise.allSettled([api('/library/histories?limit=20&offset=0'),api('/research/workspaces'),api('/lectures'),api('/lectures/sequences')]);
    if(version!==refreshVersion)return;
    if(studies.status==='fulfilled'){
      records=studies.value;const ids=new Set(records.map(r=>r.id));for(const [id,r]of studyRows)if(!ids.has(id)){r.box.remove();studyRows.delete(id);}
      recent.list.querySelector('.tree-empty')?.remove();
      for(const h of records){let r=studyRows.get(h.id);if(!r){r=row(recent.list,h.title,h.id);studyRows.set(h.id,r);r.button.onclick=()=>openStudy(h.id);r.arrow.onclick=()=>{const open=r.items.hidden;openRow(r,open);if(open){expandedStudies.add(h.id);studyIndex(h.id,r);}else expandedStudies.delete(h.id);};const note=node('button','· Note',r.line);note.type='button';note.className='recent-note';note.title='导出这条记录的笔记';note.setAttribute('aria-label','导出这条记录的笔记：'+h.title);note.onclick=()=>home?window.MathPathShell.showNotes(h.id):location.href='/?history='+encodeURIComponent(h.id)+'&notes=1';}r.button.textContent=h.title;recent.list.append(r.box);if(expandedStudies.has(h.id)){openRow(r,true);studyIndex(h.id,r);}}
      if(!records.length)node('small','还没有学习记录',recent.list).className='tree-empty';
    }else if(!records.length){recent.list.replaceChildren();node('small','目录暂时无法读取，请再次展开重试。',recent.list).className='tree-empty';}
    if(classes.status==='fulfilled'){
      lectures=classes.value;const ids=new Set(lectures.map(l=>l.id));for(const [id,r]of lectureRows)if(!ids.has(id)){r.box.remove();lectureRows.delete(id);}
    }
    for(const lecture of lectures){
      let r=lectureRows.get(lecture.id);
      if(!r){r=row(recent.list,'课堂视频 · '+lecture.filename,'lecture-'+lecture.id);lectureRows.set(lecture.id,r);r.arrow.hidden=true;r.button.onclick=()=>{location.href='/classroom?lecture='+encodeURIComponent(lecture.id);};}
      r.button.textContent='课堂视频 · '+lecture.filename;r.button.title=lecture.filename+' · '+(lecture.created_at||'');
    }
    if(groups.status==='fulfilled'){
      sequences=groups.value;const ids=new Set(sequences.map(g=>g.id));for(const [id,r]of sequenceRows)if(!ids.has(id)){r.box.remove();sequenceRows.delete(id);}
    }
    for(const group of sequences){let r=sequenceRows.get(group.id);if(!r){r=row(recent.list,'连续课堂 · '+group.title,'sequence-'+group.id);sequenceRows.set(group.id,r);r.button.onclick=()=>{location.href='/classroom?sequence='+encodeURIComponent(group.id);};r.arrow.onclick=()=>openRow(r,r.items.hidden);}r.button.textContent='连续课堂 · '+group.title;r.items.replaceChildren();group.entries.forEach((entry,i)=>{const b=raw('button',`${i+1}. ${entry.title}`,r.items);b.type='button';b.onclick=()=>{location.href='/classroom?sequence='+encodeURIComponent(group.id)+'&lecture='+encodeURIComponent(entry.job_id);};});}
    const grouped=new Set(sequences.flatMap(g=>g.entries.map(e=>e.job_id)));for(const id of grouped)lectureRows.get(id)?.box.remove();
    if(lectures.length||sequences.length)recent.list.querySelector('.tree-empty')?.remove();
    // Reuse existing rows so expanded concept indices keep their state.
    const recentRows=[...records.map(h=>({data:h,row:studyRows.get(h.id)})),...lectures.filter(l=>!grouped.has(l.id)).map(l=>({data:l,row:lectureRows.get(l.id)})),...sequences.map(g=>({data:g,row:sequenceRows.get(g.id)}))];
    recentRows.sort((a,b)=>(Date.parse(b.data.updated_at||b.data.created_at)||0)-(Date.parse(a.data.updated_at||a.data.created_at)||0));
    for(const entry of recentRows)if(entry.row)recent.list.append(entry.row.box);
    if(spaces.status==='fulfilled'){
      workspaces=spaces.value;const ids=new Set(workspaces.map(w=>w.id));for(const [id,r]of workspaceRows)if(!ids.has(id)){r.box.remove();workspaceRows.delete(id);}projects.list.querySelector('.tree-empty')?.remove();
      for(const w of workspaces){let r=workspaceRows.get(w.id);if(!r){r=row(projects.list,w.title,w.id);workspaceRows.set(w.id,r);r.button.onclick=()=>openWorkspace(w.id);r.arrow.onclick=()=>{const open=r.items.hidden;openRow(r,open);if(open){expandedWorkspaces.add(w.id);researchIndex(w.id,r);}else expandedWorkspaces.delete(w.id);};}r.button.textContent=w.title;projects.list.append(r.box);if(expandedWorkspaces.has(w.id)){openRow(r,true);researchIndex(w.id,r);}}
      if(!workspaces.length){const e=node('div',undefined,projects.list);e.className='tree-empty';node('small','还没有研究记录',e);const create=node('a','开始研究',e);create.href='/research-workbench#start';}
    }
    highlight();
  }
  window.MathPathTree={refresh,openStudy,openWorkspace,orderedNodes};
  const title=document.getElementById('current-history-title'),lesson=document.getElementById('lesson-panel');
  if(title)new MutationObserver(()=>{highlight();if(!recent.list.hidden)refresh();}).observe(title,{childList:true,subtree:true,characterData:true});
  if(lesson)new MutationObserver(highlight).observe(lesson,{attributes:true,attributeFilter:['hidden','aria-busy']});
  window.addEventListener('mathpath-content-rendered',()=>{for(const r of workspaceRows.values())r.loaded=false;highlight();});
  window.addEventListener('mathpath-folder-workspace',()=>{for(const r of workspaceRows.values())r.loaded=false;refresh();});window.addEventListener('mathpath-workspace-created',refresh);window.addEventListener('mathpath-research-workspace',()=>{highlight();refresh();});window.addEventListener('hashchange',highlight);window.addEventListener('focus',refresh);
  if(query.has('history')||query.has('node')||query.has('lecture')||query.has('sequence')||query.get('recent')==='1')recent.set(true);
  if(query.has('workspace')){projects.set(true);expandedWorkspaces.add(query.get('workspace'));}
  refresh();
})();
