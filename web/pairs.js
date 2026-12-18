globalThis.MathPathPairs = function (view) {
  'use strict';
  const {$,item,model,R,lookup,own}=view;
  const A=globalThis.MathPathAlign, {claims,prompts}=globalThis.MathPathExamples;
  const letter=index=>'ABCD'[index], order=[2,0,1,3];
  let active=0, examples=[], batch=[], rows=[], raw=null;
  const pressed=(button,value)=>button.setAttribute('aria-pressed',String(value));
  const button=(parent,text,callback)=>{
    const el=item('button',text,parent);
    el.type='button';el.onclick=callback;return el;
  };
  const score=n=>n.toFixed(2);
  function explain(i) {
    const row=examples[i], {independent:first,index:last}=row;
    for(const [k,el] of Array.from($('storyRows').children).entries()) pressed(el,k===i);
    const changed=first!==last, supported=row.signal && !row.tie;
    $('storyHead').textContent=!row.hasSignal?'逐条线索不足，整轮选 '+letter(last):
      changed?'从 '+letter(first)+' 改配到 '+letter(last):
      '两种查法都选 '+letter(last);
    const competing=examples.findIndex((r,j)=>i!==j && r.index===first);
    $('storyClaims').replaceChildren();
    const candidates=[first,last];
    if(changed) {
      const other=examples[competing];
      const gap=other.scores[first]+row.scores[last]-row.scores[first]-other.scores[last];
      const local=other.scores[first]-other.scores[last];
      $('storyExplain').textContent='第 '+(competing+1)+' 条配 '+letter(first)+' 比配 '+letter(last)+
        ' 高 '+score(local)+' 分，第 '+(i+1)+' 条的分差只有 '+score(row.loss)+'。'+
        (gap<1e-10?'两种分法总分相同。':'把 '+letter(first)+' 留给第 '+(competing+1)+' 条，总分多 '+score(gap)+'。');
    } else {
      $('storyExplain').textContent=(row.hasSignal?'第 '+(i+1)+' 条的首选和整轮分配一致。':
        '这条意见缺少清楚的文字线索，整轮结果还需核对。')+'下面列出得分最高的两句。';
      candidates[1]=row.next;
    }
    for(const index of candidates) {
      item('dt',letter(index)+'　'+score(row.scores[index])+' 分',$('storyClaims'));
      item('dd',claims[index],$('storyClaims'));
    }
    const target=order[i];
    $('storyCaution').textContent=(target===last?'与预设目标 '+letter(target)+' 一致。':
      '预设目标是 '+letter(target)+'，这次配错了。')+
      (row.tie?'存在另一种同分配对，请核对。':!row.signal?'这对缺少共同字对、数字或变量，请核对原文。':'分数只表示文字关联。');
    $('storyCaution').classList.toggle('issue',!supported||target!==last);
    $('fromStory').onclick=()=>lookup(row.reason);
  }

  function story() {
    const mask=Number($('wording').value);
    const queries=order.map(i=>({reason:prompts[i][(mask>>i)&1]}));
    const matched=A.align(claims,queries,[],model);
    $('storyRows').replaceChildren();
    examples=queries.map(({reason},i)=>{
      const result=R.rank(reason,claims,model), scores=[];
      result.items.forEach(o=>{scores[o.index]=o.score;});
      const row=matched[i], b=button($('storyRows'),undefined,()=>explain(i));
      const first=result.signal?letter(row.independent):'—';
      const assigned=letter(row.index);
      item('span',(i+1)+'　'+reason,b);
      item('strong',first,b);item('strong',assigned,b);
      b.setAttribute('aria-label','意见 '+(i+1)+'。'+reason+' 逐条'+
        (result.signal?first:'无共同线索')+'，整轮'+assigned);
      return {...row,reason,scores,next:result.items[1].index,hasSignal:result.signal};
    });
    $('storyNote').hidden=examples.every(r=>r.hasSignal);
    explain(0);
  }

  function selectOpinion(i) {
    active=i;
    const observation=rows[i];
    Array.from($('labButtons').children).forEach((b,j)=>pressed(b,i===j));
    const {first,assigned,target,penalty,signal}=observation;
    const outcome=first===assigned?(target===assigned?'两种方法均命中':'两种方法都未命中'):
      (target===assigned?'由错改对':target===first?'由对改错':'换了候选，仍未命中');
    $('labHead').textContent='意见 '+(i+1)+' · '+outcome;
    $('labRow').textContent='逐条首选第 '+(first+1)+' 句，整轮选第 '+(assigned+1)+' 句。原关联是第 '+(target+1)+' 句。';
    const explanation=penalty===0 ? '另有同分的整轮方案。' :
      '如果不允许这条配对，整轮最佳总分会降低 '+Number(penalty.toPrecision(4))+'。';
    $('labWhy').textContent=explanation+(!signal?' 这对缺少共同字对、数字或变量。':'');
  }
  function selectGroup(index,i=0) {
    $('labRecord').value=String(index);
    rows=batch[index];
    const first=rows.filter(r=>r.first===r.target).length, matched=rows.filter(r=>r.assigned===r.target).length;
    $('labScope').textContent='本轮 '+rows.length+' 条意见，逐条命中 '+first+' 条，整轮命中 '+matched+' 条。';
    $('labButtons').replaceChildren();
    rows.forEach(({first,assigned,target},j)=>{
      const desc=first===assigned?'':assigned===target?'改对':first===target?'改错':'改配';
      const b=button($('labButtons'),String(j+1),()=>selectOpinion(j));
      b.setAttribute('aria-label','第 '+(j+1)+' 条意见 '+desc);
      if(desc) item('span',desc,b);
    });
    selectOpinion(i);
  }
  function jump(gain) {
    const at=Number($('labRecord').value);
    for(let offset=0;offset<=batch.length;offset++) {
      const g=(at+offset)%batch.length;
      const i=batch[g].findIndex(({first,assigned,target},j)=>
        (offset!==0||j>active)&&(gain?assigned===target&&first!==target:first===target&&assigned!==target));
      if(i>=0) {selectGroup(g,i);return;}
    }
  }
  function experiment() {
    if (!raw) raw=JSON.parse($('paperData').textContent);
    const learned=$('labMethod').value==='pairwise';
    batch=raw.map(group=>{
      const xs=group.map(row=>row.slice(1).map(v=>v.map(x=>x/1000)));
      const matrix=xs.map(row=>row.map(v=>learned?R.score(v,model):v[1]));
      const matching=A.maximize(matrix);
      return matrix.map((row,i)=>{
        const assigned=matching.assignment[i];
        return {first:row.indexOf(Math.max(...row)),assigned,penalty:matching.penalties[i],
          signal:R.hasSignal(xs[i][assigned]),target:group[i][0]};
      });
    });
    const all=batch.flat();
    const first=all.filter(r=>r.first===r.target).length;
    const matched=all.filter(r=>r.assigned===r.target).length;
    const gain=all.filter(r=>r.assigned===r.target&&r.first!==r.target).length;
    const loss=all.filter(r=>r.assigned!==r.target&&r.first===r.target).length;
    for(const [id,count] of [['single',first],['joint',matched]]) {
      const pct=100*count/all.length;
      $(id+'Bar').style.width=pct+'%';$(id+'Rate').textContent=count+' / '+all.length+'　'+pct.toFixed(1)+'%';
    }
    $('labCounts').textContent=batch.length+' 轮中，整轮配对改对 '+gain+' 条，也改错 '+loss+' 条。';
    const record=$('labRecord');
    if(!record.options.length) batch.forEach((g,j)=>record.add(new Option('第 '+(j+1)+' 份',String(j))));
    selectGroup(Number(record.value)||0,0);
  }
  function show(lab=false) {
    $('lab').hidden=!lab;$('story').hidden=lab;
    pressed($('pairExperiment'),lab);pressed($('pairStory'),!lab);
    if(lab)experiment();else story();
  }
  $('labMethod').onchange=experiment;
  $('labRecord').onchange=()=>selectGroup(Number($('labRecord').value));
  $('labGain').onclick=()=>jump(true);$('labLoss').onclick=()=>jump(false);
  $('pairStory').onclick=()=>show(false);$('pairExperiment').onclick=()=>show(true);
  $('wording').onchange=story;$('toBatch').onclick=own;
  return {show,reset:()=>{
    $('labRecord').selectedIndex=0;$('labMethod').selectedIndex=0;$('wording').selectedIndex=0;
  }};
};
