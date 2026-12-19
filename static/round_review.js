/* Portable round excerpt shared by the app, offline reader and test suite.
   Only the submitted argument and the two review fields cross this boundary. */
(function(root,create){
  'use strict';
  const api=create();
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.MathPathRoundReview=api;
})(globalThis,function(){
  'use strict';
  const schema='mathpath-review-round-1';
  function excerpt(input){
    if(!input || typeof input!=='object' || Array.isArray(input))
      throw new Error('请选择本轮导出的复核材料。');
    if(input.schema!==undefined && input.schema!==schema)
      throw new Error('文件版本无法识别。配对表只含行号，需用含正文的复核材料。');
    const raw=input.schema===undefined;
    const mode=input.mode??(raw && input.roles?'team':undefined);
    if(mode!=='quick' && mode!=='team')throw new Error('缺少本轮的推演方式。');
    const field=(text,max,name)=>{
      if(typeof text!=='string'||!text.trim()||text.includes('\0')||Array.from(text).length>max)
        throw new Error(name+'缺失或过长。请从已完成复核的推演中重新导出。');
      return text;
    };
    return {schema,mode,
      argument:field(raw?input.draft?.argument:input.argument,6500,'推导'),
      finding:field(raw?input.audit?.finding:input.finding,2400,'意见'),
      check:field(raw?input.audit?.check:input.check,4000,'核查过程')};
  }
  function split(text){
    // Keep closing Chinese quotation marks with their sentence. Preserve
    // decimal points, dotted indices, formulas and the original text in the file.
    return text.replace(/([。！？]+[”’」』]?)/gu,'$1\n').split(/\r\n?|\n/u)
      .map(s=>s.trim()).filter(Boolean);
  }
  function unpack(input){
    const data=excerpt(input);
    const statements=split(data.argument);
    const reviews=[['复核意见',data.finding],['核查过程',data.check]].flatMap(([label,raw])=>
      split(raw).map((reason,k)=>({reason,label:label+' '+(k+1)})));
    if(statements.length<2 || statements.length>60 || reviews.length>60 ||
       statements.some(s=>s.length>6000)||reviews.some(r=>r.reason.length>4000))
      throw new Error('按中文句末和换行切分后，需要 2 到 60 句推导、1 到 60 条意见。请分段粘贴需要核对的部分。');
    return {data,statements,reviews};
  }
  return {excerpt,split,unpack};
});
