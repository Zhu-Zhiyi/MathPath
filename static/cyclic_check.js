/* Exact counts for a 43-vertex circulant, independent of text retrieval. */
(function (root, make) {
  'use strict';
  if (typeof module==='object' && module.exports) module.exports=make();
  else root.MathPathCyclic=make();
})(globalThis, function () {
  'use strict';
  const original=[1,2,4,6,7,9,11,12,14,15,19,20];
  const alternative=[1,4,5,6,7,8,9,12,14,17];
  const distance=(a,b)=>Math.min(Math.abs(a-b),43-Math.abs(a-b));
  function parse(text) {
    const s=String(text).normalize('NFKC').trim();
    if(!s) return [];
    if (!/^\d+(?:(?:\s*[,、]\s*|\s+)\d+)*$/u.test(s))
      throw new Error('距离用逗号或空格分隔，例如 1, 2, 4。');
    const xs=s.split(/[、,\s]+/u).map(Number);
    if(xs.some(v=>!Number.isInteger(v)||v<1||v>21))throw new Error('只能填写 1 到 21 之间的整数。');
    if(new Set(xs).size!==xs.length)throw new Error('一个距离只需填写一次，请去掉重复值。');
    return xs.sort((a,b)=>a-b);
  }
  function count(S) {
    if(!Array.isArray(S) || new Set(S).size!==S.length ||
        S.some(v=>!Number.isInteger(v)||v<1||v>21))throw new Error('无效的距离集合');
    const red=new Set(S), e=Array.from({length:43},(_,a)=>
      Uint8Array.from({length:43},(_,b)=>red.has(distance(a,b))?1:0));
    let n=0,r=0,b=0,redWitness=null,blueWitness=null;
    for(let i=0;i<39;i++)for(let j=i+1;j<40;j++)for(let k=j+1;k<41;k++)
      for(let l=k+1;l<42;l++)for(let m=l+1;m<43;m++){
        n++;
        const c=e[i][j];
        if(e[i][k]!==c||e[i][l]!==c||e[i][m]!==c||e[j][k]!==c||e[j][l]!==c||
           e[j][m]!==c||e[k][l]!==c||e[k][m]!==c||e[l][m]!==c) continue;
        if(c){r++; if(!redWitness)redWitness=[i,j,k,l,m];}
        else {b++; if(!blueWitness)blueWitness=[i,j,k,l,m];}
      }
    return {n,red:r,blue:b,redWitness,blueWitness};
  }
  function edges(group) {
    const result=[];
    for(let i=0;i<group.length;i++)for(let j=0;j<i;j++)
      result.push({a:group[j],b:group[i],distance:distance(group[j],group[i])});
    return result;
  }
  function extractGroup(text) {
    // Accept a single delimited list of exactly five vertex indices, never arbitrary snippets of numbers.
    const normalized=String(text).normalize('NFKC').replace(/\\([{}])/g,'$1');
    const candidates=Array.from(normalized.matchAll(/\{([^{}]*)\}|\[([^\[\]]*)\]|\(([^()]*)\)/gu),
      match=>match[1]??match[2]??match[3]);
    const valid=candidates.map(s=>s.trim()).filter(s=>/^\d+(?:\s*[,、]\s*\d+){4}$/u.test(s));
    if(valid.length!==1)return null;
    const nums=valid[0].split(/[,、]/u).map(Number);
    if(nums.some(x=>x<0||x>=43)||new Set(nums).size!==5)return null;
    return nums;
  }
  function verify(group,S) {
    if(group.length!==5||new Set(group).size!==5||group.some(v=>!Number.isInteger(v)||v<0||v>=43))
      throw new Error('请选择 0 至 42 中五个不同的点。');
    const pairs=edges(group).map(e=>({...e,red:S.includes(e.distance)}));
    const red=pairs.filter(i=>i.red).length;
    return {pairs,red,blue:10-red,mono:red===10||red===0};
  }
  // Distinct from count(S), which checks just the supplied colouring.
  // A five-set can be translated to contain vertex zero. Its edge lengths
  // form a bitmask T. Every superset of T colours this set red. Looking at
  // the complementary mask answers the same question for blue.
  function checkFamily(n=43){
    if(!Number.isInteger(n)||n<5||n>43||n%2!==1)throw new Error('需使用 5 至 43 的奇数个顶点');
    const size=1<<((n-1)/2), all=size-1, hit=new Uint8Array(size);
    const lengthBit=Array.from({length:n},(_,k)=>k?1<<(Math.min(k,n-k)-1):0);
    let groups=0;
    for(let a=1;a<n-3;a++)for(let b=a+1;b<n-2;b++)for(let c=b+1;c<n-1;c++)
      for(let d=c+1;d<n;d++){
        const mask=lengthBit[a]|lengthBit[b]|lengthBit[c]|lengthBit[d]|
          lengthBit[b-a]|lengthBit[c-a]|lengthBit[d-a]|
          lengthBit[c-b]|lengthBit[d-b]|lengthBit[d-c];
        hit[mask]=1;
        groups++;
      }
    for(let bit=1;bit<size;bit<<=1)
      for(let block=0;block<size;block+=bit*2)
        for(let x=block;x<block+bit;x++)hit[x+bit]|=hit[x];
    let avoiding=0,example=null;
    for(let x=0;x<size;x++)if(!hit[x]&&!hit[all^x]){
      if(example===null)example=Array.from({length:(n-1)/2},(_,i)=>i+1).filter(i=>x&(1<<(i-1)));
      avoiding++;
    }
    return {vertices:n,groups,rules:size,avoiding,example};
  }
  return {original,alternative,distance,parse,count,edges,extractGroup,verify,checkFamily};
});
