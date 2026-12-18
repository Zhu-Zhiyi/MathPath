// Local to one imported or pasted round. No persistence and no automatic upload.
globalThis.MathPathBatch = function (view) {
  'use strict';
  const {$,item,mark} = view;
  const A = globalThis.MathPathAlign;
  const list=$('batchList'), save=$('saveMap'), release=$('releaseAll');
  const filters=$('batchFilters'), summary=$('batchSummary');
  function clear(){
    list.replaceChildren();
    filters.replaceChildren();summary.textContent='';filters.hidden=summary.hidden=true;
    save.onclick=release.onclick=null;
    save.hidden=release.hidden=$('batchHint').hidden=true;
    $('assign').hidden=false;
  }
  function render(state,statements,records,openQuery){
    const pins=new Map();
    let matches = [], filter='all';
    const provenance=t=>t.direct?'reference':t.pinned?'manual':'suggestion';
    const issue=t=>A.flags(t).issue;
    const views=[
      ['all','全部',()=>true],
      ['checks','待核对',t=>!!issue(t)],
      ['compare','两法分歧',t=>A.flags(t).different],
      ['extra','新增提醒',t=>A.flags(t).additional],
      ['locked','已固定',t=>t.pinned]
    ];
    const note=t=>t.direct?'编号直连':t.pinned?'已手动固定':t.forced?'只剩这一句，请核对':
      t.tie?'有同分方案，请核对':!t.signal?'缺少共同线索，请核对':
      t.index===t.independent?'与逐条首选一致':'剩余候选中逐条首选为第 '+(t.independent+1)+' 句';
    function control(parent,label,handler){
      const button=item('button',label,parent);
      button.className='linkbutton';button.type='button';button.onclick=handler;
      return button;
    }
    function filterList(focusIndex=-1) {
      const counts=views.map(([,,accept])=>matches.filter(accept).length);
      const prior=filter;
      if(!counts[views.findIndex(v=>v[0]===filter)])filter='all';
      const [,label,accept]=views.find(v=>v[0]===filter);
      filters.replaceChildren();
      filters.hidden=!counts[1] && !counts[4];
      views.forEach(([key,name],n)=>{
        if(!counts[n])return;
        const tab=control(filters,name+' '+counts[n],()=>{
          filter=key;filterList();filters.querySelector('[aria-pressed=true]').focus();
        });
        tab.setAttribute('aria-controls','batchList');
        tab.setAttribute('aria-pressed',String(key===filter));
        tab.dataset.view=key;
      });
      let current=null;
      Array.from(list.children).forEach((li,i)=>{
        li.hidden=!accept(matches[i]);
        if(!li.hidden && (i===focusIndex || current===null)) current=li;
      });
      summary.hidden=!counts[2] && filter==='all' && prior===filter;
      summary.textContent=(prior!==filter?'当前筛选已无结果，已显示全部。':'')+
        (filter==='all'?'':'只看“'+label+'”，保留原行号。')+
        (filter==='extra'?'这些配对通过了原有检查，但两种方法选了不同的句子。':
          counts[2]?'两种方法的选择有 '+counts[2]+' 处不同。'+
            (counts[3]?'其中 '+counts[3]+' 处此前没有提醒。':'')+'请对照原文判断。':'')+
        (filter==='all'?'':'下载仍含整轮配对。');
      if(focusIndex>=0 && current)current.querySelector('strong').focus();
    }
    function draw(focusIndex=-1) {
      const previous=matches;
      matches=A.solve(state,pins);
      const direct=matches.filter(t=>t.direct).length;
      const pending=matches.length-direct-pins.size;
      const moves=previous.length?matches.filter((t,i)=>i!==focusIndex&&t.index!==previous[i].index).length:0;
      $('batchStatus').textContent=(direct?'按编号确定 '+direct+' 条。':'')+
        (pins.size?'手动固定 '+pins.size+' 条。':'')+
        (pending?'按文字配对 '+pending+' 条，请逐项核对。':'')+
        (moves?'另有 '+moves+' 条配对发生变化。':'');
      release.hidden=pins.size===0;
      list.replaceChildren();
      // Keep the original item order and stable, one-based labels even when filtered.
      for(const [i,t] of matches.entries()) {
        const li=item('li',undefined,list);
        li.dataset.source=provenance(t);
        const heading=item('strong','意见 '+(i+1)+' → 第 '+(t.index+1)+' 句',li);
        heading.tabIndex=-1;
        const {different,additional}=A.flags(t);
        if(different)li.dataset.different='true';
        const moved=previous[i] && t.index!==previous[i].index && i!==focusIndex;
        const flag=different ? (additional?'两法分歧 · 新增提醒':'两法分歧 · '+note(t)) : note(t);
        item('small',(moved?'已重排 · ':'')+flag,li).className=issue(t)?'issue':'secondary';
        item('p',records[i].reason,li).className='secondary';
        if(different){
          const compare=item('div',undefined,li);compare.className='comparePair';
          for(const [j,name] of [[t.index,'排序器'],[t.lexical,'字符匹配']]){
            const col=item('div',undefined,compare);
            item('span',name+' · 第 '+(j+1)+' 句',col);
            mark(item('p',undefined,col),statements[j],j===t.index?t.words:t.lexicalWords);
            control(col,'固定第 '+(j+1)+' 句',()=>{pins.set(i,j);draw(i);});
          }
          if(t.lexicalTie)item('p','字符匹配还有同分方案，换序可能改变结果。',li).className='secondary';
        }else mark(item('p',undefined,li),statements[t.index],t.words||[]);
        const actions=item('div',undefined,li);actions.className='actions';
        if(t.pinned) control(actions,'解除固定',()=>{pins.delete(i);draw(i);});
        else if(!t.direct) {
          if(!different)control(actions,'固定这句',()=>{pins.set(i,t.index);draw(i);});
          const details=item('div',undefined,li);details.className='switchClaim';
          const toggle=control(actions,'换一句',null);
          details.hidden=true;
          const select=item('select',undefined,details);
          select.setAttribute('aria-label','为意见 '+(i+1)+' 选择原句');
          for(const [j,statement] of statements.entries()) {
            if(!matches.some(v=>(v.direct||v.pinned)&&v.index===j))
              select.add(new Option('第 '+(j+1)+' 句　'+statement.slice(0,52),String(j)));
          }
          select.value=String(t.index);
          const full=item('p',statements[t.index],details);
          select.onchange=()=>{full.textContent=statements[Number(select.value)];};
          control(details,'固定所选原句并重算',()=>{pins.set(i,Number(select.value));draw(i);});
          toggle.onclick=()=>{
            const show=details.hidden;
            details.hidden=!show;
            toggle.setAttribute('aria-expanded',String(show));
            toggle.textContent=show?'收起选择':'换一句';
            if(show)select.focus();
          };
          toggle.setAttribute('aria-expanded','false');
        }
        control(actions,'单独查这条意见',()=>openQuery(i));
      }
      filterList(focusIndex);
    }
    $('assign').hidden=true;
    $('batchHint').hidden=save.hidden=false;
    draw();
    release.onclick=()=>{pins.clear();draw();$('batchStatus').scrollIntoView({block:'nearest'});};
    save.onclick=()=>{
      const data={schema:'mathpath-alignment-1',rowBase:1,
        pairs:matches.map((t,i)=>({review:i+1,statement:t.index+1,source:provenance(t),flag:issue(t),
          ...(A.flags(t).different?{alternative:t.lexical+1,alternativeTie:t.lexicalTie}:{})}))};
      const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));
      const a=item('a');a.href=url;a.download='MathPath-alignment.json';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    };
  }
  return {clear,render};
};
