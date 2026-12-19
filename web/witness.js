globalThis.MathPathWitnessView=function(view){
  'use strict';
  const {$,item}=view;
  const W=globalThis.MathPathWitness;
  let results=null, data=null;
  const jobs=[['quick1','快速一'],['quick2','快速二'],['team','四岗']];
  function select(){
    const at=Number($('witnessRule').value);
    const row=data[at],result=results[at],buttons=$('witnessChoices');
    buttons.replaceChildren();
    const all=jobs.flatMap(([k])=>result[k].groups).filter(p=>p.valid);
    const labels=[...new Set(all.map(p=>p.signature))];
    const pooled=new Set([...result.quick1.groups,...result.quick2.groups].filter(p=>p.valid).map(p=>p.signature));
    const entries=[];
    $('witnessInput').textContent=row.n+' 个点。蓝色距离为 '+row.blue.join('、')+'，其余边为红色。';
    $('witnessCount').textContent='本题可行类别共 '+row.classes+' 种。两轮快速合并后计 '+result.pooled+
      ' 种，四岗计 '+result.team.count+' 种。每种方案最多计两种。'+
      (pooled.size>2?'两轮快速去重后实际找到 '+pooled.size+' 种。':'');
    $('witnessKey').textContent='本题的三轮回答共找到 '+labels.length+' 种。同一字母表示旋转或镜像后可重合。';
    for(const [key,title] of jobs) {
      const out=item('div',undefined,buttons);
      item('span',title,out);
      const part=result[key];
      if(!part.groups.length)item('p',part.readable?'没有提交候选':'没有可读列表',out);
      for(const candidate of part.groups) {
        const letter=candidate.valid?String.fromCharCode(65+labels.indexOf(candidate.signature)):'';
        const entry=item('button',candidate.points?(letter?letter+'  ':'')+'('+candidate.points.join(', ')+')':'检查无效点集',out);
        entry.setAttribute('aria-pressed','false');
        entries.push({entry,letter});
        entry.onclick=()=>{
          for(const other of entries){
            other.entry.setAttribute('aria-pressed',String(other.entry===entry));
            other.entry.classList.toggle('sameWitness',Boolean(letter)&&letter===other.letter&&other.entry!==entry);
          }
          plot(candidate,letter);
        };
      }
    }
    const first=buttons.querySelector('button');
    if(first)first.click();else plot(null);
  }
  function plot(g,letter){
    const graph=$('witnessPlot');
    graph.replaceChildren();
    const isSet=!!g?.points;
    graph.toggleAttribute('hidden',!isSet);
    $('witnessVerdict').textContent=!g?'本题没有可读点集。':!isSet?'顶点必须互异且在编号范围内。':
      g.red?'有 '+g.red+' 条红边，未通过验算。':'类别 '+letter+' · 十条边均为蓝色。';
    $('witnessGaps').textContent=isSet?'标准间隔序列为 '+g.signature.replaceAll(',','、')+'。':'';
    $('witnessDistances').textContent=isSet?'十条边的距离依次为 '+g.edges.map(e=>e.d).join('、')+'。':'';
    if(!isSet)return;
    function shape(tag,attrs,text){
      const s=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for(const [k,v] of Object.entries(attrs))s.setAttribute(k,v);
      if(text!==undefined)s.textContent=text;
      graph.append(s);return s;
    }
    const coords=g.points.map((_,i)=>{
      const theta=i*2*Math.PI/5-Math.PI/2;
      return [130+97*Math.cos(theta),129+97*Math.sin(theta)];
    });
    for(const {i,j,d,red} of g.edges.slice().sort((a,b)=>+a.red- +b.red)){
      const [x1,y1]=coords[i],[x2,y2]=coords[j];
      const line=shape('line',{x1,y1,x2,y2,class:red?'redLine':'blueLine'});
      const title=document.createElementNS('http://www.w3.org/2000/svg','title');
      title.textContent=g.points[i]+' 与 '+g.points[j]+' 的距离是 '+d;line.append(title);
    }
    g.points.forEach((v,i)=>{
      const [cx,cy]=coords[i];
      shape('circle',{cx,cy,r:19});shape('text',{x:cx,y:cy},v);
    });
  }
  function start(rules){
    if(results)return;
    data=rules;
    results=data.map(W.verify);
    let quick=0,team=0;
    for(const [i,r] of results.entries()){
      quick+=r.pooled;team+=r.team.count;
      $('witnessRule').add(new Option(data[i].key+'　'+data[i].n+' 个点',String(i)));
    }
    $('witnessTotals').textContent='六题各求两组不等价的全蓝五点组。每题同为四次逻辑请求，两轮快速的并集覆盖 '+
      quick+' / 12，四岗覆盖 '+team+' / 12。浏览器重算每组的十条边，按圆周间隔去掉旋转和镜像造成的重复。';
    $('witnessRule').onchange=select;
    const requested=new URLSearchParams(location.search).get('rule');
    const at=data.findIndex(r=>r.key===requested);
    $('witnessRule').value=String(Math.max(0,at));
    select();
  }
  return {start};
};
