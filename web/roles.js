// Excerpts cover the public 43-point task only. Nothing here starts a model.
globalThis.MathPathRoles = function (view) {
  'use strict';
  const {$,item,C,lookup}=view;
  const record = {
    roleAttempt: {
      phase:'第一步　/　并行推导', title:'主攻找到了末点为 21 的一组',
      input:'原题和共同背景。看不到探索者的回答。',
      job:'独立给出可逐步核对的证明或构造，明确量词、假设和每步依据。',
      output:'从五个点直接算出十条边的距离，没有一个属于红边距离集。仅排除全红的情形还不够。',
      excerpt:'取见证W={0,3,8,13,21}。', point:21
    },
    roleExplore: {
      phase:'第一步　/　并行推导', title:'探索先列出蓝边能取的距离',
      input:'原题和共同背景。看不到主攻者的回答。',
      job:'独立尝试不同的表示、边界、极端例子或反例，写清适用条件，给出能手算复查的一步，并说明这种路线什么时候会失效。',
      output:'先从所有距离里删去红边距离，再找五个点，让两两之差都落在剩下的集合里。末点取 16 即可。',
      excerpt:'先写出1至21中除去S的蓝距集：B={3,5,8,10,13,16,17,18,21}。', point:16
    },
    roleMerge: {
      phase:'第二步　/　比较推导', title:'合稿选了更容易手算的一组',
      input:'原题、共同背景，以及主攻和探索分别提交的推导。',
      job:'两份候选都可能有误。对照原问题逐步重建一条自洽的论证。',
      output:'两组都有十条蓝边。探索组只需核对六种距离，主攻组要核对七种。合稿采用探索组，保留主攻对结论范围的说明。',
      excerpt:'因跨度更小(16<21)、仅涉6个距离，更利于手算', point:16
    },
    roleReview: {
      phase:'第三步　/　独立核查', title:'复核重新计算十条边',
      input:'仅有原题和合并推导。没有两份原稿、岗位对话或合稿者的取舍理由。',
      job:'重新推出关键依赖，检查边界、量词、循环论证，主动构造最小反例并代回全部假设。',
      output:'逐对重算后，五个点的十条边都为蓝色。这个反例排除了给定方案，其余染色要另外判断。',
      excerpt:'候选推导通过本次有限检查：蓝距补集、五点见证V={0,3,8,13,16}的十边距离及全蓝结论均复算无误', point:16
    }
  };
  let source = 'roleMerge';
  const points = () => [0,3,8,13,Number($('lastPoint').value)];
  const plot=$('rolePlot');
  function shape(tag,attrs) {
    const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
    plot.append(el);return el;
  }
  function compute() {
    const group=points(), {pairs,red,blue}=C.verify(group,C.original);
    const changed=group[4]!==record[source].point;
    $('roleOrigin').textContent=changed?'已改末点 · 原染色':'记录中的点集 · 原染色';
    const title=red?red+' 条红边，'+blue+' 条蓝边':'十条边全蓝';
    $('roleVerdict').textContent=title;
    $('roleVerdict').className=red?'red':'blue';
    const lengths=[...new Set(pairs.map(e=>e.distance))].sort((a,b)=>a-b);
    $('roleValues').textContent=lengths.length+' 种距离　'+lengths.join('、');
    const first=pairs.find(e=>e.red);
    $('roleWhy').textContent=first ? '点 '+first.a+' 和 '+first.b+' 的距离为 '+first.distance+
      '，连红边。这组点无法作为全蓝反例。':'这些距离都不在红边集合里，这五个点可以排除原方案。';
    $('roleEdges').replaceChildren();plot.replaceChildren();
    plot.setAttribute('aria-label','点 '+group.join('、')+' 之间有 '+red+' 条红边和 '+blue+' 条蓝边。');
    // Schematic complete graph. Positions do not encode circular distance.
    const coords=new Map(group.map((vertex,i)=>{
      const angle=2*Math.PI*i/5-Math.PI/2;
      return [vertex,[98*Math.cos(angle),98*Math.sin(angle)]];
    }));
    for(const e of pairs) {
      const tr=item('tr',undefined,$('roleEdges'));item('td',e.a+' 与 '+e.b,tr);item('td',e.distance,tr);
      item('td',e.red?'红':'蓝',tr).className=e.red?'red':'blue';
    }
    for(const {a,b,red:isRed} of pairs.slice().sort((a,b)=>Number(a.red)-Number(b.red))) {
      const [x1,y1]=coords.get(a),[x2,y2]=coords.get(b);
      shape('line',{x1,y1,x2,y2,class:isRed?'redLine':'blueLine'});
    }
    for(const [vertex,[cx,cy]] of coords) {
      shape('circle',{cx,cy,r:20});shape('text',{x:cx,y:cy}).textContent=String(vertex);
    }
    $('alterPoint').disabled=group[4]===18;$('undoPoint').disabled=!changed;
  }
  function choose(id) {
    source=id;
    const row=record[id];
    for(const k of Object.keys(record)) $(k).setAttribute('aria-pressed',String(id===k));
    for(const k of ['phase','title','input','job','output']) $('role'+k[0].toUpperCase()+k.slice(1)).textContent=row[k];
    $('roleQuote').textContent=row.excerpt;
    $('lastPoint').value=String(row.point);compute();
  }
  for(let v=0;v<43;v++) if(![0,3,8,13].includes(v)) $('lastPoint').add(new Option(v,String(v)));
  $('roleRule').textContent='在 0 到 42 的圆周上，取两点间较短的距离。若属于 {'+
    C.original.join(', ')+'}，连红边，否则连蓝边。图中位置只为看清连线，红边另用虚线表示。';
  for(const id of Object.keys(record)) $(id).onclick=()=>choose(id);
  $('lastPoint').onchange=compute;
  $('alterPoint').onclick=()=>{$('lastPoint').value='18';compute();};
  $('undoPoint').onclick=()=>choose(source);
  $('fromRole').onclick=()=>lookup('请核对 {'+points().join(',')+'} 是不是全蓝的五点组。');
  function reset() {
    $('problemText').open=$('roleRecord').open=$('roleTable').open=false;
    choose('roleMerge');
  }
  reset();return {reset};
};
