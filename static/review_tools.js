/* Local-only review helpers. All text below comes from the selected workspace or explicit user input. */
(() => {
  'use strict';
  const el=(parent,tag,text)=>{
    const e=document.createElement(tag);
    if(text!==undefined)e.textContent=text;
    parent.append(e);return e;
  };
  function button(parent,text,fn){
    const b=el(parent,'button',text);b.type='button';b.className='quiet';b.onclick=fn;return b;
  }
  function addLocator(box,round){
    const src=[['路线',round.draft.route],['推导',round.draft.argument],['关键前提',round.draft.dependency]];
    const candidates=[];
    for(const [field,text] of src) {
      const fragments=String(text||'').split(/\r?\n+|(?<=[。！？])\s*/u).map(t=>t.trim()).filter(Boolean);
      for(const [i,fragment] of fragments.entries()){
        if(!candidates.some(c=>c.fragment===fragment))candidates.push({field,i,fragment});
      }
    }
    if(candidates.length<2)return;
    const tool=el(box,'details');tool.className='review-locator';
    el(tool,'summary','用复核意见定位推导原句');
    const label=el(tool,'label','复核意见（可以改成你想检查的那一句）');
    const q=el(label,'textarea');q.rows=2;q.maxLength=4000;q.value=round.audit.finding.slice(0,q.maxLength);
    const b=button(tool,'在本轮中定位',locate);
    const note=el(tool,'p','本地匹配文字。请核对上下文，排序不能判断推导是否成立。');
    note.setAttribute('role','status');note.className='muted';
    const out=el(tool,'ol');
    function locate(){
      out.replaceChildren();
      const text=q.value.trim();
      if(!text){note.textContent='请先写下要复核的意见。';q.focus();return;}
      const result=window.MathPathRank.rank(text,candidates.map(c=>c.fragment),window.MathPathClaimModel);
      if(!result.signal){note.textContent='没有明显的共同文字。请换一个具体对象，或展开完整推导。';return;}
      note.textContent=result.highlight?'第一句文字最接近，请结合原文核对。':'证据较弱或前两句接近，请比较几处原文。';
      for(const candidate of result.items.slice(0,3)){
        const c=candidates[candidate.index],li=el(out,'li');
        el(li,'strong',c.field+' · 第 '+(c.i+1)+' 句　');el(li,'span',c.fragment);
      }
    }
    b.setAttribute('aria-label','按当前复核意见在本轮中定位');
    q.oninput=()=>{out.replaceChildren();note.textContent='意见已修改，请重新定位。';};
    q.onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();locate();}};
    tool.addEventListener('toggle',()=>{if(tool.open&&!out.childElementCount)locate();});
  }
  function contexts(parent,quoteElement,record,load){
    const count=record.quote_matches;
    const title=count>1?'查看 '+count+' 处原文上下文':'查看原文上下文';
    const status=el(parent,'p',count>1?'同一短引出现多次，请对照每处的对象、条件和否定词。':'');
    status.className='muted';status.setAttribute('role','status');
    const trigger=button(parent,title,async()=>{
      trigger.disabled=true;
      try{
        const paper=await load();
        if(!paper||!parent.isConnected)return;
        const s=paper.source_text, q=record.quote, offsets=[];
        if(q)for(let p=s.indexOf(q);p!==-1;p=s.indexOf(q,p+1))offsets.push(p);
        if(!offsets.length){status.textContent='当前材料中没有这段逐字短引，请重新核实来源。';return;}
        let i=0;
        const controls=el(parent,'div');
        function show(){
          controls.replaceChildren();quoteElement.replaceChildren();
          // indexOf counts UTF-16 units; use those offsets only for slice, then crop by code point.
          const at=offsets[i], before=s.slice(0,at), after=s.slice(at+q.length);
          const start=Array.from(before).length;
          const left=Array.from(before).slice(-175).join(''), right=Array.from(after).slice(0,175).join('');
          quoteElement.append(document.createTextNode(left));
          el(quoteElement,'mark',q);quoteElement.append(document.createTextNode(right));
          status.textContent='第 '+(i+1)+' / '+offsets.length+' 处 · 字符区间 ['+start+', '+(start+Array.from(q).length)+')。请核对对象、假设及是否被否定。';
          if(offsets.length>1){
            button(controls,'上一处',()=>{i=(i+offsets.length-1)%offsets.length;show();});
            button(controls,'下一处',()=>{i=(i+1)%offsets.length;show();});
          }
          button(controls,'收起原文',()=>{
            controls.remove();quoteElement.textContent=q;trigger.hidden=false;
            status.textContent=offsets.length>1?'同一短引出现 '+offsets.length+' 次，请对照上下文。':'';
          });
        }
        trigger.hidden=true;show();
      }catch(error){status.textContent=error.message;}
      finally{trigger.disabled=false;}
    });
  }
  window.MathPathReviewTools={addLocator,contexts};
})();
