/* One model editor with explicit draft, saved and request-selection states. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id),node=(tag,text,parent)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(parent)parent.append(e);return e;};
  const t=s=>globalThis.MathPathText?.t(s,document.documentElement.dataset.language||'zh')||s;
  const fields=()=>typeof modelSettingsFormValues==='function'?modelSettingsFormValues():{};
  const controls=['model-provider','model-base-url','model-model','model-api-format','model-output-mode'];
  let data={profiles:[],default:null},refreshVersion=0,target='default',busy=false,lastResult=null,apiDraft=null,gptDraft='',previousProvider='api',editorBaseline=null;
  const selects={},choiceVersions={study:0,chat:0};let targetSelect,nameInput,nameRow,editingLabel,draftLabel,appliedBox,saveOnly;
  function description(c){if(!c)return t('尚未读取');const name=c.provider==='chatgpt'?'ChatGPT':(c.base_url?.includes('models.sjtu.edu.cn')?'DeepSeek':'API');return name+' · '+(c.model&&c.model!=='deepseek-reasoner'||c.provider==='api'?c.model:t('尚未选择模型'));}
  function selected(role){const id=selects[role]?.value||'';return id?data.profiles.find(p=>p.id===id):data.default;}
  function fillPicker(s,chosen){s.replaceChildren();const d=node('option',t('默认连接')+' · '+description(data.default),s);d.value='';for(const p of data.profiles){const o=node('option',p.name+' · '+description(p),s);o.value=p.id;}s.value=data.profiles.some(p=>p.id===chosen)?chosen:'';}
  function choose(role,id,record=true){const s=selects[role];if(!s)return;s.value=id||'';if(record)choiceVersions[role]++;try{localStorage.setItem('mathpath-model-'+role,s.value);}catch{}renderStatus();}
  function picker(role,parent,label){if(!parent)return;const row=node('label',label,parent);row.className='model-profile-picker';const s=node('select',undefined,row);s.id=role+'-model-profile';selects[role]=s;s.setAttribute('aria-label',label);s.onchange=()=>choose(role,s.value);}
  picker('study',document.querySelector('.composer-head'),'本次学习模型');const chatForm=$('chat-form');if(chatForm){picker('chat',chatForm,'提问模型');chatForm.querySelector('.chat-model-choice')?.before(selects.chat.closest('label'));}
  function renderStatus(){const status=$('model-provider-status'),c=selected('study');if(status&&c){status.textContent=t('本次学习模型')+'：'+description(c)+(c.provider==='api'&&!c.has_api_key?' · '+t('尚未配置密钥'):'');status.setAttribute('data-state',c.provider==='api'&&!c.has_api_key?'warning':'ready');}
    if(appliedBox){appliedBox.replaceChildren();for(const [role,label]of [['study','本次学习'],['chat','随时提问']]){const r=node('div',undefined,appliedBox);node('span',t(label),r);node('strong',lastResult?.kind==='unknown'&&((target==='default'&&!selects[role]?.value)||target===selects[role]?.value)?t('保存结果未确认'):description(selected(role)),r);}node('small',t('此处显示实际选择；编辑表单不会自动切换。'),appliedBox);}}
  function currentSaved(){return target==='default'?(typeof modelSettings!=='undefined'&&modelSettings||data.default):data.profiles.find(p=>p.id===target);}
  function canReuseKey(){const c=target==='new'?data.default:currentSaved();return !!(c?.has_api_key&&typeof modelApiDestination==='function'&&modelApiDestination($('model-base-url').value)===modelApiDestination(c.base_url));}
  function changed(){if(!editorBaseline)return true;return !!$('model-api-key')?.value||JSON.stringify(fields())!==JSON.stringify(editorBaseline)||(target!=='default'&&nameInput?.value.trim()!==(currentSaved()?.name||''));}
  function renderEditor(){if(!targetSelect)return;const locked=busy||modelSettingsLoading||modelSettingsSaving||modelSettingsTesting;targetSelect.disabled=locked;nameInput.disabled=locked;saveOnly.disabled=locked;saveOnly.hidden=target==='default';
    nameRow.hidden=target==='default';editingLabel.textContent=t('正在编辑')+'：'+(target==='default'?t('默认连接'):target==='new'?t('新配置'):currentSaved()?.name||t('所选配置'));
    const dirty=changed(),draft=fields();draftLabel.textContent=(busy||modelSettingsSaving?t('正在保存'):lastResult?.kind==='error'?t('保存失败'):lastResult?.kind==='unknown'?t('保存结果未确认'):dirty?t('尚未保存'):t('与已保存配置一致'))+' · '+description(draft);draftLabel.dataset.state=busy||modelSettingsSaving?'pending':lastResult?.kind|| (dirty?'draft':'saved');
    const saved=currentSaved();$('model-settings-active').textContent=(saved?t('已保存配置')+'：'+description(saved):t('这是新配置，尚未保存。'))+(saved?.provider==='api'&&!saved.has_api_key?' · '+t('尚未配置密钥'):'');
    if(lastResult){$('model-settings-message').textContent=lastResult.kind==='success'?lastResult.message:'';$('model-settings-error').textContent=lastResult.kind!=='success'?lastResult.message:'';$('model-settings-error').hidden=lastResult.kind==='success';}
    const button=$('model-settings-save');button.textContent=busy||modelSettingsSaving?t('正在保存…'):t('保存并切换');button.disabled=locked||!modelSettings;
    $('model-settings-test').hidden=draft.provider!=='api'||target!=='default';$('model-settings-clear').hidden=draft.provider!=='api'||target!=='default';
    if(busy)for(const id of controls)$ (id).disabled=true;
    renderGptChoices();renderStatus();
  }
  function draftChanged(){if(busy)return;lastResult=null;$('model-settings-message').textContent='';$('model-settings-error').hidden=true;renderEditor();}
  function fillTarget(value){target=value;lastResult=null;const c=currentSaved()||(typeof modelSettings!=='undefined'&&modelSettings)||data.default;
    if(!c)return;nameInput.value=target==='new'?'':c.name||'';for(const [id,key]of [['model-provider','provider'],['model-base-url','base_url'],['model-model','model'],['model-api-format','api_format'],['model-output-mode','output_mode']])$(id).value=c[key];$('model-api-key').value='';
    previousProvider=c.provider;apiDraft=c.provider==='api'?{...fields()}:null;gptDraft=c.provider==='chatgpt'&&c.model!=='deepseek-reasoner'?c.model:'';editorBaseline={...fields()};targetSelect.value=target;
    if(typeof renderModelSettingsControls==='function')renderModelSettingsControls();renderEditor();if(c.provider==='chatgpt')catalog(false);
  }
  function fillTargets(){if(!targetSelect)return;targetSelect.replaceChildren();for(const [id,text]of [['default',t('默认连接')],...data.profiles.map(p=>[p.id,p.name+' · '+description(p)]),['new',t('＋ 新增配置')]]){const o=node('option',text,targetSelect);o.value=id;}if(target!=='new'&&target!=='default'&&!data.profiles.some(p=>p.id===target))target='default';targetSelect.value=target;}
  async function refresh(){const version=++refreshVersion;const r=await fetch('/settings/model/profiles',{cache:'no-store'});if(!r.ok)throw Error(t('配置列表未能读取'));const next=await r.json();if(version!==refreshVersion)return;data=next;for(const [role,s]of Object.entries(selects)){let id=s.value;try{if(!s.options.length)id=localStorage.getItem('mathpath-model-'+role)||'';}catch{}fillPicker(s,id);}fillTargets();renderStatus();}
  async function saveEditor(use=true){if(busy||modelSettingsLoading||modelSettingsSaving||!modelSettings)return;
    const wanted=fields(),selectedTarget=target,versions={...choiceVersions};lastResult=null;
    if(wanted.provider==='chatgpt'&&(!wanted.model||wanted.model==='deepseek-reasoner')){lastResult={kind:'error',message:t('请选择 GPT 模型；没有列表时先完成登录，再刷新账号可用模型。')};renderEditor();return;}
    if(selectedTarget!=='default'&&!nameInput.value.trim()){lastResult={kind:'error',message:t('请填写配置名称。')};renderEditor();nameInput.focus();return;}
    busy=true;renderEditor();let saved=null;
    try{
      if(selectedTarget==='default'){
        const before=modelSettings.revision;await saveModelSettings();
        if(modelSettingsNeedsReload){lastResult={kind:'unknown',message:t('尚不能确认保存结果。请点击重新读取，再核对实际选择。')};return;}
        if(modelSettings.revision===before){lastResult={kind:'error',message:t('保存失败')+'：'+($('model-settings-error').textContent||t('请检查输入后重试。'))};return;}
        saved={...modelSettings};++refreshVersion;data.default=saved;
      }else{
        const payload={...wanted,name:nameInput.value.trim()};if(selectedTarget!=='new')payload.id=selectedTarget;else payload.copy_default_key=true;
        if(wanted.provider==='api'&&$('model-api-key').value)payload.api_key=$('model-api-key').value;
        const pending=fetch('/settings/model/profiles',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});$('model-api-key').value='';delete payload.api_key;
        const r=await pending,v=await r.json();if(!r.ok){const error=Error(typeof v.detail==='string'?v.detail:t('保存未完成。'));error.confirmedFailure=r.status>=400&&r.status<500;throw error;}
        saved=v;++refreshVersion;data.profiles=[...data.profiles.filter(p=>p.id!==v.id),v];target=v.id;
      }
      // Use the acknowledged result immediately; a metadata refresh is not part of saving.
      for(const s of Object.values(selects))fillPicker(s,s.value);fillTargets();editorBaseline={...fields()};nameInput.value=saved.name||'';
      const applied=[];if(use)for(const role of ['study','chat'])if(choiceVersions[role]===versions[role]){choose(role,selectedTarget==='default'?'':saved.id);applied.push(role);}
      lastResult={kind:'success',message:(use&&applied.length?t('已保存并切换')+'（'+applied.map(r=>t(r==='study'?'本次学习':'随时提问')).join('、')+'）':t('配置已保存，实际模型选择保留'))+'：'+description(saved)+'。'+t('保存不等于连接测试；没有自动生成内容。')};
    }catch(error){lastResult=error.confirmedFailure?{kind:'error',message:t('保存失败')+'：'+error.message+' '+t('实际模型选择未更改；请修正后重试。')}:{kind:'unknown',message:t('保存结果未确认')+'：'+t('请点击重新读取，核对是否已保存；没有自动重发。')};}
    finally{busy=false;$('model-api-key').value='';if(typeof renderModelSettingsControls==='function')renderModelSettingsControls();renderEditor();}
  }
  const body=document.querySelector('.model-settings-body');
  if(body){const description=$('model-settings-description');description.textContent='选择配置、修改连接，再保存并切换。保存成功与连接测试分别显示；API 密钥只在本机加密保存。';
    const top=node('section');top.className='model-editor-head';body.prepend(top);appliedBox=node('div',undefined,top);appliedBox.id='model-actual-selection';appliedBox.className='model-actual-selection';appliedBox.setAttribute('aria-live','polite');
    const label=node('label','编辑配置',top);targetSelect=node('select',undefined,label);targetSelect.id='saved-model-profile';targetSelect.onchange=()=>fillTarget(targetSelect.value);
    editingLabel=node('p',undefined,top);editingLabel.id='model-editing-target';nameRow=node('label','配置名称',top);nameInput=node('input',undefined,nameRow);nameInput.id='model-profile-name';nameInput.maxLength=80;nameInput.placeholder='例如：GPT / 数学推理';nameInput.oninput=draftChanged;
    draftLabel=node('p',undefined,top);draftLabel.id='model-settings-draft';draftLabel.className='model-draft-state';draftLabel.setAttribute('role','status');
    const reread=node('button','重新读取已保存配置',top);reread.type='button';reread.className='text-button';reread.onclick=async()=>{if(busy)return;try{await refresh();if(target==='default'){modelSettingsNeedsReload=true;await loadModelSettings();}fillTarget(target);}catch(error){lastResult={kind:'unknown',message:error.message};renderEditor();}};
    const form=$('model-settings-form');form.noValidate=true;form.addEventListener('input',draftChanged);form.addEventListener('change',draftChanged);
    const actions=$('model-settings-save').parentElement;saveOnly=node('button','保存到配置列表',actions);saveOnly.type='button';saveOnly.className='secondary-button';saveOnly.onclick=()=>saveEditor(false);
    const plan=node('p','保存并切换后，新学习和随时提问将使用此配置；已开始的请求保持原模型。',form);plan.className='model-switch-plan';actions.before(plan);
    const oldNote=actions.nextElementSibling;if(oldNote)oldNote.textContent='新学习和提问仍可分别选择其他配置。连接测试仅在你点击测试时发送。';
    $('model-provider').addEventListener('change',()=>{const now=$('model-provider').value;if(now===previousProvider)return;
      if(previousProvider==='api')apiDraft={...fields(),provider:'api'};else gptDraft=$('model-model').value;
      previousProvider=now;if(now==='chatgpt'){$('model-model').value=gptDraft||modelChoices[0]?.id||'';renderGptChoices();catalog(false);}else{const c=apiDraft||DEFAULT_MODEL_SETTINGS;for(const [id,k]of [['model-base-url','base_url'],['model-model','model'],['model-api-format','api_format'],['model-output-mode','output_mode']])$(id).value=c[k];}
      $('model-api-key').value='';lastResult=null;renderModelSettingsControls();renderEditor();
    });
    window.addEventListener('mathpath-model-settings-rendered',renderEditor);
  }
  let modelChoices=[],catalogVersion=0;const loginSection=$('chatgpt-login-section');let gptSelect,catalogButton,catalogMessage;
  function renderGptChoices(){if(!gptSelect)return;const current=$('model-model').value,valid=current&&current!=='deepseek-reasoner';gptSelect.replaceChildren();
    const p=node('option',t('请选择 GPT 模型'),gptSelect);p.value='';for(const m of modelChoices){const o=node('option',m.name+' · '+m.id,gptSelect);o.value=m.id;}
    if(valid&&!modelChoices.some(m=>m.id===current)){const o=node('option',current+' · '+t('已保存，列表待刷新'),gptSelect);o.value=current;}
    gptSelect.value=valid?current:'';gptSelect.disabled=busy||modelSettingsSaving||modelSettingsLoading;
  }
  async function catalog(force=false){if(!gptSelect)return;const version=++catalogVersion;catalogButton.disabled=true;catalogMessage.textContent=t('正在读取模型列表…');try{const r=await fetch('/settings/chatgpt/models'+(force?'/refresh':''),{method:force?'POST':'GET',cache:'no-store'});const v=await r.json();if(!r.ok)throw Error(typeof v.detail==='string'?v.detail:t('模型列表未能读取'));if(version!==catalogVersion)return;modelChoices=v.models||[];
      // Never replace an existing selection when a delayed list arrives.
      if($('model-provider').value==='chatgpt'&&!$('model-model').value&&modelChoices.length)$('model-model').value=gptDraft||modelChoices[0].id;
      renderGptChoices();catalogMessage.textContent=modelChoices.length?t('请选择具体模型。刷新列表不会生成文本。'):t('请完成登录后刷新模型列表。');renderEditor();
    }catch(error){if(version===catalogVersion)catalogMessage.textContent=error.message;}finally{if(version===catalogVersion)catalogButton.disabled=false;}}
  if(loginSection){const row=node('label','GPT 模型',loginSection);row.className='model-profile-picker';gptSelect=node('select',undefined,row);gptSelect.id='chatgpt-model-select';catalogButton=node('button','刷新账号可用模型',loginSection);catalogButton.type='button';catalogButton.className='secondary-button';catalogMessage=node('p',undefined,loginSection);catalogMessage.className='model-setting-note';gptSelect.oninput=gptSelect.onchange=()=>{$('model-model').value=gptSelect.value;gptDraft=gptSelect.value;draftChanged();};catalogButton.onclick=()=>catalog(true);renderGptChoices();catalog(false);}
  window.MathPathGptModels={load:()=>catalog(false)};
  window.MathPathModels={headers:role=>{const id=selects[role]?.value||'';return id?{'X-MathPath-Model-Profile':id}:{};},refresh,renderStatus,canReuseKey,saveEditor,draftChanged,isSaving:()=>busy,
    defaultSaved:record=>{++refreshVersion;data.default=record;renderStatus();},defaultLoaded:record=>{data.default=record;if(target==='default'){editorBaseline={...fields()};previousProvider=record.provider;apiDraft=record.provider==='api'?{...fields()}:null;gptDraft=record.provider==='chatgpt'&&record.model!=='deepseek-reasoner'?record.model:'';}renderEditor();},openEditor:()=>{if(!busy){target='default';lastResult=null;fillTarget('default');}else renderEditor();}};
  refresh().then(()=>{fillTargets();renderEditor();}).catch(()=>{});window.addEventListener('focus',()=>refresh().catch(()=>{}));
})();
