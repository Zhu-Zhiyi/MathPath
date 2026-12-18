// Local to one imported or pasted round. No persistence and no automatic upload.
globalThis.MathPathBatch = function (view) {
  'use strict';
  const {$,item,mark} = view;
  const A = globalThis.MathPathAlign;
  const list=$('batchList'), save=$('saveMap'), release=$('releaseAll');
  function clear(){
    list.replaceChildren();
    save.onclick=release.onclick=null;
    save.hidden=release.hidden=$('batchHint').hidden=true;
    $('assign').hidden=false;
  }
  function render(state,statements,records,openQuery){
    const pins=new Map();
    let matches = [];
    const provenance=t=>t.direct?'reference':t.pinned?'manual':'suggestion';
    const issue=t=>t.direct||t.pinned?null:t.forced?'last_remaining':t.tie?'tie':
      !t.signal?'weak_overlap':t.index!==t.independent?'changed':null;
    const note=t=>t.direct?'编号直连':t.pinned?'已手动固定':t.forced?'只剩这一句，请核对':
      t.tie?'有同分方案，请核对':!t.signal?'缺少共同线索，请核对':
      t.index===t.independent?'与逐条首选一致':'剩余候选中逐条首选为第 '+(t.independent+1)+' 句';
    function control(parent,label,handler){
      const button=item('button',label,parent);
      button.className='linkbutton';button.type='button';button.onclick=handler;
      return button;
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
      let focus=null;
      for(const [i,t] of matches.entries()) {
        const li=item('li',undefined,list);
        li.dataset.source=provenance(t);
        const heading=item('strong','意见 '+(i+1)+' → 第 '+(t.index+1)+' 句',li);
        heading.tabIndex=-1;
        if(i===focusIndex)focus=heading;
        const moved=previous[i] && t.index!==previous[i].index && i!==focusIndex;
        item('small',(moved?'已重排 · ':'')+note(t),li).className=issue(t)?'issue':'secondary';
        item('p',records[i].reason,li).className='secondary';
        mark(item('p',undefined,li),statements[t.index],t.words||[]);
        const actions=item('div',undefined,li);actions.className='actions';
        if(t.pinned) control(actions,'解除固定',()=>{pins.delete(i);draw(i);});
        else if(!t.direct) {
          control(actions,'固定这句',()=>{pins.set(i,t.index);draw(i);});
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
      if(focus)focus.focus();
    }
    $('assign').hidden=true;
    $('batchHint').hidden=save.hidden=false;
    draw();
    release.onclick=()=>{pins.clear();draw();$('batchStatus').scrollIntoView({block:'nearest'});};
    save.onclick=()=>{
      const data={schema:'mathpath-alignment-1',rowBase:1,
        pairs:matches.map((t,i)=>({review:i+1,statement:t.index+1,source:provenance(t),flag:issue(t)}))};
      const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));
      const a=item('a');a.href=url;a.download='MathPath-alignment.json';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    };
  }
  return {clear,render};
};
