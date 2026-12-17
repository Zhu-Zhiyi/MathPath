(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const C=globalThis.MathPathCyclic, R=globalThis.MathPathRank, model=globalThis.MathPathClaimModel;
  const claims=['两点的圆周距离决定了这条边的颜色。','这个候选中不存在全红的五点组。',
    '这个候选中存在全蓝的五点组。','考察循环染色，无法排除其他类型的染色。'];
  const prompts={red:'把所有可能的五个点逐一核对，没有找到全红的五点组。',
    blue:'只要找到一个全蓝的五点组，就能排除这份染色方案。',
    scope:'这里用到循环对称性，不能推广到任意染色。'};
  const actions={located:false,counted:false,changed:false};
  const forumActions={quote:false,review:false,merge:false};
  const params=new URLSearchParams(location.search);
  const trial=params.get('trial')==='1';
  const threads=globalThis.MathPathForumExamples;
  const forumMode=params.get('forum')==='1'||(!trial&&params.get('example')!=='1');
  let inForum=false;
  let custom=false, manual='', demo=prompts.red, ids=[], reviews=[], chosenReview=null,
    last=null, visible=4, selected=-1, reply=null, sessionID=null, ticket=0;
  const item=(tag,text,parent)=>{
    const el=document.createElement(tag);
    if(text!==undefined)el.textContent=text;
    if(parent)parent.append(el);
    return el;
  };
  const format=n=>n.toLocaleString('en-US');
  const notify=(s,error=false)=>{
    $('rankStatus').textContent=s;$('rankStatus').classList.toggle('issue',error);
  };
  const scroll=el=>{
    const r=el.getBoundingClientRect();
    if(r.bottom>window.innerHeight-12 || r.top<0)el.scrollIntoView({block:'nearest'});
  };
  const lines=()=>custom?$('statements').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean):claims;
  const name=i=>custom?'第 '+(i+1)+' 条':String.fromCharCode(65+i);
  function mark(el,text,words) {
    // Keep all material as text nodes, including imported mathematical markup.
    const ranges=[];
    for(const word of words.slice(0,6)){
      const start=text.indexOf(word);
      if(start>=0)ranges.push([start,start+word.length]);
    }
    const parts=[];
    for(const [a,b] of ranges.sort((x,y)=>x[0]-y[0])){
      if(parts.length&&a<=parts.at(-1)[1])parts.at(-1)[1]=Math.max(b,parts.at(-1)[1]);
      else parts.push([a,b]);
    }
    let offset=0;
    for(const [a,b] of parts){el.append(text.slice(offset,a));item('mark',text.slice(a,b),el);offset=b;}
    el.append(text.slice(offset));
  }
  function draw(){
    const source=lines(), list=$('items');
    list.replaceChildren();
    const matches=last ? last.items : source.map((s,index)=>({index,words:[]}));
    $('resultHeading').textContent=last ?
      (last.direct?'文件中的对应关系':!last.signal?'没有明显的文字关联':
        (last.highlight?'优先核对这一句':'几条论断需要一起看')) :
      custom?'待查论断（'+source.length+'）':'推导中的四条论断';
    $('stateTag').textContent=last?(last.direct?'编号直连':last.signal?'按关联排序':'原文顺序'):'原文顺序';
    const display=last&&!last.signal&&!last.direct ? source.map((_,index)=>({index,words:[]})) : matches;
    if(!source.length)item('li','在上方粘贴或读取论断后，内容会显示在这里。',list);
    for(const [pos,{index,words}] of display.slice(0,visible).entries()){
      const li=item('li',undefined,list);
      const first=pos===0&&last?.highlight;
      if(first)li.classList.add('top');
      if(selected===index)li.classList.add('chosen');
      item('span',custom?String(index+1):name(index),li).className='tag';
      const text=item('div',undefined,li);text.className='line';
      mark(text,source[index],words);
      if(first)item('small',last.direct?'原文件用编号指向这一条。':'优先核对 · 仍需人工判断',text);
      if(last && custom){
        const choose=item('button',selected===index?'已选':'选这句',li);choose.className='use';
        choose.setAttribute('aria-label','选定第 '+(index+1)+' 条论断');
        choose.onclick=()=>{selected=index;notify('你选定了'+name(index)+'，请回到上下文核对条件和结论。');draw();};
      }
    }
    $('showAll').hidden=visible>=source.length;
    $('showAll').textContent='再显示 '+Math.min(8,Math.max(0,source.length-visible))+' 条';
  }
  function resetRank(){
    last=null;visible=4;selected=-1;$('useExtracted').hidden=true;
    notify('按文字关联查找。原句是否成立，还需要核对。');draw();
  }
  function chooseMode(useCustom){
    if(inForum){
      inForum=false;$('forumPage').hidden=true;$('forumNav').setAttribute('aria-pressed','false');
      $('lookup').hidden=document.querySelector('.about').hidden=false;
      updateForm();
    }
    ticket++;
    if(custom)manual=$('query').value;else demo=$('query').value;
    custom=useCustom;
    $('example').setAttribute('aria-pressed',String(!custom));
    $('personal').setAttribute('aria-pressed',String(custom));
    $('lesson').hidden=$('presets').hidden=$('countArea').hidden=$('family').hidden=custom;
    $('own').hidden=!custom;
    $('query').value=custom?manual:demo;
    resetRank();
  }
  function locate(){
    const q=$('query').value.trim(), source=lines();
    selected=-1;visible=4;
    if(!q||source.length<2||source.length>60||source.some(t=>t.length>6000)){
      resetRank();
      notify(!q?'请先填写一条复核意见。':'请提供 2 到 60 条论断，每条最多 6,000 字。',true);
      (!q?$('query'):$('statements')).focus();return;
    }
    const ref=custom && chosenReview && chosenReview.reason===q ? chosenReview.claim : null;
    const linked=ref && ids.filter(id=>id===ref).length===1 ? ids.indexOf(ref):-1;
    if(linked>=0){
      last={direct:true,highlight:true,signal:true,items:source.map((s,index)=>({index,words:[]}))
        .sort((a,b)=>Number(b.index===linked)-Number(a.index===linked))};
      notify('引用编号与第 '+(linked+1)+' 条相符。未调用排序器，请确认文件来自同一轮。');
    }else{
      last=R.rank(q,source,model);
      const prefix=ref?'编号无匹配或不唯一，已改用文字。':'';
      if(!last.signal)notify(prefix+'缺少共同词组或变量。请补充一个具体对象，例如“全蓝”。',true);
      else if(!last.highlight)notify(prefix+'线索不足或前两名接近。请对照原文，不自动选定。',true);
      else notify(prefix+'先看 '+name(last.items[0].index)+'。共同文字已标出，排序不能判断对错。');
    }
    $('useExtracted').hidden=custom||!C.extractGroup(q);
    actions.located=true;draw();
    scroll($('items').firstElementChild);
  }
  $('query').value=demo;
  $('example').onclick=()=>chooseMode(false);$('personal').onclick=()=>chooseMode(true);
  for(const [id,value] of Object.entries(prompts)) $(id).onclick=()=>{
    demo=value;$('query').value=value;resetRank();locate();
  };
  $('query').oninput=()=>{if(custom)chosenReview=null;resetRank();};
  $('query').onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();locate();}};
  $('locate').onclick=locate;
  $('showAll').onclick=()=>{visible+=8;draw();};
  $('statements').oninput=()=>{ids=[];$('importStatus').textContent='内容已编辑，后续按文字查找。';resetRank();};
  $('clear').onclick=()=>{
    ticket++;manual='';$('query').value='';$('statements').value='';ids=[];reviews=[];chosenReview=null;
    $('reviews').replaceChildren();$('reviewSelect').hidden=true;$('importStatus').textContent='已清空材料。';resetRank();
  };
  function selectReview(){
    chosenReview=reviews[Number($('reviews').value)];
    $('query').value=chosenReview.reason;manual=chosenReview.reason;resetRank();
  }
  $('reviews').onchange=selectReview;
  async function readFile(input,kind){
    const file=input.files[0];input.value='';if(!file)return;
    const current=++ticket;
    try{
      if(file.size>2*1024*1024)throw new Error('文件超过 2 MB，请改为粘贴关键句。');
      const data=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
      if(current!==ticket||!custom)return;
      const rows=data.claims;
      if(!Array.isArray(rows)||!rows.length||rows.length>60)throw new Error('文件需包含 1 到 60 项 claims。');
      if(kind==='record'){
        if(rows.length<2||rows.some(t=>!t||typeof t.statement!=='string'||!t.statement.trim()||t.statement.length>6000))
          throw new Error('record.json 需至少两条有效陈述，每条最多 6,000 字。');
        const raw=rows.map(r=>r.statement.trim().replace(/[\r\n]+/g,' ')).join('\n');
        if(raw.length>64000)throw new Error('材料过长，请改为粘贴关键句。');
        ids=rows.map(r=>typeof r.id==='string'?r.id.trim():'');
        $('statements').value=raw;resetRank();
        $('importStatus').textContent='已读取 '+rows.length+' 条陈述。配对时请用同一轮的复核文件。';
      }else{
        if(rows.some(t=>!t||typeof t.reason!=='string'||!t.reason.trim()||t.reason.length>4000))
          throw new Error('每条意见需要有效的 reason，长度不超过 4,000 字。');
        reviews=rows.map(t=>({claim:typeof t.claim==='string'?t.claim.trim():'',reason:t.reason.trim()}));
        $('reviews').replaceChildren(...reviews.map((t,i)=>new Option((i+1)+' · '+t.reason.slice(0,65),String(i))));
        $('reviewSelect').hidden=false;selectReview();
        $('importStatus').textContent='已读取 '+rows.length+' 条意见。若编号唯一，则优先按编号定位。';
      }
    }catch(e){
      if(current===ticket)$('importStatus').textContent=(e instanceof SyntaxError?'无法解析 JSON。':e.message)+' 保留原有材料。';
    }
  }
  $('choose').onchange=()=>readFile($('choose'),'record');
  $('chooseReview').onchange=()=>readFile($('chooseReview'),'assessment');
  function invalidate(){
    $('checkResult').hidden=true;$('checkError').textContent='';$('edgeBox').open=false;
    $('oneResult').textContent='';
  }
  function setDistances(list){$('distances').value=list.join(', ');invalidate();}
  function showGraph(example,colour) {
    const svg=$('graph');svg.replaceChildren();$('edgeLabel').textContent='';
    svg.hidden=$('graphNote').hidden=!example;
    if(!example)return;
    svg.style.color=colour==='红'?'#ab3533':'#184eaa';
    const points=new Map(example.map((v,i)=>{
      const a=i*2*Math.PI/5-Math.PI/2;return [v,[96*Math.cos(a),96*Math.sin(a)]];
    }));
    function shape(type,attrs){
      const el=document.createElementNS('http://www.w3.org/2000/svg',type);
      for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
      svg.append(el);return el;
    }
    for(const edge of C.edges(example)){
      const [x1,y1]=points.get(edge.a),[x2,y2]=points.get(edge.b);
      const label='点 '+edge.a+' 与 '+edge.b+' 的圆周距离为 '+edge.distance+'，连'+colour+'边。';
      const hit=shape('line',{x1,y1,x2,y2,class:'hit',tabindex:'0',role:'button','aria-label':label});
      const line=shape('line',{x1,y1,x2,y2,class:'edge'});
      const show=()=>{
        svg.querySelector('.active')?.classList.remove('active');line.classList.add('active');
        $('edgeLabel').textContent=label;
      };
      hit.onclick=hit.onfocus=hit.onpointerenter=show;
      hit.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();show();}};
    }
    for(const [v,[cx,cy]] of points){
      shape('circle',{cx,cy,r:21});shape('text',{x:cx,y:cy}).textContent=String(v);
    }
  }
  function compute(){
    invalidate();
    try{
      const distances=C.parse($('distances').value), result=C.count(distances);
      const changed=distances.join(',')!==C.original.join(',');
      actions.counted=true;actions.changed=actions.changed||changed;
      $('n').textContent=format(result.n);$('redCount').textContent=format(result.red);
      $('blueCount').textContent=format(result.blue);
      const example=result.blueWitness||result.redWitness, colour=result.blueWitness?'蓝':'红';
      const found=result.red && result.blue?'全红和全蓝':'全'+colour;
      $('verdict').textContent=example ?
        '找到'+found+'反例，可以排除'+(changed?'当前':'原')+'染色方案。'
        :'这份染色符合计数条件，请再用独立方法核实。';
      $('witness').textContent=example?'例如，点 '+example.join('、')+' 两两之间的十条边全是'+colour+'色。':'';
      showGraph(example,colour);
      $('edgeBox').hidden=!example;$('edgeList').replaceChildren();
      if(example)for(const edge of C.edges(example)){
        const tr=item('tr',undefined,$('edgeList'));item('td',edge.a+' 与 '+edge.b,tr);item('td',edge.distance,tr);
        item('td',distances.includes(edge.distance)?'红':'蓝',tr);
      }
      $('checkResult').hidden=false;scroll($('checkResult'));
    }catch(e){$('checkError').textContent=e.message;}
  }
  function checkGroup(){
    const group=C.extractGroup($('quoteInput').value), out=$('oneResult');
    if(!group){out.textContent='请用一对括号写出五个互不相同的点，范围 0 至 42。例如 {0,3,8,13,16}。';return;}
    try{
      const test=C.verify(group,C.parse($('distances').value));
      const verdict=test.mono?(test.red?'十条边全红。':'十条边全蓝。'):'有红边也有蓝边，不构成单色组。';
      out.textContent='点 '+group.join('、')+' 有 '+test.red+' 条红边，'+test.blue+' 条蓝边。'+verdict+
        ' 逐对距离为 '+test.pairs.map(e=>e.distance).join('、')+'。';
      scroll(out);
    }catch(e){out.textContent=e.message;}
  }
  $('quoteInput').oninput=()=>{$('oneResult').textContent='';};
  $('verifyGroup').onclick=checkGroup;
  $('tryAttempt').onclick=()=>{$('quoteInput').value='取 W={0,3,8,13,21}，十条边都是蓝色。';checkGroup();};
  $('tryExplore').onclick=()=>{$('quoteInput').value='另取五点 V={0,3,8,13,16} 也构成全蓝组。';checkGroup();};
  $('useExtracted').onclick=()=>{
    $('twoRoutes').open=true;$('quoteInput').value=$('query').value;checkGroup();
    $('twoRoutes').scrollIntoView({block:'nearest'});
  };
  $('distances').oninput=invalidate;
  $('distances').onkeydown=e=>{if(e.key==='Enter')compute();};
  $('restore').onclick=()=>{setDistances(C.original);compute();};
  $('change').onclick=()=>{setDistances(C.alternative);compute();};
  $('invert').onclick=()=>{
    try{const s=C.parse($('distances').value);setDistances(Array.from({length:21},(_,i)=>i+1).filter(i=>!s.includes(i)));compute();}
    catch(e){$('checkError').textContent=e.message;}
  };
  // An example is displayed separately from the all-rules calculation.
  function drawRing(group){
    const svg=$('ring');svg.replaceChildren();
    const xy=Array.from({length:43},(_,i)=>{
      const angle=(i-1.5)*2*Math.PI/43-Math.PI/2;
      return [165*Math.cos(angle),165*Math.sin(angle)];
    });
    function add(tag,attrs,parent=svg){
      const el=document.createElementNS(svg.namespaceURI,tag);
      for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
      parent.append(el);return el;
    }
    function ends(a,b){
      const [x1,y1]=xy[a],[x2,y2]=xy[b];return {x1,y1,x2,y2};
    }
    add('circle',{cx:0,cy:0,r:165,stroke:'#d8e3f1',fill:'none','stroke-width':1.4});
    const same=add('g',{'aria-hidden':'true'});
    const clear=()=>{
      same.replaceChildren();svg.querySelector('.selected')?.classList.remove('selected');
      $('ringStatus').textContent='';
    };
    $('resetRing').onclick=clear;clear();
    for(const {a,b,distance} of C.edges(group)){
      const label='显示与点 '+a+' 和 '+b+' 之间的边等长的边';
      const hit=add('line',{...ends(a,b),class:'ringHit',tabindex:'0',role:'button','aria-label':label});
      const line=add('line',{...ends(a,b),class:'ringEdge'});
      hit.onclick=()=>{
        clear();line.classList.add('selected');
        for(let i=0;i<43;i++)add('line',{...ends(i,(i+distance)%43),class:'same'},same);
        $('ringStatus').textContent='浅蓝色的边与选中的边等长。按规则，它们都要涂蓝色。';
      };
      hit.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();hit.onclick();}};
    }
    for(const [i,[cx,cy]] of xy.entries()){
      const chosen=group.includes(i);
      add('circle',{cx,cy,r:chosen?9.3:3.8,class:chosen?'picked':'dot'});
    }
  }
  $('runFamily').onclick=()=>{
    $('familyError').textContent='';$('familyResult').hidden=true;
    try{
      const check=C.checkFamily();
      if(check.vertices!==43||check.rules!==2**21||check.groups!==111930||check.avoiding!==0)
        throw new Error('核对结果与原记录不一致，请检查程序与输入。');
      const group=C.count(C.alternative).blueWitness;
      if(!group||C.verify(group,C.alternative).blue!==10)throw new Error('图示未通过独立检查。');
      drawRing(group);
      $('familyVerdict').textContent='43 点的循环染色必有单色五点组。';
      $('familyMeaning').textContent='想避开它，就必须让某些等长的边涂上不同的颜色。';
      $('familyResult').hidden=false;scroll($('familyResult'));
    }catch(e){$('familyError').textContent=e.message;}
  };
  $('compute').onclick=compute;setDistances(C.original);resetRank();
  $('task').hidden=$('toFeedback').hidden=!trial;
  $('forumTask').hidden=!trial;
  $('feedbackLink').onclick=$('forumFeedback').onclick=$('toFeedback').onclick=()=>{$('feedback').open=true;$('feedback').scrollIntoView({block:'start'});};
  const drafts=new Map();
  function updateForm(){
    const form=$('response');
    drafts.set(!inForum,Object.fromEntries(new FormData(form)));
    form.reset();invalidateReply();$('feedback').open=false;
    $('trialIntro').textContent=(inForum?'请点击交叉回复中的引文，并查看独立复核的输入。':'请先试一次定位和枚举。')+'没能完成也可以反馈。结果只在本机生成，由你决定是否交给项目作者。';
    $('bothLabel').textContent=inForum?'找到了原句，也看过复核收到的材料':'找到了原句，也看懂了枚举结果';
    $('easeLabel').textContent=inForum?'从回复找到对应原句有多容易？':'找到对应论断有多容易？';
    $('understandLabel').textContent=inForum?'复核这个岗位会收到什么？':'这次枚举能说明什么？';
    const answers=inForum?[['all','完整论坛讨论和所有模型的名称'],['draft','原题和合并后的推导']]:
      [['one','检验当前填写的一组距离'],['all','检验 43 个点的所有染法']];
    $('understand').replaceChildren();
    for(const [key,text] of [['','请选择'],...answers,['unknown','还不确定']])item('option',text,$('understand')).value=key;
    const draft=drafts.get(inForum);
    if(draft)for(const [key,value] of Object.entries(draft))form.elements.namedItem(key).value=value;
  }
  for(const topic of threads)item('option',topic.title,$('topic')).value=topic.id;
  const preferred=threads.find(t=>t.id===params.get('topic'))||threads[0];
  $('topic').value=preferred.id;
  const states=new Map();
  const searches={
    reading:'每人读过的书可以不一样吗？',metric:'把所有文本都判负，能有多高的准确率？',
    handshake:'为什么不可能有人和所有人都握过手，还有人一次都没握过？',
    matrix:'两个矩阵必须能交换吗？',limit:'逐点收敛允许 N 依赖于 x 吗？',path:'绕行零权环是否改变最短路的长度？'
  };
  function openForum(){
    if(!inForum){
      inForum=true;ticket++;updateForm();
      for(const id of ['lesson','own','lookup','countArea','family'])$(id).hidden=true;
      document.querySelector('.about').hidden=true;
      for(const id of ['personal','example'])$(id).setAttribute('aria-pressed','false');
      $('forumNav').setAttribute('aria-pressed','true');$('forumPage').hidden=false;
    }
    const t=threads.find(x=>x.id===$('topic').value)||preferred;
    $('forumProblem').textContent=t.problem;
    const state=states.get(t.id)||{};
    states.set(t.id,globalThis.MathPathForum.mount($('discussion'),t,{
      state,stage:params.get('stage')||'seats',query:searches[t.id],
      onEvent:event=>{if(Object.hasOwn(forumActions,event))forumActions[event]=true;}
    }));
  }
  $('topic').onchange=$('forumNav').onclick=openForum;
  function invalidateReply(){reply=null;$('receipt').hidden=true;$('copyText').value='';$('formStatus').textContent='';}
  $('response').oninput=invalidateReply;
  $('response').onsubmit=e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(e.currentTarget));
    if(!data.comment.trim()){$('formStatus').textContent='请写下你的实际体验。';$('comment').focus();return;}
    if(!sessionID)sessionID=Array.from(crypto.getRandomValues(new Uint8Array(8)),v=>v.toString(16).padStart(2,'0')).join('');
    // Allowlist only. No queries, proof text, profile, address or timing information.
    reply=JSON.stringify({schema:inForum?'mathpath-forum-1':'mathpath-review-1',id:sessionID,consent:true,outcome:data.outcome,
      understand:data.understand,ease:Number(data.ease),comment:data.comment.trim(),actions:inForum?{...forumActions}:{...actions}});
    $('copyText').value=reply;$('receipt').hidden=false;$('formStatus').textContent='已生成，还没有发送。';
    scroll($('receipt'));
  };
  $('copy').onclick=async()=>{
    if(!reply)return;
    try{await navigator.clipboard.writeText(reply);$('formStatus').textContent='已复制。请自行交给邀请你的人。';}
    catch{$('copyText').focus();$('copyText').select();$('formStatus').textContent='浏览器未自动复制，请复制选中的文字。';}
  };
  $('download').onclick=()=>{
    if(!reply)return;
    const url=URL.createObjectURL(new Blob([reply+'\n'],{type:'application/json'}));
    const a=item('a');a.href=url;a.download='MathPath-feedback-'+sessionID+'.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  $('another').onclick=()=>{
    $('response').reset();invalidateReply();sessionID=null;Object.keys(actions).forEach(k=>actions[k]=false);
    states.clear();drafts.clear();Object.keys(forumActions).forEach(k=>forumActions[k]=false);$('topic').value=preferred.id;
    $('clear').click();demo=prompts.red;custom=true;chooseMode(false);
    $('twoRoutes').open=false;$('quoteInput').value=$('quoteInput').defaultValue;
    $('familyResult').hidden=true;$('familyError').textContent='';$('ring').replaceChildren();$('totals').open=false;
    setDistances(C.original);$('feedback').open=false;if(forumMode)openForum();window.scrollTo(0,0);
  };
  // Do not restore personal text into a new trial.
  $('response').reset();
  if(forumMode)openForum();
})();
