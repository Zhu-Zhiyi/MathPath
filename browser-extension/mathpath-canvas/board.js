(() => {
  'use strict';
  if(location.protocol==='http:' && (location.hostname!=='127.0.0.1'||location.pathname!=='/canvas-demo'))return;
  const send=async message=>{const out=await chrome.runtime.sendMessage(message);if(!out?.ok)throw Error(out?.error||'未连接 MathPath。');return out;};
  const api=(action,body)=>send({kind:'bridge',action,body}).then(r=>r.data);
  const host=document.createElement('div');host.setAttribute('data-mathpath-board','');
  document.documentElement.append(host);
  const root=host.attachShadow({mode:'closed'});
  root.innerHTML='<link rel="stylesheet" href="'+chrome.runtime.getURL('board.css')+'"><link rel="stylesheet" href="'+chrome.runtime.getURL('vendor/katex/katex.min.css')+'">'+
    '<button class="launch" id="launch">课堂笔记</button><aside hidden aria-label="MathPath 课堂笔记"><header><div><small id="lesson"></small><strong>课堂笔记</strong></div><button id="review" aria-keyshortcuts="R" aria-expanded="false" title="按 R 回看课堂脉络">回看 <kbd>R</kbd></button><button id="hide" aria-keyshortcuts="Escape" aria-label="收起侧栏">收起 <kbd>Esc</kbd></button></header>'+
    '<div class="scroll"><details id="old" hidden><summary></summary><div></div></details><section id="map" hidden></section><section id="cards" aria-label="本堂摘记"></section><p id="empty">看到要记的板书时按 <kbd>W</kbd>，有问题时按 <kbd>Q</kbd>。按 <kbd>R</kbd> 回看已记的内容。</p></div>'+
    '<form id="form" hidden><label for="q">你的问题</label><textarea id="q" rows="2" maxlength="2000" placeholder="这一步为什么成立？"></textarea><button>发送</button></form>'+
    '<p id="status" role="status"></p><footer><button id="shot" aria-keyshortcuts="W">截图 <kbd>W</kbd></button><button id="ask" aria-keyshortcuts="Q">提问 <kbd>Q</kbd></button><button id="save" disabled>生成笔记</button></footer></aside>';
  const $=s=>root.querySelector(s),panel=$('aside'),list=$('#cards'),form=$('#form'),stage=$('#status'),review=$('#map'),old=$('#old');
  const node=(t,txt,parent)=>{const el=document.createElement(t);if(txt!==undefined)el.textContent=txt;if(parent)parent.append(el);return el;};
  const button=(parent,label,click)=>{const b=node('button',label,parent);b.type='button';b.onclick=click;return b;};
  const math=el=>globalThis.renderMathInElement?.(el,{delimiters:[{left:'$$',right:'$$',display:true},{left:'\\[',right:'\\]',display:true},{left:'\\(',right:'\\)',display:false},{left:'$',right:'$',display:false}],throwOnError:false,trust:false});
  const message=s=>{stage.textContent=s;};
  const vidId=crypto.randomUUID(),hash=async text=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(x=>x.toString(16).padStart(2,'0')).join('');
  let parentMeta={},activeKey='',context=null,items=new Map(),focused='',pinnedNote='',courseRun=0,notesAt=0,loading='',listRun=0,roomVersion=0;
  let reviewOpen=false,scrollTop=0,previousFocus=null,renderedKey='',oldKey='',captureBusy=false;
  const processing=new Map(), queue=[];
  let running=false,remoteOpen=false;const drafts=new Map();
  function video(){
    return [...document.querySelectorAll('video')].filter(v=>v.videoWidth&&v.getBoundingClientRect().width>0&&v.getBoundingClientRect().height>0)
      .sort((a,b)=>Number(!b.paused)-Number(!a.paused)||b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight)[0];
  }
  function rectangle(el){const b=el.getBoundingClientRect();return{x:b.left/innerWidth,y:b.top/innerHeight,w:b.width/innerWidth,h:b.height/innerHeight};}
  function info(){
    const rec=globalThis.MathPathRecording,local=rec.metadata(document),course=rec.courseLabel(document);
    const useParent=window!==window.top&&parentMeta.course&&!local.named;
    return {course:(useParent?parentMeta.course:course)||'',day:local.date||parentMeta.date||'',start:local.date?local.start||'':parentMeta.start||''};
  }
  async function ensureLesson(){
    const m=info();
    const visibleLabel=m.day?'':(document.querySelector('[aria-current="page"],[aria-selected="true"]')?.textContent||document.title).trim().slice(0,180);
    const base=JSON.stringify([m,location.origin,location.pathname,visibleLabel]),source=await hash(base);
    if(activeKey!==base){
      if(activeKey)drafts.set(activeKey,$('#q').value);
      activeKey=base;roomVersion++;context={...m,source};items=new Map();focused='';pinnedNote='';oldKey='';renderedKey='';notesAt=0;old.hidden=true;list.replaceChildren();$('#q').value=drafts.get(base)||'';$('#save').disabled=true;
      $('#lesson').textContent=[m.course,m.day,m.start].filter(Boolean).join(' · ')||'当前课堂';message('');draw();
    }
    return {ctx:context,key:base};
  }
  const stamp=s=>s===null||s===undefined?'':Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
  const currentSecond=()=>{const n=video()?.currentTime;return Number.isFinite(n)&&n>=0&&n<=86400?n:null;};
  function open(){
    if(panel.hidden){previousFocus=document.activeElement;panel.hidden=false;send({kind:'boardVisibility',open:true}).catch(()=>{});$('#launch').hidden=true;$('.scroll').scrollTop=scrollTop;}
  }
  function minimize(){
    if(panel.hidden)return;
    scrollTop=$('.scroll').scrollTop;panel.hidden=true;send({kind:'boardVisibility',open:false}).catch(()=>{});$('#launch').hidden=false;
    if(previousFocus?.isConnected&&previousFocus!==host)previousFocus.focus?.({preventScroll:true});
  }
  function displayMath(parent,text){
    if(window.MathPathDocument)window.MathPathDocument.render(parent,text);else parent.textContent=text;
    math(parent);
  }
  function select(id,jump=false){
    focused=id;
    for(const box of list.children)box.dataset.selected=String(box.dataset.id===id);
    if(jump){reviewOpen=false;toggleReview();list.querySelector('[data-id="'+id+'"]')?.scrollIntoView({block:'nearest'});}
  }
  function toggleReview(){
    $('.scroll').classList.toggle('review-mode',reviewOpen);review.hidden=!reviewOpen;list.hidden=reviewOpen;$('#empty').hidden=reviewOpen||!!items.size;
    $('#review').setAttribute('aria-expanded',String(reviewOpen));
    if(reviewOpen)globalThis.MathPathBoardMap.render(review,[...items.values()],focused,id=>select(id,true),id=>select(id));
  }
  function ask(id){
    open();if(id)select(id);
    form.hidden=false;form.querySelector('label').textContent=focused&&items.has(focused)?'围绕「'+(items.get(focused).title||items.get(focused).question||'这段板书')+'」提问':'你的问题';
    $('#q').focus();
  }
  function draw(){
    const rows=[...items.values()].sort((a,b)=>a.created-b.created||a.id.localeCompare(b.id));items=new Map(rows.map(r=>[r.id,r]));
    const signature=JSON.stringify(rows);
    if(signature!==renderedKey){
      const existing=new Map([...list.children].map(n=>[n.dataset.id,n]));
      for(const [i,r] of rows.entries()){
        let card=existing.get(r.id);if(!card){card=node('article',undefined,list);card.dataset.id=r.id;card.onclick=()=>select(r.id);}
        if(card.dataset.version===JSON.stringify(r))continue;
        card.dataset.version=JSON.stringify(r);card.replaceChildren();card.dataset.selected=String(r.id===focused);
        node('small',(r.kind==='question'?'问答':'板书')+' '+(i+1)+(r.second!=null?' · '+stamp(r.second):''),card);
        node('h3',r.kind==='question'?r.question:r.title||'当前板书',card);
        if(r.body)displayMath(node('div',undefined,card),r.body);
        if(r.uncertainty)node('p','待核对　'+r.uncertainty,card).className='uncertain';
        if(r.status!=='done'){node('p',r.error||(r.kind==='question'?'正在回答…':'正在整理板书…'),card);if(r.status==='failed')button(card,'重试',()=>schedule(context,activeKey,r,true));}
        if(r.kind==='capture'){
          const d=node('details',undefined,card);node('summary','查看原图',d);
          const ctx=context;
          d.ontoggle=async()=>{if(!d.open||d.querySelector('img'))return;try{const data=await api('boardImage',{...ctx,id:r.id});if(d.isConnected&&!d.querySelector('img')){const img=node('img',undefined,d);img.alt='本次截取的板书';img.src='data:image/jpeg;base64,'+data.jpeg;}}catch(e){message(e.message);}};
        }
        if(r.status==='done')button(card,'围绕这段提问',e=>{e.stopPropagation();ask(r.id);}).className='link';
      }
      renderedKey=signature;toggleReview();
    }
    $('#empty').hidden=rows.length>0||reviewOpen;
    $('#save').disabled=!rows.length||rows.some(r=>['pending','working'].includes(r.status));
  }
  async function lookup(ctx,key,force){
    if(!ctx.course){notesAt=Date.now();return;}if(!force&&Date.now()-notesAt<60000)return;
    notesAt=Date.now();const token=++courseRun;
    try{
      const result=await api(ctx.day?'datedNotes':'courseNotes',{course:ctx.course,date:ctx.day});
      if(key!==activeKey||token!==courseRun)return;
      const notes=result.notes.filter(n=>!ctx.start||!n.times?.length||n.times.includes(ctx.start));
      const sig=JSON.stringify([ctx,notes]);if(sig===oldKey)return;oldKey=sig;
      old.hidden=false;old.open=!!(ctx.day&&notes.length);old.querySelector('summary').textContent=notes.length?(ctx.day?'这堂课已有的笔记':'这门课已有的笔记')+' · '+notes.length:'关联已有笔记';
      const out=old.querySelector('div');out.replaceChildren();pinnedNote=ctx.day?notes[0]?.id||'':'';
      for(const [i,n] of notes.entries()){
        const detail=node('details',undefined,out);node('summary',n.title,detail);
        detail.ontoggle=async()=>{if(!detail.open||detail.dataset.loaded)return;detail.dataset.loaded='1';
          try{const v=await api('coursePreview',{course:ctx.course,id:n.id});if(!detail.isConnected)return;displayMath(node('div',undefined,detail),v.text);
            button(detail,'结合这篇提问',()=>{pinnedNote=n.id;focused='';ask();});
            button(detail,'打开笔记',()=>send({kind:'openCourseNotes',course:ctx.course,id:n.id}).catch(e=>message(e.message)));
          }catch(e){delete detail.dataset.loaded;message(e.message);}};
        if(i===0&&ctx.day)detail.open=true;
      }
      button(out,'打开笔记库',()=>send({kind:'openCourseNotes',course:ctx.course}).catch(e=>message(e.message)));
    }catch(e){if(key===activeKey){notesAt=0;message(e.message);}}
  }
  async function refresh(force=false){
    const {ctx,key}=await ensureLesson();if(loading===key&&!force)return;
    loading=key;const token=++listRun;
    lookup(ctx,key,force);
    try{
      let offset=0,more=true;
      while(more){const page=await api('boardList',{...ctx,offset});if(token!==listRun||key!==activeKey)return;
        for(const r of page.items){items.set(r.id,r);if(r.status==='pending')schedule(ctx,key,r);}
        offset+=page.items.length;more=page.more&&page.items.length>0;
      }
      draw();
    }catch(e){if(key===activeKey)message(e.message);}finally{if(token===listRun)loading='';}
  }
  function schedule(ctx,key,r,retry=false){
    const tag=key+r.id;if(processing.has(tag)||(!retry&&r.status!=='pending'))return;
    processing.set(tag,true);queue.push({ctx,key,r,tag});drain();
  }
  async function drain(){
    if(running)return;running=true;
    try{while(queue.length){
      const {ctx,key,r,tag}=queue.shift();
      try{const done=await api('boardProcess',{...ctx,id:r.id});if(key===activeKey){items.set(done.id,done);draw();}}
      catch(e){if(key===activeKey)message(e.message);}
      finally{processing.delete(tag);}
    }}finally{running=false;}
  }
  async function screenshot(){
    const v=video(),target=v||[...document.querySelectorAll('main canvas,canvas,main img')].filter(x=>x.getBoundingClientRect().width>200&&x.getBoundingClientRect().height>100).sort((a,b)=>b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight)[0];
    if(target){
      const w=v?v.videoWidth:(target.naturalWidth||target.width),h=v?v.videoHeight:(target.naturalHeight||target.height);
      if(w&&h){try{const k=Math.min(1,1520/w,1520/h),c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));c.getContext('2d').drawImage(target,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.88).split(',')[1];}catch{}}
    }
    const area=target||document.querySelector('main,[role=main]');
    host.style.setProperty('visibility','hidden','important');
    try{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      return (await send({kind:'boardVisible',rect:area?rectangle(area):{x:0,y:0,w:1,h:1}})).jpeg;
    }finally{host.style.removeProperty('visibility');}
  }
  async function capture(){
    if(captureBusy)return;captureBusy=true;
    try{const {ctx,key}=await ensureLesson(),second=currentSecond();const jpeg=await screenshot();open();message('已截图，正在整理…');
      const r=await api('boardCapture',{...ctx,second,jpeg});
      if(key===activeKey){const duplicate=items.has(r.id);items.set(r.id,r);select(r.id);reviewOpen=false;draw();toggleReview();message(duplicate?'这张板书已经记过。':'');list.querySelector('[data-id="'+r.id+'"]')?.scrollIntoView({block:'nearest'});}
      schedule(ctx,key,r,r.status==='failed');
    }catch(e){open();message(e.message);}finally{captureBusy=false;}
  }
  async function action(type){if(type==='minimize'){minimize();return;}open();try{await ensureLesson();if(type==='review'){reviewOpen=true;form.hidden=true;toggleReview();$('.scroll').scrollTop=0;}if(type==='ask')ask();if(type==='capture')await capture();await refresh();}catch(e){message(e.message);}}
  form.onsubmit=async e=>{e.preventDefault();const text=$('#q').value.trim();if(!text)return;
    const {ctx,key}=await ensureLesson(),submit=form.querySelector('button');submit.disabled=true;
    const requestId=form.dataset.question===text&&form.dataset.room===key?form.dataset.request:crypto.randomUUID();
    Object.assign(form.dataset,{question:text,room:key,request:requestId});
    try{const r=await api('boardQuestion',{...ctx,question:text,second:currentSecond(),note_id:pinnedNote,focus:focused,request_id:requestId});
      if(key===activeKey){items.set(r.id,r);if($('#q').value.trim()===text)$('#q').value='';form.hidden=true;reviewOpen=false;select(r.id);draw();toggleReview();list.lastElementChild?.scrollIntoView({block:'nearest'});}
      delete form.dataset.request;delete form.dataset.question;schedule(ctx,key,r,r.status==='failed');
    }catch(err){message(err.message);}finally{submit.disabled=false;}};
  $('#save').onclick=async()=>{const {ctx,key}=await ensureLesson();$('#save').disabled=true;
    try{const saved=await api('boardSave',ctx);if(key===activeKey){message('已保存「'+saved.title+'」');button(stage,'查看',()=>send({kind:'openCourseNotes',course:saved.course,id:saved.id}).catch(e=>message(e.message)));lookup(ctx,key,true);}}
    catch(e){message(e.message);}finally{draw();}};
  const forward=type=>send({kind:'boardFocus',action:type}).catch(e=>{open();message(e.message);});
  $('#launch').onclick=()=>forward('open');$('#shot').onclick=()=>capture();$('#ask').onclick=()=>ask();$('#hide').onclick=minimize;
  $('#review').onclick=()=>{reviewOpen=!reviewOpen;if(reviewOpen)form.hidden=true;toggleReview();if(reviewOpen)$('.scroll').scrollTop=0;};
  for(const name of ['click','pointerdown','keyup','keypress'])root.addEventListener(name,e=>e.stopPropagation());
  window.addEventListener('keydown',e=>{
    if(!e.isTrusted||e.isComposing||e.key==='Process')return;
    if(e.key==='Escape'&&(!panel.hidden||remoteOpen)){e.preventDefault();e.stopImmediatePropagation();if(!panel.hidden)minimize();else forward('minimize');return;}
    const path=e.composedPath(),inPanel=path.includes(host)||(e.target===window&&document.activeElement===host),input=inPanel?root.activeElement:path[0];
    if(input?.matches?.('input,textarea,select,[role=textbox]')||input?.isContentEditable){
      if(inPanel&&input===$('#q')&&e.key==='Enter'&&!e.shiftKey&&!e.ctrlKey&&!e.altKey){e.preventDefault();e.stopImmediatePropagation();form.requestSubmit();}
      if(inPanel)e.stopPropagation();return;
    }
    if(e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.repeat)return;
    const type={w:'capture',q:'ask',r:'review'}[e.key?.toLowerCase()];if(!type)return;
    e.preventDefault();e.stopImmediatePropagation();forward(type);
  },true);
  chrome.runtime.onMessage.addListener((m,s,reply)=>{
    if(m?.kind==='boardAction'){action(m.action);reply(true);}
    else if(m?.kind==='boardOpenState'){remoteOpen=m.open;}
    else if(m?.kind==='primaryClock'){host.hidden=m.clock?m.clock.video_id!==vidId:window.top!==window;}
    else if(m?.kind==='boardFrameRect'&&window.top===window){const frames=[...document.querySelectorAll('iframe')].filter(f=>{try{return new URL(f.src,location.href).origin===m.origin&&f.clientWidth>0&&f.clientHeight>0;}catch{return false;}});reply(frames.length===1?rectangle(frames[0]):null);}
  });
  document.addEventListener('fullscreenchange',()=>{const target=document.fullscreenElement;if(target&&target.tagName!=='VIDEO')target.append(host);else document.documentElement.append(host);});
  async function beat(){try{
    const v=video(),meta=window===window.top?globalThis.MathPathRecording.metadata(document):{};
    const r=await send({kind:'clock',clock:{...meta,course:window===window.top?globalThis.MathPathRecording.courseLabel(document):undefined,video_id:vidId,time:0,area:v?Math.min(1e9,v.clientWidth*v.clientHeight):0,playing:!!v&&!v.paused,caption:''}});
    parentMeta={course:r.course,date:r.date,start:r.start};host.hidden=r.primary?r.primary.video_id!==vidId:window.top!==window;
    if(!panel.hidden&&!host.hidden){const before=roomVersion;await ensureLesson();if(before!==roomVersion||[...items.values()].some(x=>x.status==='working')||Date.now()-notesAt>60000)await refresh();}
  }catch{}}
  setInterval(beat,2200);beat();
})();
