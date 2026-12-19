/* Local reading aid. The warning applies to visible wording, not proof validity. */
(function(root,factory){
  'use strict';
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.MathPathStepNotes=factory();
})(globalThis,function(){
  'use strict';
  function parts(text){
    const chunks=new Map();
    let current=0;
    for(const line of text.split(/\r\n?|\n/u)){
      if(/^\s*(?:\*\*)?(?:总判断|总体判断|总评|综上|总之|首错\s*[=＝:：])/u.test(line)){
        current=0;continue;
      }
      const m=line.match(/^\s*(?:[-*]\s+)?(?:\*\*)?(?:第\s*([1-9]\d?)\s*步(?:\s*[：:、.。)]|\s+|(?=\*\*))|[(（]([1-9]\d?)[)）]|([1-9]\d?)(?:、|\.\s))(?:\*\*)?\s*(.*)$/u);
      if(m){
        current=Number(m[1]||m[2]||m[3]);
        if(!chunks.has(current))chunks.set(current,[]);
        chunks.get(current).push(m[4]);
      }else if(current&&line.trim())chunks.get(current).push(line.trim());
    }
    return chunks;
  }
  function generic(s){
    const text=s.normalize('NFKC').trim().replace(/^\s*第\s*[1-9]\d?\s*步\s*[：:、.]?\s*/u,'');
    if(!text)return true;
    if(/(?:[0-9]|[=≠≤≥<>→∈∫∑∞±√≡∥∩∪×]|[A-Za-z][(])/u.test(text))return false;
    const content=text.replace(/(?:不?正确|不?成立|无误|错误|待核对|首错|通过|判断|无错|未发现错误|已归纳|已验证|已确认|已核验|已核对|核验无误)|[\s,。.:、;()【】\x2a]/gu,'');
    return content.length<=2||/(?:均已验证|已核验|均已核对|常规处理|常规前提|常规省略|直接承接|既定前提|无需展开|不再展开|直接跃迁)/u.test(text);
  }
  function inspect(text,size){
    const groups=parts(text);
    return Array.from({length:size},(_,i)=>{
      const lines=groups.get(i+1);
      if(!lines)return {step:i+1,body:'',warning:'missing'};
      const body=lines.join('\n').trim();
      return {step:i+1,body,warning:generic(body)?'brief':null};
    });
  }
  return {inspect};
});
