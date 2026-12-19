/* Optional source check, applied after ranking. It never changes text order.
   Input is a rank() result without any reference labels. */
(function(root, build){
  'use strict';
  const api=build();
  if(typeof module==='object' && module.exports)module.exports=api;
  else root.MathPathSourceGuard=api;
})(globalThis,function(){
  'use strict';
  function vector(rank){
    if(!rank || rank.items?.length<2 || rank.items?.[0]?.x?.length!==12)
      throw new TypeError('请先对至少两句原文按文字排序。');
    return [...rank.items[0].x,rank.items[0].score,rank.gap];
  }
  function score(x,model){
    if(x.length!==14 || model.weights?.length!==14 || model.mean?.length!==14 || model.scale?.length!==14)
      throw new Error('提示规则与特征版本不一致。');
    const z=x.reduce((s,v,i)=>s+((v-model.mean[i])/model.scale[i])*model.weights[i],model.bias);
    if(!Number.isFinite(z))throw new Error('请检查原句文字和提示规则。');
    return z;
  }
  function decide(rank,model,{cautious=false,brokenReference=false}={}){
    const z=score(vector(rank),model);
    const reason=brokenReference?'reference':!rank.signal?'no_overlap':
      !rank.highlight?'ambiguous':cautious && z<0?'uncertain':'priority';
    return {reason,z,highlight:reason==='priority'};
  }
  return {vector,score,decide};
});
