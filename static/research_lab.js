/* Project-local literature and source-grounded, explicitly tentative questions. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id),status=$('lab-status');
  const labels={metadata:'仅书目信息',abstract:'摘要',excerpt:'节选',full_text:'全文（用户提供）'};
  const statuses={idea:'想法',literature_check:'待查文献',verification:'待验证',paused:'暂缓',selected:'用户选定'};
  let value=null,version=0,lastRequest=null;
  const workspace=()=>$('workspace').value||null;
  function node(tag,text,parent){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(parent)parent.append(e);return e;}
  async function api(path,body){const r=await fetch('/research/lab/'+path,{method:body?'POST':'GET',cache:'no-store',headers:body?{'Content-Type':'application/json'}:{},...(body?{body:JSON.stringify(body)}:{})});const v=await r.json();if(!r.ok)throw Error(typeof v.detail==='string'?v.detail:'请检查填写内容。');return v;}
  function scope(){const id=workspace();if(!id)throw Error('请先在页面上方选择或创建研究工作区。');return id;}
  async function action(button,fn){button.disabled=true;status.textContent='正在处理…';try{await fn();}catch(e){status.textContent=e.message;}finally{button.disabled=false;}}
  function details(parent,label,text){const d=node('details',undefined,parent);node('summary',label,d);if(text)node('p',text,d);return d;}
  const roundForm=$('round-form'),roundStatus=$('round-status');
  const verdicts={gap:'发现缺口',counterexample_candidate:'找到候选反例',survived_check:'本轮有限检查未发现反例'};
  const modePicker=$('engine-choice');
  const pendingRounds=new Set();
  const forums=$('forum-controls'),forumState=new Map(),activeForums=new Map();
  const specs=[['attempt','主攻','写出完整推导'],['explore','探索','改换方法或找反例'],
               ['merge','合稿','比较两帖与回复'],['review','复核','只看原题和合稿']];
  let connectorsVersion=0;
  function forumPlan(thread){
    if(thread)return {assignments:thread.assignments,focus:thread.focus};
    const assignments={},focus={};
    for(const el of forums.querySelectorAll('select'))assignments[el.dataset.role]=el.value;
    for(const el of forums.querySelectorAll('textarea'))if(el.value.trim())focus[el.dataset.role]=el.value.trim();
    return {assignments,focus};
  }
  async function setupForum(){
    const rev=++connectorsVersion,options=forums.querySelector('.mf-options'),message=forums.querySelector('small');
    if(!options.childElementCount){
      for(const [key,label,desc] of specs){
        const group=node('div',undefined,options);
        const pick=node('label',undefined,group);node('span',label+' · '+desc,pick);
        const select=node('select',undefined,pick);select.dataset.role=key;
        select.setAttribute('aria-label',label+'模型');
        const item=node('option','当前模型',select);item.value='default';
        if(key==='attempt'||key==='explore'){
          const box=node('textarea',undefined,node('label',undefined,group));
          box.dataset.role=key;box.rows=2;box.maxLength=240;
          box.placeholder=label+'的具体任务（可选）';box.setAttribute('aria-label',label+'的任务');
        }
      }
    }
    try{
      const result=await api('forum/connectors');
      if(rev!==connectorsVersion)return;
      for(const select of options.querySelectorAll('select')){
        const chosen=select.value;
        select.replaceChildren();
        for(const opt of result.options)node('option',opt.label,select).value=opt.id;
        if(result.options.some(o=>o.id===chosen))select.value=chosen;
        else{const invalid=node('option','原连接不可用，请重新选择',select);invalid.value='';invalid.selected=true;}
      }
      message.textContent='可用不同模型承担不同岗位。客户端需在本机登录。也可以使用设置中保存的模型连接。';
    }catch(e){message.textContent='无法更新可选连接。请检查设置后重新选择论坛。';}
  }
  function displayMode(){
    const mode=modePicker.value;
    forums.hidden=mode!=='forum';
    if(!forums.hidden)setupForum();
    $('round-mode-hint').textContent=mode==='quick'?'调用当前模型起草一次，再单独复核一次。草稿保存后可继续复核。':
      mode==='team'?'主攻和探索分别读取原题，合稿比较两路，复核只看原题和合稿。一次新任务需四次生成。':
      mode==='forum'?'一次新讨论需六次生成。所选模型将收到相应的题目、项目背景、历史材料或帖子，并消耗对应额度。':
      '外部研究工具使用本机 Codex。每轮最多 20 分钟，可随时停止。';
  }
  modePicker.addEventListener('change',displayMode);displayMode();
  function watchForum(id){
    const token={};activeForums.set(id,token);
    let signature='';
    async function update(){
      if(activeForums.get(id)!==token)return;
      if(id===workspace())try{
        const result=await api(id);
        if(id!==workspace()||activeForums.get(id)!==token)return;
        const updated=JSON.stringify((result.discussions||[]).map(d=>[d.id,Object.keys(d.posts)]));
        if(updated!==signature&&result.discussions?.length){showRounds(result);signature=updated;}
      }catch{/* The final POST reports request errors. */}
      if(activeForums.get(id)===token)token.timer=setTimeout(update,3500);
    }
    token.timer=setTimeout(update,1200);
    return ()=>{if(activeForums.get(id)===token)activeForums.delete(id);clearTimeout(token.timer);};
  }
  async function startRound(button,problem,parent='',mode='quick',thread=null){
    if(!problem){roundStatus.textContent='请先写下一个具体问题。';$('round-problem').focus();return;}
    if(pendingRounds.has(workspace())){roundStatus.textContent='请等待本工作区正在进行的推演。';return;}
    const plan=mode==='forum'?forumPlan(thread):{};
    if(mode==='forum'&&Object.values(plan.assignments).some(v=>!v)){
      roundStatus.textContent='请为每个岗位选择可用连接。';return;
    }
    button.disabled=true;
    let id=null,stopWatching=null;
    try{
      id=await window.mathPathRoundWorkspace(problem);
      if(workspace()===id)$('round-problem').value=problem;
      pendingRounds.add(id);submit.disabled=true;
      roundStatus.textContent=mode==='team'?'正在分别尝试两路推导，随后合稿和复核。已完成的阶段会保存。':'正在尝试推导，再复核关键步骤…';
      if(mode==='forum'){
        roundStatus.textContent='讨论已发起。下方将陆续显示原帖、回复和合稿。';
        stopWatching=watchForum(id);
      }
      const data=await api(id+'/rounds',{problem,parent,mode,...plan});
      stopWatching?.();
      if(workspace()===id){++version;render(data);roundStatus.textContent='本轮推演与复核已保存。';}
    }catch(error){
      stopWatching?.();
      if(id)pendingRounds.delete(id);
      if(!id||workspace()===id){
        if(id)await refresh();
        if(!id||workspace()===id)roundStatus.textContent=error.message;
      }
    }finally{
      if(id)pendingRounds.delete(id);
      button.disabled=false;
      if(workspace()===id)loadEngines();
    }
  }
  let engineRequest=0, timer=null;
  const engineHistory=$('engine-history'),submit=roundForm.querySelector('button[type=submit]');
  async function loadEngines(){
    clearTimeout(timer);
    const id=workspace(),request=++engineRequest;
    if(!id){engineHistory.replaceChildren();return;}
    try{
      const data=await api(id+'/engines');
      if(id!==workspace()||request!==engineRequest)return;
      const openIds=new Set([...engineHistory.querySelectorAll('details[open]')].map(el=>el.dataset.id));
      engineHistory.replaceChildren();
      const busy=data.jobs.some(j=>['starting','running'].includes(j.status));
      submit.disabled=busy||pendingRounds.has(id);
      for(const [index,job] of data.jobs.entries()){
        const active=['starting','running'].includes(job.status);
        const box=node('details',undefined,engineHistory);box.className='record';box.dataset.id=job.id;
        box.open=openIds.has(job.id)||index===0&&active;
        const label={starting:'准备中',running:'研究中',completed:'已完成',stopped:'已停止',failed:'未完成',interrupted:'已中断'}[job.status]||job.status;
        node('summary',job.engine+' · '+label+' · '+job.problem,box);
        node('p',job.message,box);
        if(active){
          const stop=node('button','停止研究',box);stop.className='quiet';
          stop.onclick=async()=>{stop.disabled=true;try{await api(id+'/engines/'+job.id+'/stop',{});roundStatus.textContent='正在停止研究…';await loadEngines();}catch(e){roundStatus.textContent=e.message;stop.disabled=false;}};
        }
        const files=node('button','打开研究文件夹',box);files.type='button';files.className='quiet';
        files.onclick=()=>api(id+'/engines/'+job.id+'/files',{}).catch(e=>{roundStatus.textContent=e.message;});
        if(job.result){const output=node('div',undefined,box);output.className='engine-result';if(window.MathPathDocument)window.MathPathDocument.render(output,job.result);else output.textContent=job.result;}
      }
      if(busy)timer=setTimeout(loadEngines,3000);
    }catch(e){if(id===workspace()&&request===engineRequest){roundStatus.textContent=e.message;timer=setTimeout(loadEngines,10000);}}
  }
  window.addEventListener('mathpath-research-workspace',()=>{engineHistory.replaceChildren();submit.disabled=false;loadEngines();});
  roundForm.onsubmit=async event=>{
    event.preventDefault();const problem=$('round-problem').value.trim(),engine=$('engine-choice').value;
    if(['quick','team','forum'].includes(engine)){await startRound(submit,problem,'',engine);return;}
    if(!problem){roundStatus.textContent='请写下研究问题。';$('round-problem').focus();return;}
    submit.disabled=true;let id=null;
    try{
      id=await window.mathPathRoundWorkspace(problem);
      await api(id+'/engines',{problem,engine});
      if(workspace()===id){$('round-problem').value=problem;roundStatus.textContent='';await loadEngines();}
    }catch(e){if(!id||workspace()===id){submit.disabled=false;roundStatus.textContent=e.message;}}
  };
  loadEngines();
  function displayThread(box,t){
    const host=node('div',undefined,box);host.className='mf-live';
    const state=forumState.get(t.id)||{};
    forumState.set(t.id,window.MathPathForum.mount(host,t,{stage:'seats',state}));
  }
  function showRounds(v){
    const out=$('round-history');out.replaceChildren();
    for(const topic of [...(v.discussions||[])].reverse()){
      const box=details(out,'智能体论坛 · '+topic.problem);box.className='record';box.open=true;
      const n=Object.keys(topic.posts).length;
      node('p','已保存 '+n+' / 6 篇帖子。'+(n<2?'等待独立发帖。':n<4?'等待交叉回复。':n<5?'等待合稿。':'等待复核。'),box).className='mf-running';
      displayThread(box,topic);
      if(!pendingRounds.has(workspace())){
        const resume=node('button','按原分工继续讨论',box);resume.className='secondary-button';resume.type='button';
        resume.onclick=()=>startRound(resume,topic.problem,topic.parent,'forum',topic);
      }
    }
    for(const [index,r] of [...(v.rounds||[])].reverse().entries()){
      const box=node('details',undefined,out);box.className='record';box.open=index===0;
      node('summary',(r.mode==='forum'?'智能体论坛 · ':r.mode==='team'?'四岗协作 · ':'快速推演 · ')+r.problem,box);
      if(r.forum)displayThread(box,r.forum);
      else if(r.roles){
        const work=details(box,'查看主攻、探索和合稿依据');
        for(const [role,label] of [['attempt','主攻'],['explore','探索']]){
          const leg=r.roles[role];node('strong',label,work);node('p',leg.route,work);
          details(work,'查看'+label+'推导',leg.argument);node('p','限制与依赖：'+leg.dependency,work);
        }
        node('strong','合稿取舍',work);node('p',r.roles.decision,work);
      }
      node('h3',r.audit?verdicts[r.audit.verdict]:'推导已保存，等待复核',box);
      if(r.audit){
        node('p','复核范围仅限本轮草稿，未做形式验证。原题是否成立需另行确认。',box).className='review-scope';
        node('strong','本轮复核意见',box);node('p',r.audit.finding,box);
      }
      node('strong','关键前提与限制',box);node('p',r.draft.dependency,box);
      if(r.audit)window.MathPathReviewTools.addLocator(box,r);
      const proof=details(box,'查看完整推导',r.draft.route);node('p',r.draft.argument,proof);
      if(r.audit){
        details(box,'查看核查过程',r.audit.check);
        node('strong','下一步建议',box);node('p',r.audit.next_step,box);
      }
      if(r.sources.length){const refs=details(box,'参考过的 math-lab 记录');for(const s of r.sources){const a=node('a',s.summary,node('p',undefined,refs));a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';}}
      const next=node('button',r.forum?'按原分工发起下一轮':r.audit?'沿这一步继续':'继续复核',box);next.className='secondary-button';next.onclick=()=>startRound(next,r.problem,r.audit?r.id:r.parent,r.mode||'quick',r.forum);
      const a=node('a','导出给 do-math',box);a.className='secondary-button';a.download='MathPath-do-math.zip';a.href='/research/lab/'+workspace()+'/rounds/'+r.id+'/do-math.zip';
    }
  }
  function paperReader(box, paper, id) {
    if (paper.reading_scope === 'metadata') return;
    const steps = paper.reading || [];
    const reader = details(box, steps.length ? '继续读这篇 · ' + steps.length + ' 条记录' : '逐步读这篇');
    reader.className = 'paper-reader';
    const message = node('p', '', reader);
    message.setAttribute('role', 'status');
    message.className = 'status-text';
    const format = (element, text) => window.MathPathDocument ? window.MathPathDocument.render(element, text) : (element.textContent = text);
    for (const [index, step] of steps.entries()) {
      const row = details(reader, step.title);
      row.open = index === steps.length - 1;
      format(node('p', undefined, row), step.question);
      const quote = node('blockquote', step.quote, row);
      window.MathPathReviewTools.contexts(row,quote,step,async()=>{
        const record=await api(id+'/papers/'+paper.id);
        return workspace()===id ? record : null;
      });
      node('strong', '原文所述', row);
      format(node('p', undefined, row), step.author);
      node('strong', '导读与补充', row);
      format(node('p', undefined, row), step.explanation);
    }
    if (steps.length) format(node('p', undefined, reader), '接下来可以想想：' + steps.at(-1).next_question);
    const form = node('form', undefined, reader);
    const field = node('input', undefined, form);
    field.maxLength = 2000;
    field.placeholder = steps.length ? '也可以换个问题' : '也可以直接问某个公式或证明';
    field.setAttribute('aria-label', '本次想弄懂的问题');
    const go = node('button', steps.length ? '继续读' : '读懂主线', form);
    go.className = 'secondary-button'; go.type = 'submit';
    go.title = '用当前模型解读所供原文';
    form.onsubmit = async event => {
      event.preventDefault();
      if (go.disabled) return;
      go.disabled = true; field.readOnly = true; message.textContent = '正在对照原文…';
      try {
        const result = await api(id + '/papers/' + paper.id + '/read', {after: steps.length, question: field.value.trim()});
        if (workspace() !== id || !box.isConnected) return;
        ++version; render(result);
        const updated = document.getElementById('paper-' + paper.id)?.querySelector('.paper-reader');
        if (updated) { updated.open = true; updated.querySelector('input')?.focus({preventScroll:true}); }
        status.textContent = '阅读记录已保存。';
      } catch (error) { message.textContent = error.message; }
      finally { go.disabled = false; field.readOnly = false; }
    };
  }
  const pdfPicker = $('reader-pdf');
  const pdfStart = $('pdf-start');
  const pdfStatus = $('pdf-local-status');
  let pdfVersion = 0;
  async function importPdf(start) {
    const file = pdfPicker.files[0];
    if (!file) return;
    const ticket = ++pdfVersion;
    const originalWorkspace = workspace();
    const pagesButton = $('pdf-page-open');
    pagesButton.disabled = true;
    pdfStatus.textContent = '正在本机读取 PDF 文字…';
    try {
      const response = await fetch('/research/lab/pdf-text?start=' + encodeURIComponent(start), {
        method: 'POST', headers: {'Content-Type': 'application/pdf'}, body: file
      });
      const part = await response.json();
      if (!response.ok) throw Error(part.detail || '读取 PDF 失败。');
      if (ticket !== pdfVersion || workspace() !== originalWorkspace) return;
      const title = file.name.replace(/\.pdf$/i, '').slice(0, 260) || '论文';
      const id = originalWorkspace || await window.mathPathRoundWorkspace(title);
      if (ticket !== pdfVersion || workspace() !== id) return;
      const range = 'PDF 第 ' + part.start + '–' + part.end + ' 页';
      const paper = {title, version: range, source_text: part.text, reading_scope: 'excerpt'};
      const result = await api(id + '/papers', paper);
      if (ticket !== pdfVersion || workspace() !== id) return;
      ++version; render(result);
      const reader = document.getElementById('paper-' + result.saved_paper_id)?.querySelector('.paper-reader');
      if (reader) { reader.open = true; reader.scrollIntoView({block:'nearest'}); }
      $('pdf-pages').hidden = part.start === 1 && part.end === part.pages;
      pdfStart.max = String(part.pages);
      pdfStart.value = String(part.end < part.pages ? part.end + 1 : 1);
      pdfStatus.textContent = range + ' 的可提取文字已保存（共 ' + part.pages + ' 页）。';
    } catch (error) {
      if (ticket === pdfVersion) { pdfStatus.textContent = error.message; $('pdf-pages').hidden = false; }
    } finally { if (ticket === pdfVersion) pagesButton.disabled = false; }
  }
  pdfPicker.onchange = () => { pdfStart.value = '1'; $('pdf-pages').hidden = true; importPdf(1); };
  $('pdf-page-open').onclick = () => { if (pdfStart.reportValidity()) importPdf(Number(pdfStart.value) || 1); };
  function render(v){
    showRounds(v);
    value=v;$('lab-papers').replaceChildren();$('lab-evidence').replaceChildren();$('lab-questions').replaceChildren();
    const id=workspace();$('lab-export').hidden=false;$('lab-export').href='/research/lab/'+id+'/markdown';$('lab-export').download='MathPath-research.md';
    if(!v.papers.length)node('p','还没有文献。可以先保存书目信息，之后添加带原文的材料。',$('lab-papers'));
    for(const p of v.papers){
      const box=node('article',undefined,$('lab-papers'));box.className='record';box.id='paper-'+p.id;node('h3',p.title,box);node('p',`${labels[p.reading_scope]} · ${p.identifier||'用户录入'} · ${p.version||'版本待补'}`,box).className='muted';
      if(p.url){const a=node('a','打开公开来源 ↗',box);a.href=p.url;a.target='_blank';a.rel='noopener noreferrer';}
      paperReader(box, p, id);
      const show=node('button','查看所供原文',box);show.type='button';show.className='quiet';
      show.onclick=()=>action(show,async()=>{const target=id,r=await api(target+'/papers/'+p.id);if(workspace()!==target)return;const d=details(box,'实际材料 · '+labels[p.reading_scope],r.source_text||'只有书目信息，尚未提供原文。');d.open=true;show.hidden=true;status.textContent='材料已显示；阅读范围按用户提供内容标注。';});
      const extract=node('button','提取可定位证据（调用模型）',box);extract.type='button';extract.className='quiet';extract.disabled=p.reading_scope==='metadata';
      extract.onclick=()=>action(extract,async()=>{const r=await api(id+'/papers/'+p.id+'/extract',{});if(workspace()===id){render(r);status.textContent='证据已保存。请检查短引、条件和结论；可定位不代表数学正确。';}});
    }
    if(!v.evidence.length)node('p','有实际材料后，点击提取证据。模型不会只凭论文题名补出定理。',$('lab-evidence'));
    for(const e of v.evidence){
      const box=node('article',undefined,$('lab-evidence'));box.className='record';box.id='evidence-'+e.id;
      const label=node('label',undefined,box);label.className='check';const cb=node('input',undefined,label);cb.type='checkbox';cb.value=e.id;cb.name='lab-evidence-choice';node('span',e.title,label);
      const paper=v.papers.find(p=>p.id===e.paper_id);node('p',`${paper?.title||'来源记录'} · ${labels[paper?.reading_scope]||'范围待核对'} · 模型提取，待核对`,box).className='muted';
      const shortQuote=node('blockquote',e.quote,box);
      if(e.quote_matches===1)node('p','所供原文字符区间 ['+e.char_start+', '+e.char_end+')',box).className='muted';
      window.MathPathReviewTools.contexts(box,shortQuote,e,async()=>{
        const record=await api(id+'/papers/'+e.paper_id);
        return workspace()===id ? record : null;
      });
      const dl=node('dl',undefined,box);for(const [k,text]of [['对象与约定',e.objects],['假设',e.assumptions.join('；')||'未给出'],['结论',e.conclusion],['证明方法',e.proof_method],['局限与缺口',e.limitations.join('；')||'仍须对照原文检查']]){node('dt',k,dl);node('dd',text,dl);}
    }
    for(const q of v.questions){
      const box=node('article',undefined,$('lab-questions'));box.className='record';box.id='question-'+q.id;node('h3',q.question,box);node('p','模型候选 · 待查新、待验证',box).className='badge candidate';
      node('p','拟改变：'+q.change,box);node('p','第一项小任务：'+q.minimal_task,box);
      details(box,'已知或可能的障碍',q.obstacles.join('；')||'需要继续排查');details(box,'需要补查与验证',q.missing_checks.join('；'));
      details(box,'引用的证据',q.evidence_ids.map(id=>v.evidence.find(e=>e.id===id)?.title||id).join('；'));
      const a=node('a','把下一学习目标带回学习地图 →',box);a.href='/?lecture_goal='+encodeURIComponent(q.next_learning_goal);a.title=q.next_learning_goal;
      const label=node('label','进展状态',box),select=node('select',undefined,label);for(const [key,text]of Object.entries(statuses)){const o=node('option',text,select);o.value=key;}select.value=q.status;
      select.onchange=()=>action(select,async()=>{const r=await api(id+'/questions/'+q.id+'/status',{status:select.value,expected_revision:value.revision});if(workspace()===id){render(r);status.textContent='进展已保存。“用户选定”不表示创新性或数学正确性已确认。';}});
    }
    window.dispatchEvent(new CustomEvent('mathpath-content-rendered'));
  }
  let shownWorkspace;
  async function refresh(){const v=++version,id=workspace();
    if(shownWorkspace!==id){if(shownWorkspace){++pdfVersion;pdfPicker.value='';pdfStatus.textContent='';$('pdf-pages').hidden=true;$('pdf-page-open').disabled=false;}shownWorkspace=id;$('round-history').replaceChildren();roundStatus.textContent='';$('round-problem').value='';}if(!id){value=null;$('lab-export').hidden=true;for(const key of ['lab-papers','lab-evidence','lab-questions'])$(key).replaceChildren();status.textContent='';return;}try{const r=await api(id);if(v===version&&workspace()===id){render(r);status.textContent=`本项目 ${r.papers.length} 份材料、${r.evidence.length} 条证据、${r.questions.length} 个候选问题。`;}}catch(e){if(v===version)status.textContent=e.message;}}
  $('lab-refresh').onclick=refresh;
  window.addEventListener('mathpath-research-workspace',refresh);
  $('lab-paper-form').onsubmit=e=>{e.preventDefault();const f=e.currentTarget;action(f.querySelector('button'),async()=>{const material=Object.fromEntries(new FormData(f));material.title=material.title.trim()||material.source_text.trim().split(/\r?\n/)[0].slice(0,100);if(!material.title)throw Error('请粘贴原文或填写题名。');if(material.source_text.trim()&&material.reading_scope==='metadata')material.reading_scope='excerpt';const id=workspace()||await window.mathPathRoundWorkspace(material.title),r=await api(id+'/papers',material);if(workspace()===id){++version;render(r);f.reset();const reader=document.getElementById('paper-'+r.saved_paper_id)?.querySelector('.paper-reader');if(reader){reader.open=true;reader.scrollIntoView({block:'nearest'});}status.textContent='材料已保存。';}});};
  $('lab-import').onclick=()=>action($('lab-import'),async()=>{const id=scope(),terms=$('paper-terms').value.trim();if(!terms)throw Error('请先填写上方的公开检索关键词。');const r=await api(id+'/import-recent',{terms});if(workspace()===id){render(r);status.textContent='实际返回的近期摘要已存入项目。检索范围有限，不表示已收集全部相关文献。';}});
  $('lab-question-form').onsubmit=e=>{e.preventDefault();const f=e.currentTarget;action(f.querySelector('button'),async()=>{
    const id=scope(),data=Object.fromEntries(new FormData(f));data.evidence_ids=[...$('lab-evidence').querySelectorAll('input:checked')].map(e=>e.value);
    if(!data.evidence_ids.length)data.evidence_ids=(value?.evidence||[]).slice(-12).map(e=>e.id);if(!data.evidence_ids.length)throw Error('请先添加材料并提取证据。');if(data.evidence_ids.length>12)throw Error('每轮最多选择 12 条证据。');
    const signature=JSON.stringify([id,data]);if(lastRequest?.signature!==signature)lastRequest={signature,id:crypto.randomUUID()};data.request_id=lastRequest.id;
    const r=await api(id+'/questions',data);if(workspace()===id){render(r);status.textContent='候选问题和最小任务已保存。请继续查证，并由自己决定是否推进。';}
  });};
  refresh();
})();
