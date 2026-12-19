// A local replay of the two primary outcomes. Consume the public reader only.
// No stored result table or server endpoint. Labels are never used as features.
globalThis.MathPathRecompute=function(view){
  'use strict';
  const {db,$,item,jump}=view;
  const R=globalThis.MathPathRank,L=globalThis.MathPathLocator;
  const model=globalThis.MathPathClaimModel,weights=globalThis.MathPathRoundWeights;
  const state=$('stepComputeStatus'),run=$('stepCompute'),out=$('stepComputed');
  const modes=['legacy','bm25','selective'];
  const headings={legacy:'原逐条排序',bm25:'BM25',selective:'分步定位'};
  const add=(tag,text,parent,cls)=>{
    const e=item(tag,text,parent);if(cls)e.className=cls;return e;
  };
  function table(caption,columns,rows){
    const grid=add('table',undefined,out,'stepReportTable');
    add('caption',caption,grid);
    const header=add('tr',undefined,add('thead',undefined,grid));
    for(const text of columns)add('th',text,header).scope='col';
    const body=add('tbody',undefined,grid);
    for(const row of rows){
      const tr=add('tr',undefined,body);
      add('th',row[0],tr).scope='row';
      for(const x of row.slice(1))add('td',String(x),tr);
    }
  }
  function examples(title,changes){
    if(!changes.length){add('p',title+' 0 步',out,'secondary');return;}
    const group=add('details',undefined,out);
    add('summary',title+' '+changes.length+' 步，点开看原文',group);
    const links=add('div',undefined,group,'stepReportLinks');
    for(const [id,n]of changes){
      const b=add('button',id+' · 第 '+n+' 步',links,'linkbutton');
      b.type='button';b.onclick=()=>{$('computeDetails').open=false;jump(id,n);};
    }
  }
  function countSteps(){
    const names=['old','long','trace'],labels=['原合稿','仅要求扩写','分步合稿'];
    const topics=db.topics.map(t=>[t.key,db.rounds[t.key+'r']]);
    const count=e=>e.anchors.filter(ids=>ids.length).length;
    const missing=[],restored=[];
    for(const [id,row] of topics)for(let j=0;j<5;j++){
      const before=!!row.old.anchors[j].length,after=!!row.trace.anchors[j].length;
      if(before!==after)(after?restored:missing).push([id,j+1]);
    }
    const rows=names.map((name,i)=>{
      const counts=topics.map(([,r])=>count(r[name]));
      return [labels[i],counts.reduce((a,b)=>a+b,0)+' / '+topics.length*5,
        counts.filter(c=>c===5).length+' / '+topics.length];
    });
    table('正确稿中，哪些步骤写出了理由？',['合稿方式','明示依据','五步齐全'],rows);
    examples('分步合稿补回了',restored);
    examples('分步合稿省去了',missing);
  }
  function choose(text,lines){
    const raw=R.features(text,lines);
    const old=raw.slice().sort((a,b)=>R.score(b.x,model)-R.score(a.x,model))[0];
    const bm=raw.slice().sort((a,b)=>b.x[3]-a.x[3])[0];
    const scoped=L.locate(text,lines,model,weights);
    return {legacy:lines.length>1&&raw.some(t=>R.hasSignal(t.x))?old.index+1:null,
      bm25:bm.index+1,selective:lines.length>1&&!scoped.reason?scoped.order[0].index+1:null};
  }
  async function reviews(){
    const stats=Object.fromEntries(modes.map(key=>[key,{hit:0,empty:0}]));
    let n=0,linked=0,done=0;
    const entries=Object.values(db.rounds).flatMap(r=>[r.old,r.trace]);
    for(const e of entries){
      const comments=e.packet?globalThis.MathPathRoundReview.unpack(e.packet).reviews.map(r=>r.reason):e.queries;
      if(!comments||comments.length!==e.links.length)throw Error('Review label mismatch');
      for(const [i,q]of comments.entries()){
        const y=e.links[i];
        if(y==='H')continue;
        const picks=choose(q,e.lines);
        n++;
        if(Array.isArray(y))linked++;
        for(const key of modes){
          if(Array.isArray(y)){if(y.includes(picks[key]))stats[key].hit++;}
          else if(picks[key]===null)stats[key].empty++;
        }
      }
      done++;
      if(done%3===0){
        state.textContent='已核对 '+done+' / '+entries.length+' 份复核。';
        await new Promise(resolve=>setTimeout(resolve,0));
      }
    }
    table('复核意见能回到对应的句子吗？',['方法','找对原句','正确留空','合计正确'],modes.map(k=>{
      const a=stats[k];
      return [headings[k],a.hit+' / '+linked,a.empty+' / '+(n-linked),(a.hit+a.empty)+' / '+n];
    }));
    add('p','排除只写首错编号的行。意见有目标时，首选命中其中一句即计对。整体评价和没有对应原句的意见，留空才计对。BM25 始终选一句。',out,'secondary');
    state.textContent='复算完成。使用 '+entries.length+' 份复核中的 '+n+' 条非格式意见。';
  }
  run.onclick=async()=>{
    run.disabled=true;
    state.textContent='正在读取本页的原文与标注…';
    out.replaceChildren();
    try{countSteps();await reviews();run.textContent='再次复算';}
    catch(e){out.replaceChildren();state.textContent='复算未完成。请重新打开本页，或按仓库说明离线核对。';console.error('Review calculation failed',e);}
    finally{run.disabled=false;}
  };
};
