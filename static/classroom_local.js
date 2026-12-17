/* The primary lecture flow uses local recognition and the selected text connection. */
(() => {
  "use strict";
  const $=id=>document.getElementById(id);let waiting=false,pending=false;
  const models=$('local-model-profile');
  async function loadModels(){if(!models)return;const old=models.value;try{const data=await requestJSON('/settings/model/profiles');models.replaceChildren();for(const p of [{id:'',name:'默认连接',model:data.default?.model},...data.profiles]){const o=document.createElement('option');o.value=p.id;o.textContent=p.name+' · '+p.model;models.append(o);}models.value=data.profiles.some(p=>p.id===old)?old:'';}catch(error){$('local-status').textContent=error.message;}}
  loadModels();window.addEventListener('focus',loadModels);
  function update(){
    const job=currentLecture,active=Boolean(job&&(ACTIVE_STATES.has(job.status)||window.MathPathClassSequence?.activeFor(job.id)));
    $('local-generate').disabled=pending||waiting||!job||active||(job.video_available===false && job.mime_type!=='application/x-mathpath-snapshots');
    $('local-generate').textContent=job?.status==='completed'?'已生成整课解析':job?.completed_chunks?'继续生成解析':'生成解析';
    if(job?.status==='completed')$('local-generate').disabled=true;
    $('local-cancel').hidden=!active;
    if(models)models.disabled=pending||waiting||active;
    $('local-status').textContent=job?.local_processing?.message||job?.error||(active?'正在处理整课；每完成一段即可阅读。':'默认从 00:00 处理到结尾。点击生成后开始本机识别。');
  }
  $('local-generate').onclick=async()=>{
    if(waiting||pending||!currentLecture)return;
    const id=currentLecture.id,version=selectionVersion,profile=models?.value||'';waiting=true;let failure="";update();
    try{
      const job=validateLecture(await requestJSON(`/lectures/${id}/analyze-local`,{method:'POST',headers:profile?{'X-MathPath-Model-Profile':profile}:{}}));
      if(id===currentLecture?.id&&version===selectionVersion){renderLecture(job);schedulePoll(version);}
    }catch(error){if(id===currentLecture?.id)failure=error.message;}
    finally{waiting=false;update();if(failure)$('local-status').textContent=failure;}
  };
  $('local-cancel').onclick=async()=>{
    const id=currentLecture?.id,version=selectionVersion;if(!id)return;
    try{const job=validateLecture(await requestJSON(`/lectures/${id}/cancel`,{method:'POST'}));if(id===currentLecture?.id&&version===selectionVersion)renderLecture(job);}catch(error){$('local-status').textContent=error.message;}
  };
  window.MathPathLocalVideo={onLecture:update,profile:()=>models?.value||'',onPending(value){pending=value;update();}};
  update();
})();
