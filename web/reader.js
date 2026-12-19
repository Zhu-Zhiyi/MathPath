// Route the real round and the controlled subset through the same editor as
// pasted text. Do not pass any private text through the URL or local storage.
globalThis.MathPathReader=function(view){
  'use strict';
  const {$,load,prepareImport,error,canReplace,editing}=view;
  const format=globalThis.MathPathRoundReview;
  let saved=null;
  function examples(){
    if(!saved)saved=JSON.parse($('studyData').textContent);
    return saved;
  }
  function download(data){
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='MathPath-review-round.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function round(input,example=false){
    const {data,statements,reviews}=format.unpack(input);
    const title=example?'43 点染色的复核记录':data.mode==='team'?'四岗合稿与复核':'快速推演与复核';
    load(statements,reviews,'independent',{
      title,focus:example?3:0,kind:example?'round':'own',compact:true,download:()=>download(data),
      description:(example?'来自原始四岗记录，保留当时的五点组。':'仅使用本轮的推导、复核意见和核查过程。')+
        '按中文句末和换行分段，多条意见可以指向同一句。'});
  }
  function coverage(data,id,n){
    const panel=$('coverageStudy'),svg=$('coveragePlot'),out=$('coverMetrics');
    const {overall,byRecord}=data.coverage;
    const x=k=>45+(k-1)*32, y=v=>153-(v-70)*7;
    const node=(t,attrs,s)=>{
      const child=document.createElementNS('http://www.w3.org/2000/svg',t);
      for(const [a,b]of Object.entries(attrs))child.setAttribute(a,b);
      if(s!==undefined)child.textContent=s;
      svg.append(child);
    };
    svg.replaceChildren();panel.hidden=false;
    const r=overall[n-1];
    const txt='每轮留 '+n+' 条时，逐条首选命中 '+r.individualPct.toFixed(1)+'%，联合配对命中 '+
      r.partialPct.toFixed(1)+'%。'+r.improved+' 个主题提高，'+r.same+' 个持平，'+r.worse+' 个下降。';
    out.textContent=txt;svg.setAttribute('aria-label','每轮保留一到十二条意见时的来源命中率。'+txt);
    for(const pct of [70,75,80,85]){
      node('line',{x1:40,x2:407,y1:y(pct),y2:y(pct),stroke:'#d4dfeb'});
      node('text',{x:0,y:y(pct)+5},pct+'%');
    }
    for(const k of [1,2,3,4,5,6,7,8,9,10,11,12])node('text',{x:x(k),y:175,'text-anchor':'middle'},k);
    node('line',{x1:x(n),x2:x(n),y1:20,y2:153,stroke:'#8295ac','stroke-dasharray':'3 4'});
    for(const [key,ink]of [['individualPct','#536c85'],['partialPct','#1657b6']]){
      node('polyline',{fill:'none',points:overall.map(v=>x(v.k)+','+y(v[key])).join(' '),
        stroke:ink,'stroke-width':key==='partialPct'?3:2,'stroke-dasharray':key==='partialPct'?'none':'7 4'});
      for(const v of overall)node('circle',{cx:x(v.k),cy:y(v[key]),r:v.k===n?5:2.5,fill:ink});
    }
    const chosen=byRecord.find(b=>b.id===id).counts[n-1];
    $('coverTopic').textContent='将 '+id+' 的 '+chosen.sets+' 种选法全部计入，逐条命中 '+
      (chosen.ind*100/chosen.items).toFixed(1)+'%，联合配对命中 '+(chosen.partial*100/chosen.items).toFixed(1)+'%。';
    const links=$('coverOther');links.replaceChildren();
    const lower=byRecord.filter(g=>g.counts[n-1].partial<g.counts[n-1].ind);
    if(lower.length){
      links.append('查看平均命中率下降的主题');
      for(const {id:key}of lower){
        const b=document.createElement('button');b.textContent=key;b.type='button';b.className='linkbutton';
        b.setAttribute('aria-pressed',String(id===key));
        b.onclick=()=>{if(canReplace()){partial(key,n);$('coverageStudy').open=true;}};
        links.append(b);
      }
    }
  }
  function partial(id='T03',count=6){
    const all=examples().rounds;
    const rep=all.find(g=>g.id===id)||all.find(g=>g.id==='T03');
    const n=Number.isInteger(count)&&count>=1&&count<=12?count:6;
    if(!$('subsetTopic').options.length){
      for(const r of all)$('subsetTopic').add(new Option(r.id+'　'+r.topic.slice(0,25),r.id));
      for(let k=1;k<=12;k++)$('subsetCount').add(new Option(k+' 条',String(k)));
    }
    $('subsetTopic').value=rep.id;$('subsetCount').value=String(n);
    const reviews=rep.reviews.slice(0,n).map(reason=>({reason}));
    load(rep.statements,reviews,'partial',{title:'意见不齐时，哪些原句可以空着？',kind:'subset',compact:true,
      focus:rep.id==='T03'&&n>=3?2:0,description:rep.topic+' 按已打乱的顺序取前 '+n+
        ' 条，原关联互不重复。可对照生成时的关联，检查选对和选错的地方。',targets:rep.targets.slice(0,n)});
    coverage(examples(),rep.id,n);
  }
  function attempt(fn){
    if(!canReplace())return;
    try{fn();}catch(e){error(e.message);}
  }
  $('sampleRound').onclick=$('reviewOriginal').onclick=()=>attempt(()=>round(examples().round,true));
  $('samplePartial').onclick=$('openPartial').onclick=()=>attempt(()=>partial());
  let lastTopic,lastCount;
  const change=()=>{
    const topic=$('subsetTopic'),count=$('subsetCount');
    if(!canReplace()){
      topic.value=lastTopic;count.value=lastCount;return;
    }
    partial(topic.value,Number(count.value));
  };
  $('subsetTopic').onchange=$('subsetCount').onchange=change;
  function remember(){lastTopic=$('subsetTopic').value;lastCount=$('subsetCount').value;}
  $('chooseRound').onchange=async()=>{
    const input=$('chooseRound'),file=input.files[0];input.value='';
    if(!file||!canReplace())return;
    const valid=prepareImport();
    try{
      if(file.size>2*1024*1024)throw new Error('文件超过 2 MB，请使用本轮导出的复核材料。');
      const raw=await file.text();
      if(!valid())return;
      const data=JSON.parse(raw.replace(/^\uFEFF/,''));
      if(data?.schema==='mathpath-review-progress-1'){
        const saved=globalThis.MathPathAlign.progress(data);
        const savedPins=saved.pins.map(t=>[t.review-1,t.statement===null?null:t.statement-1]);
        load(saved.statements,saved.reviews,saved.mode,{compact:true,kind:'own',ids:saved.ids,savedPins,stepReview:!!saved.stepReview,
          focus:savedPins[0]?.[0]??0,title:'继续核对原句',
          description:'已读入材料与手动选择，其余配对根据当前文字重新计算。'});
      }else round(data);
    }catch(e){
      if(valid())error((e instanceof SyntaxError?'无法解析 JSON。':e.message)+' 保留原有材料。');
    }
  };
  function start(url){
    const mode=url.get('align');
    if(mode==='round')round(examples().round,true);
    else if(mode==='partial')partial(url.get('item')||'T03',Number(url.get('n')));
    else if(mode==='own')editing();
    else if(mode==='receive'){
      editing();
      // Only a same-origin embedding in the app can hand over a local draft.
      // No cross-origin target, window opener or unbounded message listening.
      if(window.parent===window || location.origin==='null')return;
      const valid=prepareImport();
      const receive=event=>{
        if(event.origin!==location.origin || event.source!==window.parent ||
           event.data?.type!=='mathpath.local-round')return;
        window.removeEventListener('message',receive);
        if(!valid())return;
        try{document.body.classList.add('insideRound');round(event.data.round);}
        catch(e){error(e.message);}
      };
      window.addEventListener('message',receive);
      window.parent.postMessage({type:'mathpath.reader-ready'},location.origin);
    }
  }
  return {start,remember};
};
