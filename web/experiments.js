globalThis.MathPathExperiments=function(view){
  'use strict';
  const {$,item,own,select,model,mark}=view;
  const A=globalThis.MathPathAlign, P=globalThis.MathPathPriority;
  let saved,proofs,stats,items,summary,position=0,left=true;
  const toggle=(id,value)=>$(id).setAttribute('aria-pressed',String(value));
  const witness=globalThis.MathPathWitnessView({$,item});
  const caption=k=>k===null?'未读出步号':k===0?'五步均无误':'首错为第 '+k+' 步';
  const label=s=>{
    const m=s.match(/^\s*首错\s*[=＝]\s*([0-5])(?!\d)/u);
    return m?Number(m[1]):null;
  };
  function shown(i){
    const group=proofs[i];
    return group[(Boolean(i%2)===left)?'r':'v'];
  }
  function reveal(answer=null){
    const idx=Number($('proofTopic').value),record=shown(idx);
    const part=record.target,id=proofs[idx].key+(part?'v':'r');
    $('proofHeading').textContent=(answer===null?'参考判断':answer===part?'判断一致':'再看这一步')+' · '+caption(part);
    $('proofWitness').textContent=part?record.witness:'这份参考稿的每一步都符合题设。可以切换到同题的另一稿，看看只改一步会怎样。';
    $('proofOut').replaceChildren();
    for(const mode of ['quick','team']){
      const response=record[mode],box=item('div',undefined,$('proofOut'));
      const guess=label(response.finding);
      const row=item('div',undefined,box);row.className='methodHead';
      item('strong',(mode==='quick'?'快速':'四岗')+' · '+caption(guess),row)
        .className=guess===part?'agreed':'issue';
      item('small',response.seconds.toFixed(1)+' 秒',row);
      item('p',response.finding,box);
      const note=mode==='quick'&&id==='B4v'?
        '核对提示 · 二维例子成立，最小性不成立。一维空间取零算子，U 为零空间、W 为整个空间就有反例。':
        mode==='quick'&&id==='C2r'?
        '核对提示 · 展开复核依据可见，例串 11011010000 末位为 0，与“首尾均 1”不符。换成 11000001011，首尾均为 1，恰有两对相邻的 1。':'';
      if(note)item('aside',note,box).className='checkNote';
      const d=item('details',undefined,box);
      item('summary','查看复核依据',d);
      item('p',response.check,d);
      const before=item('details',undefined,box);
      before.className='beforeAudit';
      const status={gap:'复核指出论证缺口',counterexample_candidate:'复核提出候选反例',survived_check:'通过本次有限复核'};
      item('summary',(mode==='quick'?'初稿':'两路合稿')+' · '+status[response.verdict],before);
      item('p',response.draft,before);
    }
    Array.from($('proofSteps').children).forEach((b,i)=>{
      b.classList.toggle('selectedError',i+1===part);
      b.setAttribute('aria-pressed',String(i+1===answer));
    });
    toggle('proofOk',answer===0);
    if(matchMedia('(max-width:760px)').matches && !$('studies').hidden)$('proofHeading').scrollIntoView({block:'start'});
  }
  function proof(){
    const idx=Number($('proofTopic').value);
    const g=proofs[idx],r=shown(idx);
    toggle('proofLeft',left);toggle('proofRight',!left);
    $('proofQuestion').textContent=g.question;
    $('proofSteps').replaceChildren();$('proofOut').replaceChildren();
    r.lines.forEach((line,i)=>{
      const b=item('button',undefined,$('proofSteps'));
      item('span',String(i+1),b);item('span',line,b);
      b.onclick=()=>reveal(i+1);b.setAttribute('aria-pressed','false');
    });
    toggle('proofOk',false);
    $('proofHeading').textContent='先看推导，再看复核';
    $('proofWitness').textContent='两个模式都看不到参考答案。快速模式起草后直接复核，四岗模式会并行尝试两路，再合稿、复核。';
    const box=$('proofOut');
    for(const mode of ['quick','team']){
      const x=stats[mode],row=item('div',undefined,box);
      item('strong',mode==='quick'?'快速推演':'四岗协作',row);
      item('p','错稿定位 '+x.loc+' / '+proofs.length+'，正确稿误报 '+x.falseAlarms+' 份。',row);
      item('p','平均等待 '+x.avg.toFixed(1)+' 秒。',row).className='secondary';
    }
  }
  function prepareProof(){
    if(proofs)return;
    proofs=saved.proofs;
    proofs.forEach((t,i)=>$('proofTopic').add(new Option(t.key+'　'+t.title,String(i))));
    const code=new URLSearchParams(location.search).get('case');
    const exact=proofs.findIndex(g=>code===g.key+'v'||code===g.key+'r');
    const start=exact<0?proofs.findIndex(g=>g.key==='C3'):exact;
    if(exact>=0)left=code.endsWith('r')===Boolean(start%2);
    $('proofTopic').value=String(Math.max(start,0));stats={};
    for(const m of ['quick','team']){
      const gold=proofs.map(g=>g.r[m]),altered=proofs.map(g=>g.v);
      const all=proofs.flatMap(g=>[g.r[m],g.v[m]]);
      stats[m]={loc:altered.filter(r=>label(r[m].finding)===r.target).length,
        falseAlarms:gold.filter(r=>label(r.finding)>0).length,
        avg:all.reduce((v,r)=>v+r.seconds,0)/all.length,
        gaps:all.filter(r=>r.verdict==='gap').length,
        cost:all.reduce((v,r)=>v+r.tokens,0)};
    }
    $('timeSummary').textContent='全部 '+(proofs.length*2)+' 份稿件。每份快速推演发起 2 次逻辑请求，四岗发起 4 次。'+
      '平均等待时间分别为 '+stats.quick.avg.toFixed(1)+' 秒和 '+stats.team.avg.toFixed(1)+' 秒。'+
      '四岗成功请求的接口报告总词元数为快速的 '+(stats.team.cost/stats.quick.cost).toFixed(2)+' 倍。'+
      '复核指出论证缺口的核对稿有快速 '+stats.quick.gaps+' 份、四岗 '+stats.team.gaps+' 份。';
    $('proofTopic').onchange=proof;
    $('proofLeft').onclick=()=>{left=true;proof();};
    $('proofRight').onclick=()=>{left=false;proof();};
    $('proofOk').onclick=()=>reveal(0);
    $('showProof').onclick=()=>reveal();
  }
  function ready(){
    if(items)return;
    items=[];
    const evaluated=saved.rounds.map((group,k)=>{
      const matches=A.align(group.statements,group.reviews.map(reason=>({reason})),[],model);
      matches.forEach((match,i)=>items.push({match,k,i,flags:A.flags(match)}));
      return P.measure(matches,group.targets);
    });
    summary=P.aggregate(evaluated);
    $('priorityBudget').textContent='同样多查 '+summary.extra+' 条，能发现几处错配？';
    $('priorityIntro').textContent='共 '+summary.n+' 条意见，排序器错配 '+summary.errors+' 条。原有提醒覆盖其中 '+
      summary.existingErrors+' 条。三种方法各从其余意见中再查 '+summary.extra+' 条。';
    const changed=items.filter(t=>t.match.index!==t.match.independent);
    const fixed=changed.filter(t=>t.match.index===saved.rounds[t.k].targets[t.i]).length;
    const lost=changed.filter(t=>t.match.independent===saved.rounds[t.k].targets[t.i]).length;
    const matched=summary.n-summary.errors;
    $('priorityJoint').textContent='用相同的排序器，逐条找回 '+(matched-fixed+lost)+' 条，整轮找回 '+matched+' 条。';
    $('priorityReassign').textContent='整轮分配改对 '+fixed+' 条，改错 '+lost+' 条。只有每句恰好对应一条意见时，才适合这样分配。';
    const rows=[['方法分歧',summary.added],['最小分差',summary.closest],['随机期望',summary.expected]];
    for(const [name,count] of rows){
      const row=item('div',undefined,$('priorityBars'));row.className='barLine';
      item('span',name,row);
      const track=item('span',undefined,row);track.className='track';
      item('span',undefined,track).style.width=100*count/Math.max(1,summary.extra)+'%';
      item('strong',(Number.isInteger(count)?count:count.toFixed(2))+' 条',row);
    }
    $('priorityFoot').textContent='新增提醒中有 '+summary.extraCorrect+' 条原本就配对正确。两种方法有分歧时，仍需读原句判断。';
    const select=$('prioritySet');
    for(const o of select.options){
      const n=o.value==='all'?summary.n:o.value==='different'?summary.disagreement:summary.extra;
      o.textContent+='　'+n+' 条';o.disabled=!n;
    }
    if(!summary.extra)select.value=summary.disagreement?'different':'all';
    select.onchange=()=>{position=0;example();};
    const focus=new URLSearchParams(location.search).get('item');
    if(focus)locate(focus,false);
  }
  function locate(key,repaint=true){
    const chosen=items.find(t=>saved.rounds[t.k].id+'-'+(t.i+1)===key);
    if(!chosen)return;
    $('prioritySet').value=chosen.flags.additional?'extra':chosen.flags.different?'different':'all';
    position=subset().indexOf(chosen);
    if(repaint){
      example();
      $('priorityReason').setAttribute('tabindex','-1');
      $('priorityReason').focus({preventScroll:true});
      if(matchMedia('(max-width:760px)').matches)$('priorityExample').scrollIntoView({block:'start'});
    }
  }
  function subset(){
    const filter=$('prioritySet').value;
    return items.filter(t=>filter==='all'||(filter==='extra'?t.flags.additional:t.flags.different));
  }
  function tryFraction(g){
    const out=$('wordingOut');
    out.hidden=!out.hidden;
    $('tryFraction').setAttribute('aria-expanded',String(!out.hidden));
    if(out.hidden)return;
    const queries=g.reviews.map((reason,i)=>({reason:i===7?reason.replace('八分之一','1/8'):reason}));
    const original=items.filter(t=>saved.rounds[t.k]===g).map(t=>t.match);
    const now=A.align(g.statements,queries,[],model);
    const hits=rows=>rows.filter((t,i)=>t.index===g.targets[i]).length;
    const pair=rows=>[7,11].map(i=>rows[i].index+1).join('、');
    out.replaceChildren();
    item('strong','只改第 8 条意见，重新配对全部 12 句',out);
    item('p','改写后 · '+queries[7].reason,out);
    item('p','第 8、12 条意见原先指向第 '+pair(original)+' 句，现在指向第 '+pair(now)+
      ' 句。整轮命中从 '+hits(original)+' 条变为 '+hits(now)+' 条。',out);
    item('small','这是看过结果后的单例分析。上面的实验统计仍用原文。',out);
  }
  function example(delta=0){
    const list=subset();
    position=(position+delta+list.length)%list.length;
    const {match:m,k,i,flags}=list[position],g=saved.rounds[k];
    $('priorityPrev').disabled=$('priorityNext').disabled=list.length<=1;
    $('priorityPos').textContent=(position+1)+' / '+list.length;
    $('priorityTag').textContent=g.id+'　意见 '+(i+1)+(flags.additional?'　新增提醒':flags.existing?'　原有提醒':'');
    $('priorityReason').textContent=g.reviews[i];
    const dl=$('priorityClaims');dl.replaceChildren();
    function show(name,j,words){
      item('dt',name+' · 第 '+(j+1)+' 句',dl);
      mark(item('dd',undefined,dl),g.statements[j],words);
    }
    show(flags.different?'排序器':'两种方法都选',m.index,m.words);
    if(flags.different)show('字符匹配（TF-IDF）',m.lexical,m.lexicalWords);
    $('priorityTie').textContent=(m.tie?'排序器有同分方案。':'')+(m.lexicalTie?'字符匹配有同分方案。':'');
    const answer=$('priorityTruth'),button=$('priorityReveal');
    answer.hidden=true;answer.replaceChildren();
    $('wordingStudy').hidden=true;$('wordingOut').hidden=true;
    $('tryFraction').setAttribute('aria-expanded','false');
    $('tryFraction').onclick=()=>tryFraction(g);
    button.textContent='对照原关联';button.setAttribute('aria-expanded','false');
    button.onclick=()=>{
      const j=g.targets[i],correct=j===m.index,notice=correct?'排序器命中原关联':j===m.lexical?'字符匹配命中原关联':'两种方法都未命中';
      answer.hidden=!answer.hidden;button.textContent=answer.hidden?'对照原关联':'收起原关联';
      button.setAttribute('aria-expanded',String(!answer.hidden));
      answer.replaceChildren();
      $('wordingStudy').hidden=answer.hidden||g.id!=='T19'||i!==7;
      if(!answer.hidden){
        item('strong',notice+' · 第 '+(j+1)+' 句',answer);
        item('p',g.statements[j],answer);
        if(g.id==='T14'&&[3,10].includes(i))item('small','核对线索 · 这两句都谈补集。区分右陪集 Hg 和左陪集 gH，就能看出排序器已经配对正确。',answer);
        if(g.id==='T19'&&i===7)item('small','核对线索 · 原句谈到达概率的公差，另一句算的是期望吸收时间。',answer);
      }
    };
  }
  $('seeWalk').onclick=()=>locate('T19-8');
  $('seeCoset').onclick=()=>locate('T14-4');
  $('priorityPrev').onclick=()=>example(-1);
  $('priorityNext').onclick=()=>example(1);
  $('tabProof').onclick=()=>select('compare');
  $('tabTriage').onclick=()=>select('priority');
  $('backRoles').onclick=()=>select('round');$('backPairs').onclick=()=>select('pair');
  $('ownTriage').onclick=own;
  function show(mode){
    if(!saved)saved=JSON.parse($('studyData').textContent);
    const audit=mode==='compare';
    toggle('tabProof',audit);toggle('tabTriage',!audit);
    $('proofStudy').hidden=!audit;$('priorityStudy').hidden=audit;
    $('studyTitle').textContent=audit?'结论相同，推导过程也正确吗？':'核对时间有限，先查哪些配对？';
    if(audit){
      const direct=!proofs && new URLSearchParams(location.search).get('case');
      prepareProof();proof();
      witness.start(saved.rules);
      if(direct==='construction'){
        $('witnessStudy').open=true;
        requestAnimationFrame(()=>$('witnessStudy').scrollIntoView({block:'start'}));
      }
      if(direct && proofs.some(g=>direct===g.key+'r'||direct===g.key+'v'))reveal();
    }else{ready();example();}
  }
  return {show,reset(){
    left=true;position=0;$('witnessStudy').open=false;
    if(proofs)$('proofTopic').value=String(Math.max(0,proofs.findIndex(g=>g.key==='C3')));
    if(items)$('prioritySet').value=summary.extra?'extra':summary.disagreement?'different':'all';
  }};
};
