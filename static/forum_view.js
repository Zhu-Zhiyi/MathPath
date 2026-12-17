/* Shared, read-only renderer for a live project's posts and a public course example. */
(function(root){
  'use strict';
  const roles=['attempt','explore','merge','review'];
  const names={attempt:'主攻',explore:'探索',merge:'合稿',review:'复核'};
  const stageNames={seats:'任务分配',start:'独立发帖',replies:'交叉回复',merge:'合稿取舍',review:'独立复核'};
  const tones={use:'建议采用',question:'提出质疑',repair:'建议修正'};
  const verdicts={gap:'发现缺口',counterexample_candidate:'发现候选反例',survived_check:'通过本轮检查'};
  function el(parent,tag,cls,value){
    const n=document.createElement(tag);if(cls)n.className=cls;
    if(value!==undefined)n.textContent=value; parent.append(n);return n;
  }
  function button(parent,cls,caption,act){
    const b=el(parent,'button',cls,caption);b.type='button';b.onclick=act;return b;
  }
  // Keep source coordinates in JS string units. Never treat an approximate match as a citation.
  function search(thread,query,ranker,model,author='all'){
    const lines=[],hits=[];
    const q=query.trim();
    if(!q)return {items:[],exact:false};
    for(const role of roles.slice(0,2)){
      if(author!=='all'&&role!==author)continue;
      const raw=thread.posts[role]?.data.argument;
      if(!raw)continue;
      const i=raw.indexOf(q);
      if(i>=0)hits.push({role,text:q,start:i});
      for(const m of raw.matchAll(/[^。！？\n]+[。！？]?/gu)){
        const text=m[0].trim();
        if(text)lines.push({role,text,start:m.index+m[0].indexOf(text)});
      }
    }
    if(hits.length)return {items:hits,exact:true};
    if(!lines.length)return {items:[],exact:false};
    const ranked=ranker.rank(q,lines.map(x=>x.text),model);
    const items=ranked.items.filter(o=>ranker.hasSignal(o.x)).map(o=>lines[o.index]);
    return {items,exact:false};
  }
  function mount(host,thread,options={}){
    const posts=thread.posts, seats=thread.roles;
    const present={seats:true,start:!!(posts.attempt||posts.explore),replies:!!(posts.attempt_reply||posts.explore_reply),
                   merge:!!posts.merge,review:!!posts.review};
    const ui=options.state||{};
    if(!Object.hasOwn(present,ui.stage)||!present[ui.stage])ui.stage=Object.hasOwn(present,options.stage)&&present[options.stage]?options.stage:'seats';
    if(!posts[ui.reply])ui.reply=posts.explore_reply?'explore_reply':'attempt_reply';
    host.classList.add('mp-forum');host.replaceChildren();
    const tabs=el(host,'nav','mf-stages');tabs.setAttribute('aria-label','查看讨论阶段');
    const content=el(host,'div','mf-content');
    const ranker=root.MathPathRank,model=root.MathPathClaimModel;
    if(present.start&&ranker&&model){
      const form=el(host,'form','mf-search'),row=el(form,'div','mf-searchrow');
      const label=el(row,'label','mf-label','用自己的话查原帖');
      const input=el(label,'input','mf-query');input.type='search';input.maxLength=300;
      input.autocomplete='off';input.value=ui.query??(options.query||'');
      input.placeholder='输入想核对的一句话';input.setAttribute('aria-label','用自己的话查原帖');
      const who=el(row,'select','mf-who');who.setAttribute('aria-label','检索范围');
      for(const role of ['all','attempt','explore']){
        if(role==='all'||posts[role])el(who,'option','',role==='all'?'全部原帖':'只查'+names[role]).value=role;
      }
      who.value=ui.who||'all';
      const go=el(row,'button','mf-go','查找原句');go.type='submit';
      const out=el(form,'div','mf-results');out.setAttribute('aria-live','polite');
      input.oninput=who.onchange=()=>{ui.query=input.value;ui.who=who.value;ui.hit=null;out.replaceChildren();};
      form.onsubmit=e=>{
        e.preventDefault();out.replaceChildren();ui.query=input.value;
        if(input.value.trim().length<2){el(out,'p','','请至少输入两个字符。');return;}
        const found=search(thread,input.value,ranker,model,who.value);
        if(!found.items.length){el(out,'p','','暂时找不到相关原句，请换用原帖中的词语。');return;}
        el(out,'p','',found.exact?'原文命中，点击查看上下文。':'按字词、数字和符号的关联排序。点击候选句回到原帖核对。');
        for(const hit of found.items.slice(0,2)){
          button(out,'mf-result',names[hit.role]+'　'+hit.text,()=>{
            ui.stage='start';ui.hit=hit;redraw();
            const mark=content.querySelector('mark');
            if(mark){mark.tabIndex=-1;mark.focus({preventScroll:true});mark.scrollIntoView({block:'nearest'});}
          });
        }
        out.scrollIntoView({block:'nearest'});
      };
    }
    const head=(parent,key,mode='')=>{
      const seat=seats[key],row=el(parent,'div','mf-head');
      el(row,'strong','mf-name',names[key]);
      const model=({'codex-cli':'Codex','gemini-cli':'Gemini','chatgpt':'ChatGPT'})[seat.provider];
      const text=el(row,'span','mf-model',model||seat.model);text.title=seat.model;
      if(mode)el(row,'span','mf-kind',mode);
    };
    const para=(parent,text,cls='')=>el(parent,'p',cls,text);
    const note=(parent,title,text)=>{
      const d=el(parent,'details','mf-note');el(d,'summary','',title);para(d,text);return d;
    };
    const pair=()=>{const area=el(content,'div','mf-pair');return [el(area,'article'),el(area,'article')];};
    function showSeats(){
      const list=el(content,'div','mf-seats');
      for(const k of roles){
        const li=el(list,'div','mf-seat');head(li,k);
        para(li,seats[k].task,'mf-duty');para(li,seats[k].model,'mf-version');
      }
      para(content,'主攻和探索先各自发帖，再互相引用。合稿说明取舍，复核只读原题和合稿。','mf-scope');
    }
    function showStart(){
      const parts=pair();
      for(const [i,key] of ['attempt','explore'].entries()){
        const post=posts[key],piece=parts[i];head(piece,key,'原帖');
        if(!post){para(piece,'等待发帖。','mf-scope');continue;}
        para(piece,post.data.route,'mf-lead');
        const raw=post.data.argument,hit=ui.hit;
        if(hit?.role===key&&raw.slice(hit.start,hit.start+hit.text.length)===hit.text){
          const source=para(piece,'');source.append(raw.slice(0,hit.start));
          el(source,'mark','mf-target',hit.text);source.append(raw.slice(hit.start+hit.text.length));
        }else para(piece,raw);
        note(piece,'前提和适用范围',post.data.dependency);
      }
    }
    function showReplies(){
      const switcher=el(content,'div','mf-dirs');
      for(const id of ['explore_reply','attempt_reply']){
        const item=posts[id];if(!item)continue;
        const b=button(switcher,'mf-choice',names[item.role]+' 回复 '+names[item.parents[0]],()=>{
          ui.reply=id;redraw();content.querySelector('.mf-choice[aria-pressed="true"]').focus({preventScroll:true});
        });
        b.dataset.reply=id;b.setAttribute('aria-pressed',String(id===ui.reply));
      }
      const [src,response]=pair(),reply=posts[ui.reply],key=reply.parents[0],post=posts[key];
      head(src,key,'原帖');head(response,reply.role,tones[reply.data.stance]);
      const raw=post.data.argument,quote=reply.data.quote,target=para(src,'','mf-source');
      const start=raw.indexOf(quote);
      if(start>=0){
        target.append(raw.slice(0,start));const mark=el(target,'mark','',quote);target.append(raw.slice(start+quote.length));
        const jump=button(response,'mf-quote','“'+quote+'”',()=>{
          mark.classList.toggle('mf-target',true);
          mark.tabIndex=-1;mark.focus({preventScroll:true});mark.scrollIntoView({block:'nearest'});
          options.onEvent?.('quote');
        });
        jump.title='在原帖中定位引文';jump.setAttribute('aria-label','在原帖中定位引文 '+quote);
        if(raw.indexOf(quote,start+1)>=0)para(src,'原文有多处相同片段，已标出第一处。','mf-scope');
      }else{
        target.textContent=raw;para(response,'未在原帖找到这段引文，请回到原文核对。','mf-scope');
      }
      para(response,reply.data.reason);para(response,reply.data.action,'mf-action');
    }
    function showMerge(){
      const [why,out]=pair(),d=posts.merge.data;
      head(why,'merge','取舍依据');para(why,d.decision);
      el(out,'strong','mf-name','合并后的推导');para(out,d.argument);
      note(out,'关键前提',d.dependency);
    }
    function showReview(){
      const [doc,out]=pair(),d=posts.review.data;
      el(doc,'strong','mf-name','复核收到的材料');
      para(doc,'只提供原题和合稿。原帖、回复、取舍理由和模型名称均不发送给复核。','mf-scope');
      note(doc,'原题',thread.problem);note(doc,'合稿',Object.values({
        route:posts.merge.data.route,argument:posts.merge.data.argument,dependency:posts.merge.data.dependency
      }).join('\n'));
      head(out,'review',verdicts[d.verdict]);
      para(out,d.finding);note(out,'查看复核依据',d.check);para(out,d.next_step,'mf-action');
    }
    const parts={seats:showSeats,start:showStart,replies:showReplies,merge:showMerge,review:showReview};
    function redraw(){
      for(const b of tabs.querySelectorAll('button'))b.setAttribute('aria-pressed',String(ui.stage===b.dataset.stage));
      content.replaceChildren();content.dataset.stage=ui.stage;parts[ui.stage]();
    }
    for(const [key,label] of Object.entries(stageNames)){
      const b=button(tabs,'mf-tab',label,()=>{ui.stage=key;redraw();options.onEvent?.(key);});
      b.dataset.stage=key;b.disabled=!present[key];
    }
    redraw();
    return ui;
  }
  root.MathPathForum={mount,search};
})(globalThis);
