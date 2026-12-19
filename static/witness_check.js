/* Check circular witnesses by their gap sequences. The independent Python scorer uses coordinates. */
(function(root,make){
  'use strict';
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.MathPathWitness=make();
})(globalThis,()=>{
  'use strict';
  function check(n,blue,input){
    if(!Number.isInteger(n)||n<5||n>1000||!Array.isArray(blue)||
       blue.some(d=>!Number.isInteger(d)||d<1||2*d>n))throw new RangeError('非法的距离规则');
    if(!Array.isArray(input)||input.length!==5||new Set(input).size!==5||
       input.some(k=>!Number.isInteger(k)||k<0||k>=n))return {valid:false};
    const points=input.slice().sort((a,b)=>a-b), lengths=new Set(blue);
    const gaps=points.map((v,i)=>((points[(i+1)%5]-v+n)%n));
    const encodings=[];
    for(const g of [gaps,gaps.slice().reverse()])
      for(let j=0;j<5;j++)encodings.push(g.slice(j).concat(g.slice(0,j)).join(','));
    const signature=encodings.sort()[0];
    const edges=[];
    for(let i=0;i<5;i++)for(let j=i+1;j<5;j++){
      const d=Math.min(points[j]-points[i],n-points[j]+points[i]);
      edges.push({i,j,d,red:!lengths.has(d)});
    }
    const red=edges.filter(e=>e.red).length;
    return {points,edges,signature,red,gaps,valid:!red};
  }
  function read(text){
    const s=text.match(/^\s*候选\s*[=＝]\s*/u);
    if(!s)return null;
    const body=text.slice(s[0].length);
    if(body[0]!=='[')return null;
    let level=0;
    for(let j=0;j<body.length;j++){
      if(body[j]==='[')level++;
      if(body[j]===']' && --level===0){
        try{
          const found=JSON.parse(body.slice(0,j+1));
          return found.length<=2?found:null;
        }catch{return null;}
      }
    }
    return null;
  }
  function verify(rule) {
    const results={};
    for(const key of ['quick1','quick2','team']){
      const input=read(rule[key]);
      const groups=(input||[]).map(points=>check(rule.n,rule.blue,points));
      results[key]={readable:!!input,groups,count:count(groups)};
    }
    results.pooled=count([...results.quick1.groups,...results.quick2.groups]);
    return results;
  }
  function count(groups){return Math.min(2,new Set(groups.filter(g=>g.valid).map(g=>g.signature)).size);}
  return {check,verify,read};
});
