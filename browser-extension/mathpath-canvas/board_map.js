(() => {
  'use strict';
  const ns='http://www.w3.org/2000/svg';
  function render(container,items,selected,go,onSelect){
    container.replaceChildren();
    const make=(tag,text,parent)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;parent.append(el);return el;};
    make('h3','课堂脉络',container);
    if(!items.length){make('p','截一张板书或提问后，就能在这里回看。',container);return;}
    const links=[],order=new Map(items.map((r,i)=>[r.id,i]));
    items.forEach((r,i)=>{
      if(r.focus&&order.has(r.focus))links.push({from:order.get(r.focus),to:i,label:'围绕这段提问',inferred:false});
      for(const link of r.links||[])if(link.id!==r.focus&&order.has(link.id))links.push({from:order.get(link.id),to:i,label:link.reason,inferred:true});
    });
    make('small','按记录顺序排列。实线是你提问时选中的内容，虚线是 AI 推测的联系。',container);
    const scroll=make('div',undefined,container);scroll.className='graph-scroll';
    const svg=document.createElementNS(ns,'svg');svg.setAttribute('width','100%');svg.setAttribute('viewBox','0 0 360 '+(items.length*50+12));svg.setAttribute('aria-label','板书与问答的关系图');scroll.append(svg);
    function graphic(type,attrs,parent=svg){const g=document.createElementNS(ns,type);for(const [k,v]of Object.entries(attrs))g.setAttribute(k,v);parent.append(g);return g;}
    const y=i=>28+i*50,x=i=>items[i].kind==='question'?120:62;
    const edges=links.map((l,index)=>{
      const lane=10+(index%6)*6;
      const path=graphic('path',{d:'M '+x(l.from)+' '+y(l.from)+' C '+lane+' '+y(l.from)+', '+lane+' '+y(l.to)+', '+x(l.to)+' '+y(l.to),class:l.inferred?'inferred':'explicit',fill:'none'});
      const title=graphic('title',{},path);title.textContent=l.label;return path;
    });
    const nodes=[];
    const detail=make('div',undefined,container);detail.className='graph-detail';
    const title=r=>r.kind==='question'?r.question:r.title||'正在整理的板书';
    function pick(i){
      onSelect?.(items[i].id);
      requestAnimationFrame(()=>{
        if(!scroll.isConnected)return;
        const node=nodes[i].getBoundingClientRect(),view=scroll.getBoundingClientRect();
        if(node.top<view.top||node.bottom>view.bottom)scroll.scrollTop+=node.top-view.top-scroll.clientHeight/2+node.height/2;
      });
      nodes.forEach((n,k)=>n.setAttribute('aria-pressed',String(k===i)));
      edges.forEach((e,k)=>e.style.opacity=[links[k].from,links[k].to].includes(i)?'1':'.32');
      detail.replaceChildren();make('strong',title(items[i]),detail);
      if(items[i].body){
        const excerpt=make('div',undefined,detail);
        if(window.MathPathDocument)window.MathPathDocument.render(excerpt,items[i].body);
        else excerpt.textContent=items[i].body;
        globalThis.renderMathInElement?.(excerpt,{delimiters:[{left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false}],throwOnError:false,trust:false});
      }
      const related=links.filter(l=>l.to===i||l.from===i);
      for(const l of related){const j=l.from===i?l.to:l.from;const b=make('button',(l.inferred?'推测 · ':'')+l.label+'　'+(j+1)+'. '+title(items[j]),detail);b.onclick=()=>pick(j);}
      if(!related.length)make('p','这条记录尚无明确关联。',detail);
      const read=make('button','回到这条内容',detail);read.onclick=()=>go(items[i].id);
    }
    items.forEach((r,i)=>{
      const left=x(i),line=y(i),g=graphic('g',{tabindex:'0',role:'button','aria-label':(i+1)+'. '+title(r),class:r.kind});
      nodes.push(g);graphic('rect',{x:left,y:line-17,width:350-left,height:35,rx:10},g);
      const t=graphic('text',{x:left+9,y:line+4},g),label=(i+1)+'. '+title(r);
      t.textContent=label.length>20?label.slice(0,19)+'…':label;graphic('title',{},g).textContent=label;
      g.addEventListener('click',()=>pick(i));g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pick(i);}});
    });
    pick(order.get(selected)??items.length-1);
  }
  globalThis.MathPathBoardMap={render};
})();
