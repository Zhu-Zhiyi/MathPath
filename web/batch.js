// All edits are local to one round. There is no server or persistent draft.
globalThis.MathPathBatch = function(view){
  'use strict';
  const {$,item,mark}=view, A=globalThis.MathPathAlign;
  const list=$('batchList'),save=$('saveMap'),release=$('releaseAll');
  const filters=$('batchFilters'),summary=$('batchSummary'),outline=$('pairOutline');
  const own=$('own'),mobile=$('mobileOpinion');
  const control=(parent,label,handler)=>{
    const b=item('button',label,parent);
    b.className='linkbutton';b.type='button';b.onclick=handler;
    return b;
  };
  const reading=()=>own.classList.contains('reading');
  let selections=null;
  const clear=()=>{
    selections=null;
    own.classList.remove('reading');
    for(const el of [list,filters,outline,mobile,$('unusedRows')])el.replaceChildren();
    for(const id of ['batchSummary','deskIntro','deskOrigin','subsetResult','unusedCount',
        'deskTitle','batchStatus'])$(id).textContent='';
    for(const id of ['deskHeader','deskPicker','deskFoot','coverageStudy','enterDesk','unused','batchFilters','batchHint',
        'batchSummary','roundPacket','returnEvidence','subsetControls','releaseAll','saveProgress','saveMap'])$(id).hidden=true;
    for(const id of ['saveMap','saveProgress','releaseAll','enterDesk','editSource','returnEvidence','mobileOpinion','subsetTruth','roundPacket']){
      $(id).onclick=$(id).onchange=null;
    }
    $('unused').open=false;$('resultBar').hidden=true;$('assign').hidden=false;
    own.setAttribute('aria-labelledby','ownTitle');
  };
  function render(state,statements,records,openQuery,meta={}){
    const pins=new Map(meta.savedPins||[]),ind=state.mode==='independent',partial=state.mode==='partial';
    selections=()=>Array.from(pins);
    const targets=meta.targets;
    let matches=[],filter='all',active=meta.focus??0,revealed=false;
    const provenance=t=>t.direct?'reference':t.pinned?'manual':t.unlinked?'unlinked':'suggestion';
    const issue=t=>A.flags(t).issue;
    const views=[['all','全部',()=>true],['checks','待核对',t=>!!issue(t)],
      ['compare','两法分歧',t=>A.flags(t).different],['extra','新增提醒',t=>A.flags(t).additional],
      ['locked','已固定',t=>t.pinned]];
    const note=t=>t.direct?'编号直连':t.unlinked?(t.pinned?'手动留空':
      t.withheld==='status'?'这行只报告首错步号，保留在原文中。':
      t.withheld==='empty'?'候选只有步号，没有可定位的正文。':
      t.withheld==='scope'?'可能是整体评价或原文缺少依据，暂不关联。可手动指定。':'线索不足，未自动关联'):
      t.pinned?'已手动固定':t.forced?'只剩这一句，请核对':t.tie?'有同分方案，请核对':
      !t.signal?'缺少共同线索，请核对':t.stepHint?'步号一致 · 请核对具体理由':ind?'按文字查找 · 允许重复':
      t.index===t.independent?'与逐条首选一致':(pins.size?'其余原句中，':'')+'逐条首选为第 '+(t.independent+1)+' 句';
    const heading=i=>records[i].label||'意见 '+(i+1);
    function chooseRow(i,focus=false){
      active=i;mobile.value=String(i);
      for(const b of outline.children)b.setAttribute('aria-pressed',String(+b.value===i));
      for(const [j,li]of Array.from(list.children).entries())li.classList.toggle('current',i===j);
      const b=outline.querySelector('[aria-pressed=true]');
      if(b && b.getBoundingClientRect().height){
        const x=b.getBoundingClientRect(),y=outline.getBoundingClientRect();
        if(x.top<y.top)outline.scrollTop-=y.top-x.top;
        if(x.bottom>y.bottom)outline.scrollTop+=x.bottom-y.bottom;
      }
      if(focus && list.children[i])list.children[i].querySelector('strong').focus({preventScroll:reading()});
    }
    function filterList(focusIndex=-1){
      const counts=views.map(([,,accept])=>matches.filter(accept).length);
      const prior=filter;
      if(!counts[views.findIndex(v=>v[0]===filter)])filter='all';
      const [,label,accept]=views.find(v=>v[0]===filter);
      filters.replaceChildren();filters.hidden=!counts[1]&&!counts[4];
      views.forEach(([key,name],n)=>{
        if(!counts[n])return;
        const tab=control(filters,name+' '+counts[n],()=>{
          filter=key;filterList();filters.querySelector('[aria-pressed=true]').focus();
        });
        tab.setAttribute('aria-controls','batchList');tab.setAttribute('aria-pressed',String(key===filter));
        tab.dataset.view=key;
      });
      const offset=outline.scrollTop;outline.replaceChildren();mobile.replaceChildren();
      const shown=[];
      for(const [i,t] of matches.entries()){
        list.children[i].hidden=!accept(t);
        if(!accept(t))continue;
        shown.push(i);
        const b=control(outline,undefined,()=>chooseRow(i));b.value=String(i);
        const title=heading(i),at=t.index===null?'未关联':'第 '+(t.index+1)+' 句';
        item('span',title,b);
        const tag=item('span',at,b);tag.className=t.pinned||t.direct?'pinned':issue(t)?'issue':'';
        item('small',records[i].reason,b);
        b.setAttribute('aria-label',title+'，'+at+'。'+records[i].reason.slice(0,50));
        mobile.add(new Option(title+' → '+at,String(i)));
      }
      outline.scrollTop=offset;
      summary.hidden=!counts[2]&&filter==='all'&&prior===filter;
      summary.textContent=(prior!==filter?'当前筛选已无结果，已显示全部。':'')+
        (filter==='all'?'':'只看“'+label+'”，保留原行号。')+
        (filter==='extra'?'这些配对通过了原有检查，但两种方法选了不同的句子。':
          counts[2]?'两种方法的选择有 '+counts[2]+' 处不同。'+
            (counts[3]?'其中 '+counts[3]+' 处此前没有提醒。':'')+'请对照原文判断。':'')+
        (filter==='all'?'':'下载仍含全部配对。');
      chooseRow(shown.includes(focusIndex)?focusIndex:shown.includes(active)?active:shown[0],focusIndex>=0);
    }
    function desk(on){
      own.classList.toggle('reading',on);
      own.setAttribute('aria-labelledby',on?'deskTitle':'ownTitle');
      $('deskHeader').hidden=$('deskPicker').hidden=$('deskFoot').hidden=!on;
      $('enterDesk').hidden=$('batchHint').hidden=on;
      $('batchPanel').open=true;
      chooseRow(active);
      if(on){
        $('deskTitle').focus({preventScroll:true});window.scrollTo(0,0);
      }else{
        $('assignmentMode').focus({preventScroll:true});
        $('own').scrollIntoView({block:'start'});
      }
    }
    function context(li,center){
      if(center===null)return;
      const d=item('details',undefined,li);d.className='nearby';
      item('summary','查看前后文',d);
      d.ontoggle=()=>{
        if(!d.open||d.childElementCount>1)return;
        for(let k=Math.max(0,center-1);k<=Math.min(statements.length-1,center+1);k++){
          const p=item('p','第 '+(k+1)+' 句　'+statements[k],d);
          if(center===k)p.className='emphasis';
        }
      };
    }
    function showUnused(){
      const used=new Set(matches.filter(t=>!t.unlinked).map(t=>t.index));
      const rest=statements.map((_,i)=>i).filter(i=>!used.has(i));
      $('unused').hidden=!rest.length;
      $('unusedCount').textContent='暂未关联的原句 · '+rest.length+' 句';
      const box=$('unusedRows');box.replaceChildren();
      for(const j of rest){const li=item('li',statements[j],box);li.value=j+1;}
    }
    function correction(li,actions,i,t){
      const details=item('div',undefined,li);details.className='switchClaim';
      const toggle=control(actions,t.unlinked?'指定原句':'换一句',null);
      details.hidden=true;
      const select=item('select',undefined,details);
      select.setAttribute('aria-label','为意见 '+(i+1)+' 选择原句');
      for(const [j,statement]of statements.entries()){
        if(ind||!matches.some(v=>(v.direct||v.pinned)&&v.index===j))
          select.add(new Option('第 '+(j+1)+' 句　'+statement.slice(0,52),String(j)));
      }
      if(t.index!==null)select.value=String(t.index);
      const full=item('p',statements[Number(select.value)],details);
      select.onchange=()=>{full.textContent=statements[Number(select.value)];};
      control(details,'固定所选原句并重算',()=>{pins.set(i,Number(select.value));draw(i);});
      toggle.onclick=()=>{
        const show=details.hidden;
        details.hidden=!show;toggle.setAttribute('aria-expanded',String(show));
        toggle.textContent=show?'收起选择':t.unlinked?'指定原句':'换一句';
        if(show)select.focus();
      };
      toggle.setAttribute('aria-expanded','false');
    }
    function updateTruth(){
      $('subsetTruth').setAttribute('aria-pressed',String(revealed));
      $('subsetTruth').textContent=revealed?'隐藏原关联':'对照原关联';
      $('subsetResult').textContent='';
      if(!targets||!revealed)return;
      const hits=matches.filter((t,i)=>t.index===targets[i]).length;
      $('subsetResult').textContent='初始逐条首选 '+indHits+' / '+records.length+
        '，初始联合配对 '+jointHits+' / '+records.length+'。'+
        (pins.size?'手动调整后 '+hits+' / '+records.length+'。':'')+'仅比较生成时的关联。';
    }
    let indHits=0,jointHits=0;
    function draw(focusIndex=-1){
      const previous=matches;
      matches=A.solve(state,pins);
      const direct=matches.filter(t=>t.direct).length;
      const pending=matches.filter(t=>!t.direct&&!t.pinned&&!t.unlinked).length;
      const blank=matches.filter(t=>t.unlinked).length;
      const moves=previous.length?matches.filter((t,i)=>i!==focusIndex&&t.index!==previous[i].index).length:0;
      const collisions=matches.length-blank-new Set(matches.filter(t=>!t.unlinked).map(t=>t.index)).size;
      if(!previous.length && targets){
        indHits=matches.filter((t,i)=>t.independent===targets[i]).length;
        jointHits=matches.filter((t,i)=>t.index===targets[i]).length;
      }
      $('batchStatus').textContent=(direct?'按编号确定 '+direct+' 条。':'')+
        (pins.size?'手动固定 '+pins.size+' 条。':'')+(pending?'按文字配对 '+pending+' 条，请逐项核对。':'')+
        (blank?'未关联 '+blank+' 条。':'')+(collisions?'有意见指向同一句。':'')+
        (moves?'另有 '+moves+' 条配对发生变化。':'');
      release.hidden=pins.size===0;
      list.replaceChildren();
      // Preserve original, one-based numbers when a filter hides rows.
      for(const [i,t]of matches.entries()){
        const li=item('li',undefined,list);
        li.dataset.source=provenance(t);
        const title=item('strong',heading(i)+(t.unlinked?' · 未关联':' → 第 '+(t.index+1)+' 句'),li);
        title.tabIndex=-1;
        const {different,additional}=A.flags(t);
        if(different)li.dataset.different='true';
        const moved=previous[i]&&t.index!==previous[i].index&&i!==focusIndex;
        const flag=different?(additional?'两法分歧 · 新增提醒':'两法分歧 · '+note(t)):note(t);
        item('small',(moved?'已重排 · ':'')+flag,li).className=issue(t)?'issue':'secondary';
        item('p',records[i].reason,li).className='reviewBody secondary';
        const showOther=partial&&!t.direct&&!t.pinned&&t.index!==t.independent&&t.independent!==t.lexical;
        const showNext=ind&&Number.isInteger(t.runnerUp)&&(!!state.located||matches.some((r,j)=>j!==i&&r.index===t.index));
        if(different||showOther||showNext){
          const compare=item('div',undefined,li);compare.className='comparePair';
          const options=[[t.index,ind?'逐条首选':partial?'联合配对':'排序器',t.words]];
          if(showNext)options.push([t.runnerUp,'另一候选',t.runnerWords]);
          if(showOther)options.push([t.independent,'逐条首选',state.candidates.get(i).find(r=>r.index===t.independent).words]);
          if(different)options.push([t.lexical,'字符匹配'+(t.lexical===t.independent?' · 逐条首选':''),t.lexicalWords]);
          for(const [j,name,words]of options){
            const col=item('div',undefined,compare);
            item('span',name+' · 第 '+(j+1)+' 句',col);
            mark(item('p',undefined,col),statements[j],words);
            control(col,'固定第 '+(j+1)+' 句',()=>{pins.set(i,j);draw(i);});
          }
          if(t.lexicalTie)item('p','字符匹配还有同分方案，换序可能改变结果。',li).className='secondary';
        }else if(!t.unlinked){
          const pair=item('div',undefined,li);pair.className='sourceQuote';
          item('span','推导原文 · 第 '+(t.index+1)+' 句',pair);
          mark(item('p',undefined,pair),statements[t.index],t.words||[]);
        }
        if(partial&&!t.direct&&!t.pinned&&t.index!==t.independent){
          const other=matches.findIndex((v,j)=>j!==i&&v.index===t.independent);
          if(other>=0){
            const loss=t.penalty===0?'另有同分方案。':t.penalty<.01?'另一种配法的总分很接近。':
              '若排除当前对应，最优总分会降低 '+t.penalty.toFixed(2)+'。';
            item('p','第 '+(t.independent+1)+' 句已分给'+heading(other)+'。'+loss+
              '分差只反映文字关联。',li).className='whyShift secondary';
          }
        }
        if(ind&&!t.unlinked){
          const also=matches.flatMap((v,j)=>v.index===t.index&&i!==j?[j+1]:[]);
          if(also.length)item('p',also.map(j=>heading(j-1)).join('、')+' 也指向这里。请结合前后文核对。',li).className='secondary';
        }
        if(targets&&revealed){
          const orig=targets[i],line=item('p','原关联为第 '+(orig+1)+' 句。'+
            (orig===t.index?'当前配对与原关联一致。':statements[orig]),li);
          line.className='truth '+(orig===t.index?'correct':'issue');
        }
        const actions=item('div',undefined,li);actions.className='actions';
        if(t.pinned)control(actions,'解除固定',()=>{pins.delete(i);draw(i);});
        else if(!t.direct){
          if(!different&&!showOther&&!showNext&&!t.unlinked)control(actions,'固定这句',()=>{pins.set(i,t.index);draw(i);});
          correction(li,actions,i,t);
          if((ind||partial)&&!t.unlinked)control(actions,'暂不关联',()=>{pins.set(i,null);draw(i);});
        }
        if(t.withheld!=='status')control(actions,state.located?'改用普通检索':'单独查这条意见',()=>{if(reading())desk(false);openQuery(i);});
        context(li,t.index);
      }
      filterList(focusIndex);showUnused();updateTruth();
    }
    $('assign').hidden=true;$('resultBar').hidden=$('saveProgress').hidden=save.hidden=false;
    $('deskTitle').textContent=meta.title||'对照意见和原句';
    $('deskIntro').textContent=meta.description||'选择意见，查看依据。若需纠正，点“换一句”或解除已固定的配对。';
    $('deskOrigin').textContent=(state.located?'逐条查找 · 分步定位':ind?'逐条查找':partial?'部分配对':'整轮配对')+
      '　/　'+statements.length+' 句推导　'+records.length+' 条意见';
    $('subsetControls').hidden=!targets;
    $('subsetTruth').onclick=()=>{revealed=!revealed;draw();};
    $('returnEvidence').hidden=!meta.back;
    $('returnEvidence').onclick=meta.back||null;
    $('roundPacket').hidden=!meta.download;
    $('roundPacket').onclick=meta.download||null;
    $('enterDesk').onclick=()=>desk(true);
    $('editSource').onclick=()=>desk(false);
    mobile.onchange=()=>chooseRow(Number(mobile.value));
    draw();
    if(meta.compact)desk(true);
    else{
      own.classList.remove('reading');$('enterDesk').hidden=$('batchHint').hidden=false;
    }
    release.onclick=()=>{pins.clear();draw();$('batchStatus').scrollIntoView({block:'nearest'});};
    $('saveProgress').onclick=()=>{
      try{
        const progress=A.progress({schema:'mathpath-review-progress-1',mode:state.mode,rowBase:1,
          ...(ind?{stepReview:!!state.located}:{}),statements,reviews:records,ids:meta.ids||[],pins:Array.from(pins,([i,j])=>({review:i+1,statement:j===null?null:j+1}))});
        download(progress,'MathPath-review-progress.json');
        $('batchStatus').textContent='已生成含原文和手动选择的进度文件。下次在“自己的材料”读取即可继续。';
      }catch(e){$('batchStatus').textContent=e.message;}
    };
    save.onclick=()=>{
      const data={schema:state.mode==='complete'?'mathpath-alignment-1':'mathpath-alignment-2',rowBase:1,
        ...(state.located?{stepReview:true}:{}),
        ...(state.mode!=='complete'?{mode:state.mode,statementCount:statements.length,
          unused:statements.flatMap((_,j)=>matches.some(t=>t.index===j)?[]:[j+1])}:{}),
        pairs:matches.map((t,i)=>({review:i+1,statement:t.unlinked?null:t.index+1,source:provenance(t),flag:issue(t),...(t.withheld?{withheld:t.withheld}:{}),
          ...(A.flags(t).different?{alternative:t.lexical+1,alternativeTie:t.lexicalTie}:{})}))};
      download(data,'MathPath-alignment.json');
    };
    function download(data,filename){
      const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));
      const a=item('a');a.href=url;a.download=filename;a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    };
  }
  return {clear,render,selections:()=>selections?.()};
};
