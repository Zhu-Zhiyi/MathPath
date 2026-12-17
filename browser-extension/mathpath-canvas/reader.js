/* Book-like reading surface; source text stays literal and math is rendered separately. */
(() => {
  'use strict';
  const kinds={definition:'定义',theorem:'定理',proof:'证明',example:'例子',exercise:'习题',introduction:'引入',discussion:'讨论',other:'讲解'};
  function create(root, deps){
    const $=id=>root.getElementById(id),panel=$('panel'),legacy=root.querySelector('.body');
    const node=(tag,text,parent)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(parent)parent.append(e);return e;};
    legacy.classList.add('legacy-controls');
    const shell=node('section',undefined,panel);shell.className='reader-shell';
    const courseNotes=node('details',undefined,shell),courseLabel=node('summary','课程笔记',courseNotes),courseList=node('div',undefined,courseNotes);
    let lastCourseView,reference=null;
    function showCourse(course,notes,total,day=''){
      const key=JSON.stringify([course,total,day,notes.map(n=>[n.id,n.updated])]);
      if(key===lastCourseView)return;
      lastCourseView=key;
      if(reference && (reference.course!==course || !notes.some(n=>n.id===reference.id)))reference=null;
      courseNotes.hidden=false;courseNotes.open=!!(day&&total);shell.classList.toggle('has-dated-note',courseNotes.open);courseLabel.textContent=day&&total?day+' 的课堂笔记':total?'本课笔记 · '+total:'课程笔记';
      courseList.replaceChildren();
      for(const note of notes){
        const box=node('details',undefined,courseList);node('summary',note.title,box);
        box.addEventListener('toggle',async()=>{
          if(!box.open || box.dataset.loaded)return;
          box.dataset.loaded='1';
          const p=node('p','正在打开笔记…',box);p.style.whiteSpace='pre-wrap';
          try{
            const v=await deps.api('coursePreview',{course,id:note.id});
            if(!box.isConnected)return;
            p.textContent=v.text||'这份笔记可以在原件中阅读。';
            if(v.text && window.MathPathDocument)window.MathPathDocument.render(p,v.text);
            deps.math(p);
            if(v.text){
              const ask=node('button','结合这篇笔记提问',box);ask.type='button';
              ask.onclick=()=>{reference={course,id:note.id};showChat(true);chatTitle.textContent='结合笔记提问 · '+note.title;};
            }
            const full=node('button',v.more?'阅读剩余内容':'查看原件或提问',box);
            full.type='button';full.onclick=()=>deps.openCourseNotes(course,note.id);
          }catch(error){p.textContent=error.message;delete box.dataset.loaded;p.removeAttribute('aria-busy');}
        });
        if(day && note===notes[0])box.open=true;
      }
      const add=node('button',course?'关联或加入本课笔记':'打开我的笔记',courseList);add.type='button';add.className='quiet';add.onclick=()=>deps.openCourseNotes(course);
    }
    showCourse('',[],0);
    const start=node('section',undefined,shell);start.className='reader-start';start.append(root.querySelector('.generate-video'));
    const modelRow=node('label','解析模型',start);modelRow.className='reader-model-choice';const advanced=$('capture-options');advanced.append(modelRow);const generateModel=node('select',undefined,modelRow);generateModel.id='reader-generate-model';const initial=node('option','默认连接',generateModel);initial.value='';
    const saveLabel=$('note-enabled').closest('label');saveLabel.lastChild.textContent='保存本地笔记';saveLabel.title='解析后使用当前数学模型整理并保存到已设置的笔记目录';advanced.append(saveLabel,$('note-type').closest('label'));
    const exportStatus=node('p',undefined,start);exportStatus.id='reader-export-status';exportStatus.setAttribute('role','status');
    const series=node('details',undefined,advanced);node('summary','连续课堂（2–3节）',series);const choices=node('div',undefined,series);const queue=node('button','按顺序连续解析',series);queue.type='button';let available=[];
    series.addEventListener('toggle',()=>{if(!series.open)return;choices.replaceChildren();available=deps.candidates?.()||[];if(!available.length){node('p','未读到同一天的课时列表。请展开网页的节次列表后重试。',choices);return;}node('p','勾选同一课程的两节或三节回放，按标注时间顺序解析。',choices);for(const entry of available){const label=node('label',undefined,choices);label.className='check';const check=node('input',undefined,label);check.type='checkbox';entry.check=check;node('span',entry.label,label).setAttribute('data-original-content','');}});
    queue.onclick=async()=>{const selected=available.filter(e=>e.check?.checked);if(selected.length<2||selected.length>3){exportStatus.textContent='请选择两节或三节课堂。';return;}queue.disabled=true;try{await deps.startSequence(selected);}catch(error){exportStatus.textContent=error.message;}finally{queue.disabled=false;}};
    const back=node('button','返回已有笔记',start);back.type='button';back.className='quiet';back.hidden=true;
    const tools=node('div',undefined,shell);tools.className='reader-tools';tools.hidden=true;
    const toggle=node('button','☰ 目录',tools);toggle.type='button';toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-controls','reader-toc');
    const follow=node('button','跟随播放',tools);follow.type='button';follow.hidden=true;
    shell.insertBefore($('cancel-video'),tools);
    const configure=node('button','解析设置 / 更换模型',tools);configure.type='button';
    const groupLine=node('div',undefined,shell);groupLine.className='reader-group-status';groupLine.hidden=true;const groupText=node('span',undefined,groupLine);const groupOpen=node('button','查看连续课堂',groupLine);groupOpen.type='button';groupOpen.className='quiet';let groupId=null;
    groupOpen.onclick=()=>deps.openSequence?.(groupId);
    const stage=node('p',undefined,shell);stage.className='reader-stage';stage.setAttribute('role','status');stage.hidden=true;
    const settings=node('button','阅读设置',root.querySelector('.head'));settings.type='button';settings.className='reader-preferences';settings.onclick=()=>deps.openPreferences?.();
    const translator=globalThis.MathPathText?.watch(root,'zh');globalThis.MathPathAccent?.watch(root);
    const row=node('div',undefined,shell);row.className='reader-row';row.hidden=true;
    const toc=node('nav',undefined,row);toc.id='reader-toc';toc.className='reader-toc';toc.setAttribute('aria-label','课堂内容目录');toc.hidden=true;
    const text=node('article',undefined,row);text.className='reader-book';text.append($('current-source'));text.hidden=true;
    const out=$('current-source');out.setAttribute('aria-live','polite');
    const chatButton=node('button','提问',shell);chatButton.className='reader-chat-launch';chatButton.type='button';chatButton.setAttribute('aria-expanded','false');chatButton.setAttribute('aria-controls','reader-chat');chatButton.hidden=true;
    const chat=node('section',undefined,shell);chat.id='reader-chat';chat.className='reader-chat';chat.hidden=true;chat.setAttribute('aria-label','围绕课堂内容提问');
    const chatHead=node('div',undefined,chat);chatHead.className='reader-chat-head';const chatTitle=node('strong','问问这一段',chatHead);
    const close=node('button','收起',chatHead);close.type='button';
    chat.append($('turns'));const chatRow=node('label','提问模型',chat);chatRow.className='reader-model-choice';const chatModel=node('select',undefined,chatRow);chatModel.id='reader-chat-model';const chatDefault=node('option','默认连接',chatModel);chatDefault.value='';chat.append($('ask-form'),$('status'));
    const showChat=on=>{chat.hidden=!on;chatButton.setAttribute('aria-expanded',String(on));if(on)$('question').focus();else chatButton.focus();};
    chatButton.onclick=()=>{reference=null;chatTitle.textContent='问问这一段';showChat(chat.hidden);};close.onclick=()=>showChat(false);
    chat.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();showChat(false);}});
    toggle.onclick=()=>{toc.hidden=!toc.hidden;toggle.setAttribute('aria-expanded',String(!toc.hidden));};
    let lecture=null,entries=[],chapters=new Map(),selection=null,pinned=false,epoch=0,request=0,outlineKey='',renderKey='',page=0,more=false,outlineBusy=false,save=null,configuring=false;
    configure.onclick=()=>{configuring=true;start.hidden=false;row.hidden=true;back.hidden=false;chatButton.hidden=true;};
    back.onclick=()=>{configuring=false;start.hidden=true;row.hidden=false;back.hidden=true;chatButton.hidden=false;};
    const exports=new Set();
    const time=s=>{s=Math.floor(s||0);return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');};
    function reset(id){panel.classList.remove('has-reader');lecture=id;epoch++;request++;entries=[];chapters=new Map();selection=null;pinned=false;outlineKey='';renderKey='';outlineBusy=false;configuring=false;back.hidden=true;toc.replaceChildren();out.replaceChildren();start.hidden=false;tools.hidden=true;text.hidden=true;row.hidden=true;chatButton.hidden=true;follow.hidden=true;showChat(false);}
    function detail(label,parent){const d=node('details',undefined,parent);node('summary',label,d);return d;}
    function render(clip,index){
      const item=clip.analysis.items[index];if(!item)return;
      const key=lecture+':'+clip.index+':'+index;if(key===renderKey)return;renderKey=key;
      selection={...item,id:`c${clip.index}_i${index}`,clip_index:clip.index,item_index:index};
      out.replaceChildren();node('p',`${time(item.start_seconds)}—${time(item.end_seconds)} · 课堂整理，待核对`,out).className='reader-source';
      const block=node('section',undefined,out);block.className='reader-statement';const heading=node('h2',undefined,block);node('span',kinds[item.kind]||'讲解',heading);node('span',' · '+item.title,heading).setAttribute('data-original-content','');node('p',item.source_summary,block);
      for(const f of item.formulas||[])node('p',f,block).className='reader-formula';
      if(item.explanation){const d=detail('几何直观与辅助解释',out);node('p',item.explanation,d);}
      const examples=clip.analysis.items.filter(i=>i.kind==='example'&&i!==item);
      const ed=detail('本段例子',out);
      if(!examples.length)node('p','本段尚未提供独立例子。可在右下角提问。',ed);
      for(const ex of examples){node('h3',ex.title,ed);node('p',ex.source_summary,ed);if(ex.explanation)node('p',ex.explanation,ed);}
      if(clip.frames?.length){
        const shots=detail('查看板书与时间',out),id=lecture;
        shots.addEventListener('toggle',async()=>{
          if(!shots.open||shots.dataset.loaded)return;
          shots.dataset.loaded='1';
          for(const frame of clip.frames){
            const fig=node('figure',undefined,shots),when=node('button','回到 '+time(frame.time_seconds),fig);
            when.type='button';when.onclick=()=>{pinned=false;follow.hidden=true;deps.seek?.(frame.time_seconds);};
            try{const data=await deps.api('videoFrame',{job_id:id,index:frame.index});
              if(!fig.isConnected)return;
              const img=node('img',undefined,fig);img.alt='课堂板书 '+time(frame.time_seconds);img.style.maxWidth='100%';img.src='data:image/jpeg;base64,'+data.data;
            }catch{node('p','原画面暂不可用。',fig);}
          }
        });
      }
      if(item.steps?.length){const d=detail('证明思路与推导',out);const ol=node('ol',undefined,d);item.steps.forEach(s=>node('li',s,ol));}
      const pd=detail('本段习题',out);
      if(!clip.analysis.practice.length)node('p','本段尚未提供习题。可在右下角请求一道检查题。',pd);
      clip.analysis.practice.forEach((p,i)=>{node('h3',`${i+1}. ${p.question}`,pd);const h=detail('提示',pd);node('p',p.hint,h);const a=detail('参考答案（待核对）',pd);node('p',p.answer,a);node('p',p.origin==='from_video'?'课堂题目（模型识别）':'辅助补充题',pd).className='reader-source';});
      if(item.uncertainties?.length){const d=detail('需要核对的地方',out);item.uncertainties.forEach(u=>node('p',u,d));}
      if(window.MathPathDocument)for(const p of out.querySelectorAll('p,li'))if(!p.children.length)window.MathPathDocument.render(p,p.textContent);deps.math(out);text.hidden=false;row.hidden=configuring;tools.hidden=false;chatButton.hidden=configuring;start.hidden=!configuring;
      for(const b of toc.querySelectorAll('[data-entry]')){const active=b.getAttribute('data-entry')===selection.id;b.setAttribute('aria-current',String(active));}
      text.scrollTop=0;
    }
    async function choose(entry,manual=false){
      const token=++request,e=epoch,id=lecture;if(manual){pinned=true;follow.hidden=false;}
      try{
        if(!chapters.has(entry.clip_index)){const value=await deps.api('readerChapter',{job_id:id,index:entry.clip_index});if(epoch!==e||id!==lecture)return;chapters.set(entry.clip_index,value.clip);}
        if(token!==request||epoch!==e)return;render(chapters.get(entry.clip_index),entry.item_index);
      }catch(error){if(token===request&&epoch===e){stage.hidden=false;stage.textContent=error.message;}}
    }
    function renderToc(){
      toc.replaceChildren();node('h3','课堂目录',toc);
      for(const e of entries){const b=node('button',undefined,toc);node('span',kinds[e.kind]||'讲解',b);node('span',' · '+e.title,b).setAttribute('data-original-content','');b.type='button';b.setAttribute('data-entry',e.id);b.setAttribute('aria-current',String(e.id===selection?.id));b.onclick=()=>choose(e,true);}
      if(more){const b=node('button','更多内容',toc);b.onclick=()=>loadOutline(true);}
    }
    async function loadOutline(next=false){
      if(outlineBusy||!lecture)return;outlineBusy=true;const e=epoch,id=lecture,nextPage=next?page+1:0;
      try{const value=await deps.api('readerOutline',{job_id:id,page:nextPage});if(e!==epoch||id!==lecture)return;page=nextPage;entries=next?entries.concat(value.entries):value.entries;more=value.has_more;renderToc();
        if(!selection&&entries.length)choose(entries.find(r=>['definition','theorem'].includes(r.kind))||entries[0]);
      }catch(error){if(e===epoch){stage.hidden=false;stage.textContent=error.message;}}
      finally{if(e===epoch)outlineBusy=false;}
    }
    async function exportNotes(job){
      if(!save?.enabled||exports.has(job.id))return;exports.add(job.id);const e=epoch,choice={...save};
      exportStatus.textContent='正在保存本地笔记…';stage.hidden=false;stage.textContent=exportStatus.textContent;
      try{await deps.api('generateNotes',{enabled:true,request_id:choice.request_id,note_type:choice.type,content_date:choice.date,category:'auto',source_kind:'lecture',source_id:job.id,source_title:job.filename,settings_revision:choice.revision,make_pdf:true,sync:false},choice.profile);if(e===epoch){exportStatus.textContent='本地笔记已保存。';stage.textContent=exportStatus.textContent;}}
      catch(error){if(e===epoch){stage.textContent='本地笔记未保存：'+error.message;exportStatus.textContent=stage.textContent;}}
    }
    follow.onclick=()=>{pinned=false;follow.hidden=true;deps.resync();};
    return {
      showCourse,
      noteReference(){return reference||undefined;},
      noteOptions(){return {save_notes:$('note-enabled').checked,note_type:$('note-type').value,content_date:$('note-date').value,notes_revision:deps.noteConfig()?.revision||null};},
      busy(on){configure.disabled=on;generateModel.disabled=on;queue.disabled=on;for(const e of choices.querySelectorAll('input'))e.disabled=on;},
      sequence(value){groupId=value.id;groupLine.hidden=false;const count=value.entries.filter(e=>e.status==='completed').length;groupText.textContent=`连续课堂 ${count}/${value.entries.length} · `+({ready:'视频已导入',analyzing:'按顺序解析中',completed:'已完成',failed:'当前节失败，后续暂停',cancelled:'已停止',interrupted:'已中断'}[value.status]||value.status);groupOpen.disabled=false;},
      profile(role){return(role==='chat'?chatModel:generateModel).value||'';},
      profiles(data){for(const select of [generateModel,chatModel]){const previous=select.value;select.replaceChildren();const o=node('option','默认连接'+(data.default?.model?' · '+data.default.model:''),select);o.value='';for(const p of data.profiles||[]){const o=node('option',p.name+' · '+p.model,select);o.value=p.id;}select.value=(data.profiles||[]).some(p=>p.id===previous)?previous:'';}},
      preferences(p){globalThis.MathPathAccent?.apply(panel,p.accent,p.theme);const fonts={sans:'\"Segoe UI\",\"Microsoft YaHei UI\",sans-serif',serif:'SimSun,Georgia,serif',mono:'Consolas,monospace'};panel.dataset.theme=p.theme==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):p.theme;panel.style.setProperty('--reader-font',fonts[p.font]||fonts.sans);panel.style.setProperty('--reader-size',(p.font_size||16)+'px');panel.style.setProperty('--reader-line',String(p.line_height||1.85));translator?.set(p.language||'zh');},
      progress(message){stage.hidden=false;stage.textContent=message;},
      begin(sourceKey,profile=''){save={sourceKey,profile,enabled:$('note-enabled').checked,type:$('note-type').value,date:$('note-date').value,revision:deps.noteConfig()?.revision||null,request_id:crypto.randomUUID()};exportStatus.textContent='';},
      job(job,sourceKey){
        if(job.id!==lecture)reset(job.id);
        const busy=['queued','uploading_remote','processing_remote','analyzing','cleaning_remote'].includes(job.status);
        configure.disabled=busy;generateModel.disabled=busy;
        stage.hidden=!busy&&!job.error;stage.textContent=job.error||job.local_processing?.message||'正在生成整课解析…';
        if(job.completed_chunks){panel.classList.add('has-reader');tools.hidden=false;chatButton.hidden=false;const key=job.id+':'+job.completed_chunks;if(key!==outlineKey){outlineKey=key;loadOutline();}}
        if(job.status==='completed'){if(save?.sourceKey===sourceKey)exportNotes(job);if(selection&&!configuring)start.hidden=true;}
      },
      context(value){
        if(pinned||configuring)return;
        const active=value.items.find(i=>['definition','theorem'].includes(i.kind))||value.items[0];
        if(active){const entry=entries.find(r=>r.id===active.id);if(entry)choose(entry);else{out.replaceChildren();node('h2',(kinds[active.kind]||'讲解')+' · '+active.title,out);node('p',active.source_summary,out);if(window.MathPathDocument)for(const p of out.querySelectorAll('p,li'))if(!p.children.length)window.MathPathDocument.render(p,p.textContent);deps.math(out);text.hidden=false;row.hidden=false;start.hidden=true;chatButton.hidden=false;}}
        else if(!selection&&value.clip_summary){out.replaceChildren();node('h2',value.clip_summary.title,out);node('p',value.clip_summary.overview,out);if(window.MathPathDocument)for(const p of out.querySelectorAll('p,li'))if(!p.children.length)window.MathPathDocument.render(p,p.textContent);deps.math(out);text.hidden=false;row.hidden=false;start.hidden=true;chatButton.hidden=false;}
      },
      time(){return pinned?selection?.start_seconds:null;},
      reset(){reset(null);},
    };
  }
  globalThis.MathPathReader={create};
})();
