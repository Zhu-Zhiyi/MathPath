/* Small, offline mathematical document renderer. Never interprets model HTML. */
(() => {
  'use strict';
  function safeLink(raw){
    if(/^#[A-Za-z0-9_:.%\-]+$/.test(raw))return raw;
    try{const u=new URL(raw);if(!['https:','http:'].includes(u.protocol)||u.username||u.password)return null;return u.href;}catch{return null;}
  }
  function render(element,value){
    const source=String(value??'').slice(0,24000);element.replaceChildren();element.classList.add('math-document');element.setAttribute('data-original-content','');
    function inline(parent,s){
      const rx=/\\\[([\s\S]*?)\\\]|\\\(([\s\S]*?)\\\)|\$\$([\s\S]*?)\$\$|\$([^\n$]+)\$|\[([^\]\n]+)\]\(([^\s)]+)\)|https?:\/\/[^\s<>\]\u3002\uff0c\uff1b]+|\*\*([^*\n]+)\*\*/g;let prev=0;
      for(const m of s.matchAll(rx)){
        if(m.index>prev)parent.append(document.createTextNode(s.slice(prev,m.index)));
        if(m[1]!==undefined||m[2]!==undefined||m[3]!==undefined||m[4]!==undefined){const e=document.createElement('span');try{if(!window.katex?.render)throw Error();window.katex.render(m[1]??m[2]??m[3]??m[4],e,{displayMode:m[1]!==undefined||m[3]!==undefined,throwOnError:false,trust:false,maxExpand:100,maxSize:10});}catch{e.textContent=m[0];}parent.append(e);}
        else if(m[7]){const e=document.createElement('strong');e.textContent=m[7];parent.append(e);}
        else{const raw=m[6]||m[0],url=safeLink(raw),e=document.createElement(url?'a':'span');e.textContent=m[5]||raw;if(url){e.href=url;if(!url.startsWith('#')){e.target='_blank';e.rel='noopener noreferrer';}}parent.append(e);}
        prev=m.index+m[0].length;
      }
      if(prev<s.length)parent.append(document.createTextNode(s.slice(prev)));
    }
    // Separate paragraphs outside math delimiters, preserving multiline displays.
    const chunks=source.split(/(\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$)/g);let buffer='';
    function flush(){for(const p of buffer.split(/\n\s*\n/)){if(!p.trim())continue;const e=document.createElement('span');e.className='math-paragraph';inline(e,p);element.append(e);}buffer='';}
    for(const c of chunks){if(/^(\\\[|\$\$)/.test(c)){flush();inline(element,c);}else buffer+=c;}flush();
  }
  window.MathPathDocument={render,safeLink};
})();
