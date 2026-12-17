/* One accent for emphasized UI text and Note surfaces; math glyphs stay intact. */
(() => {
  'use strict';
  const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  const lum=c=>c.map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((s,x,i)=>s+x*[.2126,.7152,.0722][i],0);
  function apply(root,color,theme){
    color=/^#[a-f\d]{6}$/i.test(color||'')?color:'#6e56cf';
    const dark=theme==='dark'||theme==='system'&&matchMedia('(prefers-color-scheme: dark)').matches,bg=dark?[32,33,36]:[255,255,255],base=rgb(color);let ink=base;
    for(let n=0;n<=20;n++){const mix=n/20;ink=base.map(v=>Math.round(v*(1-mix)+(dark?255:0)*mix));const a=lum(ink),b=lum(bg);if((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5)break;}
    root.style.setProperty('--accent',color);root.style.setProperty('--accent-ink','rgb('+ink.join(',')+')');root.style.setProperty('--accent-soft',color+'20');
  }
  function watch(root){
    function mark(start){if(start.nodeType===3)start=start.parentElement;if(!start?.querySelectorAll)return;
      for(const e of [start,...start.querySelectorAll('*')]){
        if(!e.classList||e.closest?.('svg,.katex,script,style,textarea,input,select,option,pre,code'))continue;
        if([...e.childNodes].some(n=>n.nodeType===3&&n.nodeValue.trim())&&Number(getComputedStyle(e).fontWeight)>=550)e.classList.add('accent-bold');
      }
    }
    mark(root);let queued=new Set(),pending=false;const observer=new MutationObserver(records=>{for(const r of records){if(r.type==='attributes'||r.addedNodes.length)queued.add(r.target);}if(!pending){pending=true;queueMicrotask(()=>{pending=false;const roots=[...queued];queued.clear();for(const r of roots)mark(r);});}});observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-current','aria-expanded']});return observer;
  }
  globalThis.MathPathAccent={apply,watch};
})();
