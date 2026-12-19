// Standalone reader for the paired merge study. All material is static and public.
globalThis.MathPathEvidence=function(view){
  'use strict';
  const {$,item,read,back}=view;
  let topic,version,step,db;
  const key=()=>topic.key+version;
  const add=(tag,text,parent,cls)=>{
    const el=item(tag,text,parent);if(cls)el.className=cls;return el;
  };
  function list(parent,lines,focus){
    const ol=add('ol',undefined,parent);
    lines.forEach((s,j)=>add('li',s,ol,focus.includes(j+1)?'selected':''));
  }
  function display(entry,mode,n,parent){
    const c=add('article',undefined,parent,'proofCard');
    const caption={old:'原合稿',trace:'分步合稿',long:'仅要求扩写'}[mode];
    const heading=add('div',undefined,c,'proofHead');
    add('h2',caption,heading);
    const anchors=entry.anchors[n];
    const count=entry.anchors.filter(t=>t.length).length;
    add('span',entry.anchors.length>1?'给出依据 '+count+' / 5 步':(count?'给出判错依据':'依据待补'),heading);
    if(anchors.length){
      add('p',anchors.map(i=>entry.lines[i-1]).join('\n'),c,'proofFound');
    }else{
      add('p','按本题判据，正文没有明确写出这一步的理由。可展开全文核对。',c,'proofMiss');
    }
    const details=add('details',undefined,c);
    add('summary','查看完整正文 · '+entry.size+' 字符',details);
    list(details,entry.lines,anchors);
    if(mode==='trace'){
      const alerts=globalThis.MathPathStepNotes.inspect(entry.packet?.argument??entry.text,topic.steps.length);
      if(alerts[step-1].warning==='brief'){
        add('p','文字提示　这一步可能只有判断，可以展开下方引用核对。',c,'secondary');
      }
    }
    if(entry.packet){
      const open=add('button','逐条查看复核意见 →',c,'linkbutton');
      open.type='button';
      open.onclick=()=>{
        $('stepError').textContent='';
        try{read(entry.packet,topic.title+' · '+caption);}
        catch(err){$('stepError').textContent=err.message;}
      };
    }
  }
  function switchTo(n){
    step=n;
    const row=db.rounds[key()],valid=version==='r',index=valid?n-1:0;
    for(const b of $('stepOptions').children)b.setAttribute('aria-pressed',String(Number(b.value)===n));
    $('stepSentence').textContent=valid?topic.steps[n-1]:topic.variant;
    $('stepExpected').textContent=(valid?'核对要点　':'判错依据　')+(valid?topic.criteria[n-1]:topic.check);
    const context=$('stepContext');context.replaceChildren();
    list(context,topic.steps.map((s,i)=>!valid&&i+1===topic.changed?topic.variant:s),[n]);
    const cols=$('stepColumns');cols.replaceChildren();
    for(const mode of ['old','trace'])display(row[mode],mode,index,cols);
    const refs=row.trace.slots[n-1];
    $('stepTrail').textContent='第 '+n+' 步在分步合稿中引用了什么？';
    $('stepTrailInfo').textContent=refs.notes.length?refs.notes.join('。')+'。请展开初稿自行核对。':
      '这里只展示合稿注明的初稿原句。请对照上方核对要点，检查这些句子能否支撑该步。';
    const quotes=$('stepQuotes'),full=$('stepFull');
    quotes.replaceChildren();full.replaceChildren();
    for(const k of ['P','X']){
      const label=k==='P'?'主攻':'探索';
      const picked=refs.refs.filter(r=>r.startsWith(k)).map(ref=>Number(ref.slice(1)));
      if(picked.length){
        const quote=add('blockquote',undefined,quotes);
        for(const id of picked){
          add('strong',label+' · 第 '+id+' 句',quote);
          add('p',row[k][id-1],quote);
        }
      }
      const box=add('section',undefined,full);
      add('h2',label,box);list(box,row[k],picked);
    }
    $('stepLength').hidden=!valid;
    $('stepVerbose').replaceChildren();
    if(valid)display(row.long,'long',index,$('stepVerbose'));
    $('stepOriginals').open=$('stepLength').open=false;
  }
  function choose(id,type,requested=0){
    topic=db.topics.find(t=>t.key===id)||db.topics[0];
    version=type==='v'?'v':'r';
    $('stepTopic').value=topic.key;
    $('stepGood').setAttribute('aria-pressed',String(version==='r'));
    $('stepBad').setAttribute('aria-pressed',String(version==='v'));
    $('stepQuestion').textContent=topic.question;
    $('stepError').textContent='';
    const buttons=$('stepOptions');buttons.replaceChildren();
    const row=db.rounds[key()];
    for(const n of version==='r'?[1,2,3,4,5]:[topic.changed]){
      const button=add('button','第 '+n+' 步'+(version==='v'?' · 改动处':''),buttons);
      button.value=String(n);button.type='button';button.onclick=()=>switchTo(n);
    }
    const changed=row.trace.anchors.findIndex((a,i)=>!!a.length!==!!row.old.anchors[i].length);
    const defaultStep=changed<0?1:changed+1;
    switchTo(version==='v'?topic.changed:Number.isInteger(requested)&&requested>0&&requested<=5?requested:defaultStep);
  }
  function show(params){
    if(!db){
      db=JSON.parse($('studyData').textContent).revision;
      for(const t of db.topics)$('stepTopic').add(new Option(t.key+'　'+t.title,t.key));
      $('stepTopic').onchange=()=>choose($('stepTopic').value,version);
      $('stepGood').onclick=()=>choose(topic.key,'r',version==='v'?topic.changed:step);
      $('stepBad').onclick=()=>choose(topic.key,'v');
      $('stepsToRoles').onclick=back;
      globalThis.MathPathRecompute({db,$,item,jump:(key,n)=>{
        choose(key,'r',n);
        $('stepTitle').focus({preventScroll:true});
        $('stepTitle').scrollIntoView({block:'start'});
      }});
    }
    const id=params?.get('item');
    const selected=typeof id==='string'&&Object.hasOwn(db.rounds,id)?id:(topic?key():db.topics[0].key+'r');
    choose(selected.slice(0,2),selected[2],Number(params?.get('step'))||(!id?step:0));
    window.scrollTo(0,0);
  }
  return {show};
};
