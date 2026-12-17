(() => {
  const $=id=>document.getElementById(id);
  const params=new URLSearchParams(location.search), course=params.get('course')||'';
  let notes=[], current='', revision=0, refreshId=0;
  const message=t=>{$('message').textContent=t;};
  function elem(tag,text,parent){const e=document.createElement(tag);e.textContent=text;parent.append(e);return e;}
  async function api(path,opts){const res=await fetch('/notes/library/'+path,{cache:'no-store',...opts});const data=await res.json();if(!res.ok)throw Error(typeof data.detail==='string'?data.detail:'笔记操作未完成。');return data;}
  const post=body=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  function list(){
    const out=$('list'),q=$('filter').value.trim().toLowerCase();out.replaceChildren();
    const visible=notes.filter(n=>(n.title+' '+n.course).toLowerCase().includes(q));
    if(!visible.length)elem('p',q?'没有匹配的笔记。':'还没有笔记。可以加入文件，或关联你平时写笔记的文件夹。',out);
    for(const n of visible){const b=elem('button',(n.course?n.course+' · ':'')+n.title,out);b.onclick=()=>open(n.id).catch(e=>message(e.message));}
  }
  async function refresh(){const token=++refreshId;const data=await api('list');if(token===refreshId){notes=data.notes;list();
    const linked=$('linked');linked.replaceChildren();
    for(const directory of data.folders||[]){const p=elem('p',directory+' ',linked),b=elem('button','取消关联',p);b.onclick=async()=>{try{await api('unlink',post({directory,course:''}));await refresh();}catch(e){message(e.message);}};}}}
  async function open(id){
    const token=++revision;current=id;$('reader').hidden=true;$('answer').replaceChildren();$('question').value='';
    const n=await api(id+'/read');if(token!==revision)return;
    $('reader').hidden=false;$('title').textContent=n.title;$('course').textContent=n.course||'尚未关联课程';
    const actions=$('actions');actions.replaceChildren();
    if(n.formats.includes('pdf')){const a=elem('a','打开 PDF',actions);a.href='/notes/library/'+id+'/pdf';a.target='_blank';a.rel='noopener';}
    const bind=elem('button',course?'关联到「'+course+'」':'设置课程',actions);
    bind.onclick=async()=>{const group=course||prompt('这篇笔记属于哪门课？',n.course);if(group===null)return;try{await api(id+'/course',post({course:group}));await refresh();if(current===id)await open(id);}catch(e){message(e.message);}};
    $('body').textContent=n.text||'未提取到可读正文。';
    if(window.renderMathInElement && n.formats[0]!=='tex')renderMathInElement($('body'),{throwOnError:false,trust:false,delimiters:[{left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false},{left:'\\(',right:'\\)',display:false}]});
    $('ask').hidden=!n.text;$('ask').nextElementSibling.hidden=!n.text;
    const url=new URL(location.href);url.searchParams.set('id',id);history.replaceState(null,'',url);
  }
  $('filter').oninput=list;
  $('source').textContent=course?'当前课程 · '+course:'当前笔记目录里的文件会自动出现在这里。';
  $('files').onchange=async()=>{
    const input=$('files');input.disabled=true;let added=0,last='';
    try{for(const f of input.files){const name=new URLSearchParams({name:f.name,course});const r=await api('import?'+name,{method:'POST',body:f});last=r.id;added++;}
      await refresh();if(last)await open(last);message('已接入 '+added+' 份笔记。');
    }catch(e){await refresh();message('已接入 '+added+' 份。'+e.message);}finally{input.value='';input.disabled=false;}
  };
  const pick=$('pick');
  function native(){pick.hidden=!window.pywebview?.api?.choose_notes_folder;}
  native();window.addEventListener('pywebviewready',native);
  pick.onclick=async()=>{const selected=await window.pywebview.api.choose_notes_folder();if(selected){$('directory').value=selected;$('folder-form').requestSubmit();}};
  $('folder-form').onsubmit=async e=>{e.preventDefault();try{await api('folders',post({directory:$('directory').value,course}));await refresh();$('folders').open=false;message('文件夹已关联。以后放进去的笔记也会出现。');}catch(error){message(error.message);}};
  $('ask').onsubmit=async e=>{e.preventDefault();const id=current,token=revision,b=e.target.querySelector('button');b.disabled=true;
    try{message('正在根据笔记回答…');const v=await api(id+'/ask',post({question:$('question').value}));if(token!==revision)return;
      $('answer').replaceChildren();elem('p',v.answer,$('answer'));elem('blockquote',v.quote,$('answer'));message('');
    }catch(error){if(token===revision)message(error.message);}finally{b.disabled=false;}};
  window.addEventListener('focus',()=>refresh().catch(e=>message(e.message)));
  refresh().then(()=>params.get('id')&&open(params.get('id'))).catch(e=>message(e.message));
})();