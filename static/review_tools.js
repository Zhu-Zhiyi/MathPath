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
  function roundActions(box,round){
    if(!round?.audit||!window.MathPathRoundReview)return;
    const group=el(box,'div');group.className='review-transfer';
    const note=el(group,'p');note.className='muted';note.setAttribute('role','status');
    const excerpt=()=>{
      try{return window.MathPathRoundReview.excerpt(round);}
      catch(err){note.textContent=err.message;return null;}
    };
    const open=button(group,'逐条复核本轮推导',()=>{
      const data=excerpt();if(!data)return;
      try{window.MathPathRoundReview.unpack(data);}
      catch(err){note.textContent=err.message;return;}
      const dialog=el(document.body,'dialog');dialog.className='round-dialog';
      dialog.setAttribute('aria-label','本轮意见与推导原句');
      const bar=el(dialog,'div');
      el(bar,'strong',data.mode==='team'?'四岗复核':'快速推演复核');
      const close=button(bar,'返回研究记录',()=>dialog.close());
      const status=el(bar,'span','正在打开本地复核页…');status.setAttribute('role','status');
      const frame=el(dialog,'iframe');frame.title='本轮复核工作台';
      const origin=window.location.origin;
      const timer=setTimeout(()=>{
        status.textContent='未收到复核页响应。可返回后下载材料，手动导入。';
        window.removeEventListener('message',ready);
      },15000);
      function ready(event){
        if(event.source!==frame.contentWindow||event.origin!==origin||
            event.data?.type!=='mathpath.reader-ready'||!dialog.open)return;
        clearTimeout(timer);window.removeEventListener('message',ready);
        frame.contentWindow.postMessage({type:'mathpath.local-round',round:data},origin);
        status.textContent='关闭前可保存进度，或下载不含正文的配对表。';
      }
      window.addEventListener('message',ready);
      dialog.addEventListener('close',()=>{
        clearTimeout(timer);window.removeEventListener('message',ready);
        dialog.remove();if(open.isConnected)open.focus();
      },{once:true});
      dialog.showModal();close.focus();
      frame.src='/static/review.html?align=receive';
    });
    open.classList.add('secondary-button');
    button(group,'下载本轮复核材料',()=>{
      const data=excerpt();if(!data)return;
      const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download='MathPath-review-round.json';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      note.textContent='文件含推导和复核正文。到复核工作台选择“自己的材料”，再点“读取推演或进度文件”。';
    });
    const hint=el(group,'small','仅使用本轮推导、复核意见和核查过程，下载文件含正文。');
    hint.className='muted';
  }
  function addLocator(box,round){
    roundActions(box,round);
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
  // Only display exact sentences from this round. Text may contain mathematical
  // markup or instructions from a model, so never treat it as HTML.
  function addTrace(box,round){
    const trace=round?.trace;
    if(trace?.version!==1||!round.roles||!Array.isArray(trace.items)||!trace.items.length)return;
    const group=el(box,'details');group.className='step-evidence';
    const wording=window.MathPathStepNotes.inspect(round.draft.argument,trace.items.length);
    const check=item=>item.notes.length||wording[item.step-1].warning;
    const missing=trace.items.filter(check).length;
    el(group,'summary','按步查看合稿依据 · '+(missing?missing+' 步需要补查':trace.items.length+' 步均有原句编号'));
    el(group,'p','下方原文取自两路初稿。编号只能定位原句，依据是否成立需要逐步核对。').className='muted';
    for(const message of trace.warnings)el(group,'p',message).className='evidence-warning';
    const pool=new Map();
    for(const [prefix,key,title]of [['P','attempt','主攻'],['X','explore','探索']]){
      window.MathPathRoundReview.split(round.roles[key].argument).forEach((s,i)=>{
        pool.set(prefix+(i+1),{text:s,caption:title+' · 第 '+(i+1)+' 句'});
      });
    }
    const numbered=(raw,n)=>raw.split(/\r\n?|\n/).filter(line=>{
      const m=line.match(/^\s*(?:[-*]\s+)?(?:\*\*)?(?:第\s*([1-9]\d?)\s*步|[(（]([1-9]\d?)[)）]|([1-9]\d?)(?:、|\.\s))/u);
      return m && Number(m[1]||m[2]||m[3])===n;
    });
    const picker=el(group,'div');picker.className='step-picker';
    picker.setAttribute('role','group');picker.setAttribute('aria-label','选择需要核对的步骤');
    const content=el(group,'div');content.setAttribute('aria-live','polite');
    function draw(entry){
      for(const b of picker.children)b.setAttribute('aria-pressed',String(Number(b.value)===entry.step));
      content.replaceChildren();
      for(const [caption,text] of [['原稿',round.problem],['合稿',round.draft.argument]]){
        const more=caption==='合稿'?wording[entry.step-1].body:'';
        const lines=more?[more]:numbered(text,entry.step);
        el(content,'strong',caption);
        el(content,'p',lines.length?lines.join('\n'):'请展开完整推导核对这一步。');
      }
      const surface=wording[entry.step-1];
      if(surface.warning==='brief'){
        el(content,'p','这段可能只写了判断。请对照初稿，找出具体算式或理由。').className='evidence-warning';
      }
      for(const note of entry.notes)el(content,'p',note).className='evidence-warning';
      for(const key of entry.refs){
        const source=pool.get(key);
        if(!source){el(content,'p','未找到这条来源。').className='evidence-warning';continue;}
        const line=el(content,'blockquote');
        el(line,'strong',source.caption+' · '+key);el(line,'p',source.text);
      }
    }
    for(const entry of trace.items){
      const b=button(picker,'第 '+entry.step+' 步'+(check(entry)?' · 补查':''),()=>draw(entry));
      b.value=String(entry.step);
    }
    draw(trace.items.find(check)||trace.items[0]);
  }
  window.MathPathReviewTools={addLocator,contexts,addTrace};
})();
