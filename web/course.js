// IDs specify a controlled deletion and score the output. Only the surviving
// text goes into the shared ranker. Development and held-out groups are separate.
globalThis.MathPathCourse=function(options){
  'use strict';
  const {$,item,R,model,mark,openOwn}=options;
  const A=globalThis.MathPathAlign,G=globalThis.MathPathSourceGuard;
  let data,lessons,packet,one,joint,selected=4,revealed=false,missing=false,loaded=false;
  function ensure(){
    if(data)return;
    data=JSON.parse($('studyData').textContent);
    lessons=data.exercises;
    const {questions,reasons}=lessons;
    packet=A.progress({schema:'mathpath-review-progress-1',mode:'complete',rowBase:1,
      statements:questions.map(q=>q.question),reviews:reasons.map(reason=>({reason,claim:''})),ids:[],pins:[]});
    const compute=mode=>A.align(packet.statements,packet.reviews,[],model,mode).map(r=>r.index);
    one=compute('independent');joint=compute('complete');
    for(const [i,text]of reasons.entries()){
      const btn=item('button',undefined,$('lessonList'));
      btn.type='button';btn.className='exerciseRow';
      const line=item('span',undefined,btn);
      item('b',String(i+1).padStart(2,'0'),line);item('span',text,line);
      for(const n of [one[i],joint[i]])item('span','题 '+(n+1),btn);
      btn.setAttribute('aria-label','解析 '+(i+1)+'，逐条选题 '+(one[i]+1)+'，整轮选题 '+(joint[i]+1)+'。'+text);
      btn.onclick=()=>{
        selected=i;draw();
        if(innerWidth<=700)$('lessonRead').scrollIntoView({block:'nearest'});
      };
    }
    $('omissionTopic').replaceChildren();
    for(const [name,topics]of [['开发材料',data.rounds],['留出检验',data.sourceCheck.heldout]]){
      const group=item('optgroup',undefined,$('omissionTopic'));group.label=name;
      group.replaceChildren(...topics.map(g=>new Option(g.id+' · '+g.topic,g.id)));
    }
    $('omissionItem').replaceChildren(...Array.from({length:12},(_,i)=>new Option('第 '+(i+1)+' 条',String(i+1))));
  }
  function draw(){
    const {questions,reasons,targets}=lessons;
    const i=selected,gold=targets[i],source=one[i],match=joint[i];
    for(const [j,b] of [...$('lessonList').children].entries()){
      b.setAttribute('aria-pressed',String(i===j));
      for(const [pos,a]of [[1,one],[2,joint]]){
        const el=b.children[pos],correct=a[j]===targets[j];
        el.textContent='题 '+(a[j]+1)+(revealed?(correct?' ✓':' ×'):'');
        el.className=revealed?(correct?'isRight':'isWrong'):'';
      }
    }
    const count=a=>a.filter((j,k)=>j===targets[k]).length;
    $('lessonScore').textContent=revealed?'逐条 '+count(one)+' / 6　整轮 '+count(joint)+' / 6':'';
    $('revealLessons').setAttribute('aria-pressed',String(revealed));
    $('revealLessons').textContent=revealed?'隐藏原题号':'对照原题';
    $('lessonFocus').textContent='解析 '+(i+1)+(revealed?'　·　原题 '+(gold+1):'');
    $('answerText').textContent=reasons[i];
    const compare=$('lessonCompare');
    compare.replaceChildren();
    for(const [title,n]of source===match?[['两种方法都选',match]]:[['逐条查找',source],['整轮配对',match]]){
      const row=item('div',undefined,compare);
      const label=item('b',title+'　题 '+(n+1),row);
      if(revealed){label.append(gold===n?'　与原题一致':'　与原题不同');label.className=gold===n?'isRight':'isWrong';}
      item('p',questions[n].question,row);
    }
    $('connection').textContent=i===4?
      '解析 4 也选了题 3，而且给出了具体的核向量。六道题各有一条解析，整轮配对把题 3 留给了解析 4。':
      i===3?'这条解析逐个计算向量的像。对照解析 5，那一条讨论的是空间的维数。':
      '两种方法在这里选了同一题。选解析 5，看看两条解析同时选中题 3 时会发生什么。';
    $('practiceQuestion').textContent='回到原题练习'+(revealed?' · 题 '+(gold+1):'');
  }
  $('revealLessons').onclick=()=>{revealed=!revealed;draw();};
  $('practiceQuestion').onclick=()=>{
    const j=lessons.targets[selected],q=lessons.questions[j];
    $('exerciseNumber').textContent='秩与零度　·　题 '+(j+1);
    $('exerciseSetting').textContent=[0,2,3,4].includes(j)?
      '设 T(x,y,z) = (x+z, y+z)，A 为它的标准矩阵，k = (−1,−1,1)，e₁、e₂ 是前两个标准基向量。':'';
    $('exercisePrompt').textContent=q.question;
    const list=$('exerciseChoices'),note=$('exerciseResponse');
    list.replaceChildren();note.textContent='';
    q.options.forEach((option,i)=>{
      const b=item('button',String.fromCharCode(65+i)+'　'+option,list);
      b.type='button';b.setAttribute('aria-pressed','false');
      b.onclick=()=>{
        for(const el of list.children)el.setAttribute('aria-pressed',String(el===b));
        const ok=i===q.correct;
        note.className=ok?'isRight':'isWrong';
        note.textContent=ok?'答对了。'+lessons.reasons[selected]:'再想一想。可以关闭练习，回看解析后再试。';
      };
    });
    $('exerciseDialog').showModal();
  };
  $('exportExercises').onclick=()=>{
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(packet,null,2)+'\n'],{type:'application/json'}));
    link.download='MathPath-rank-nullity.json';link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1500);
  };
  function omission(){
    const key=$('omissionTopic').value,i=Number($('omissionItem').value)-1;
    const t=(key.startsWith('V')?data.sourceCheck.heldout:data.rounds).find(g=>g.id===key);
    const target=t.targets[i],q=t.reviews[i];
    const indices=t.statements.map((_,j)=>j).filter(j=>!missing||j!==target);
    const result=R.rank(q,indices.map(j=>t.statements[j]),model);
    const decision=G.decide(result,globalThis.MathPathSourceModel,{cautious:true});
    const first=indices[result.items[0].index];
    $('omissionLabel').textContent=(key.startsWith('V')?'留出检验　':'开发材料　')+t.id+'　·　意见 '+(i+1);
    $('omissionText').textContent=q;
    $('omissionSourceTitle').textContent='对应原句 '+(target+1)+(missing?'　·　已拿掉':'　·　在候选中');
    $('omissionSource').textContent=t.statements[target];
    $('omissionSource').classList.toggle('removedText',missing);
    $('omitReference').textContent=missing?'放回原句':'拿掉原句';
    $('omitReference').setAttribute('aria-pressed',String(missing));
    $('candidateCount').textContent='当前有 '+indices.length+' 句';
    $('omissionCandidate').textContent='文字排序首位　·　原稿第 '+(first+1)+' 句';
    $('omissionFirst').replaceChildren();mark($('omissionFirst'),t.statements[first],result.items[0].words);
    for(const [id,on] of [['standardAdvice',result.highlight],['carefulAdvice',decision.highlight]]){
      $(id).textContent=on?'优先核对第 '+(first+1)+' 句':result.signal?'保留候选，不突出单句':'没有明显的文字关联';
      $(id).className=on?'advised':'deferred';
    }
    let note=missing?'出处已拿掉。':first===target?'第一句与原关联一致。':'原句还在，但首位指向了另一句。';
    if(decision.highlight)note+=missing?'谨慎提示也受相近措辞影响。这次仍突出了一句，不能据此确认出处。':
        first===target?'两种规则都提示读者先核对这一句。':'两种规则都保留了错误的首选。';
    else if(result.highlight)note+=missing?'共同措辞仍让普通提示突出一句。谨慎提示只展示相关候选。':
      first===target?'谨慎提示也可能放弃正确的推荐。':'谨慎提示没有突出这个首选。';
    else note+='两种规则都没有突出单句，可展开候选检查相近措辞。';
    $('omissionExplain').textContent=note;
    $('omissionOptions').replaceChildren(...result.items.map(f=>{
      const k=indices[f.index],li=document.createElement('li');
      const label=item('b','原稿 '+(k+1)+'　·　'+f.score.toFixed(2)+' 分'+(target===k?'　原关联':''),li);
      if(k===target)label.className='isRight';
      mark(item('p',undefined,li),t.statements[k],f.words);return li;
    }));
    const r=data.sourceCheck;
    {
      const a=r.missing,b=r.present;
      $('guardReport').textContent='留出检验共 '+a.n+' 条新意见。删去出处时，普通提示突出 '+a.eligible.shown+
        ' 次，谨慎提示突出 '+a.cautious.shown+' 次。删去其他句、保留出处的 '+b.n+' 次查询中，正确突出分别为 '+
        b.eligible.correct+' 次和 '+b.cautious.correct+' 次。多种删法共用原文。';
      const m=r.averages;
      $('guardMatched').textContent='如果两种方法提示同样多呢？在原句在场和缺失各半的 576 次查询中，各挑出 '+m.k+
        ' 条。按前两名分差挑选，平均找对 '+m.gap.correct.toFixed(1)+' 条。按谨慎提示的模型得分挑选，平均找对 '+
        m.learned.correct.toFixed(1)+' 条。这是 11 种删法的均值。单条查找用固定阈值，没有数量限制。';
    }
  }
  $('omitReference').onclick=()=>{missing=!missing;omission();};
  $('omissionTopic').onchange=$('omissionItem').onchange=()=>{omission();};
  function show(source=false,params){
    ensure();
    $('openExercises').setAttribute('aria-pressed',String(!source));
    $('openOmission').setAttribute('aria-pressed',String(source));
    $('exerciseView').hidden=source;$('omissionView').hidden=!source;
    if(source){
      if(!loaded){
        const found=/^([TV](?:0[1-9]|1[0-9]|2[0-4]))-([1-9]|1[0-2])$/.exec(params?.get('item')||'');
        $('omissionTopic').value=found?found[1]:'T14';$('omissionItem').value=found?found[2]:'4';
        missing=params?.get('drop')==='1';loaded=true;
      }
      omission();
    }else draw();
  }
  $('openExercises').onclick=()=>show(false);
  $('openOmission').onclick=()=>show(true);
  $('tryOwn').onclick=openOwn;
  return {show};
};
