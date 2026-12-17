"use strict";
const trustedStorage = chrome.storage.local.setAccessLevel({accessLevel:"TRUSTED_CONTEXTS"});
const routes = Object.freeze({lectures:["GET","lectures"],workspaces:["GET","workspaces"],createWorkspace:["POST","workspaces"],context:["POST","context"],explain:["POST","explain"],ask:["POST","ask"],saveTheorem:["POST","theorems"],explore:["POST","explore"],guidance:["POST","guidance"],notesSettings:["GET","notes/settings"],generateNotes:["POST","notes/generate"],uiPreferences:["GET","ui-preferences"],modelProfiles:["GET","model-profiles"],videoSettings:["GET","video-settings"],videoImport:["POST","video-imports"]});
const clocks = new Map();
function localOrigin(value) {
  const u = new URL(value);
  if (u.protocol !== "http:" || u.hostname !== "127.0.0.1" || u.username || u.password || u.pathname !== "/" || u.search || u.hash) throw Error("地址须为 http://127.0.0.1:端口");
  return u.origin;
}
function pageSender(sender) {
  if (!sender.tab || typeof sender.frameId !== "number") return false;
  try { const u = new URL(sender.url); return (u.protocol === "https:" && ["oc.sjtu.edu.cn","v.sjtu.edu.cn"].includes(u.hostname)) || (u.protocol === "http:" && u.hostname === "127.0.0.1" && u.pathname === "/canvas-demo"); } catch { return false; }
}
function popupSender(sender) { return sender.url === chrome.runtime.getURL("popup.html"); }
function cleanBody(value) {
  const raw = JSON.stringify(value ?? {}); if (raw.length > 60000) throw Error("片段或问题过长，请缩短。"); return raw;
}
async function connection() {
  await trustedStorage;
  const {connection:c} = await chrome.storage.local.get("connection");
  if (!c || c.expires_at * 1000 <= Date.now()) throw Error("尚未连接 MathPath，请点击浏览器扩展图标连接。");
  return {...c,origin:localOrigin(c.origin)};
}
async function bridge(message) {
  let route = routes[message.action],rawBody=null;
  const b=message.body||{},uuid=v=>typeof v==='string'&&/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/.test(v);
  if(message.action==='datedNotes' && typeof b.course==='string' && b.course.trim() && b.course.length<=120 && /^\d{4}-\d\d-\d\d$/.test(b.date))
    route=['GET','dated-notes?course='+encodeURIComponent(b.course)+'&date='+encodeURIComponent(b.date)];
  if(message.action==='courseNotes' && typeof b.course==='string' && b.course.trim() && b.course.length<=120)
    route=['GET','course-notes?course='+encodeURIComponent(b.course)];
  if(message.action==='coursePreview' && typeof b.course==='string' && b.course.trim() && b.course.length<=120 && /^[a-f0-9]{64}$/.test(b.id))
    route=['GET','course-notes/'+b.id+'?course='+encodeURIComponent(b.course)];
  const boardPaths={boardList:'list',boardCapture:'capture',boardQuestion:'question',boardProcess:'process',boardSave:'save',boardImage:'image'};
  if(Object.hasOwn(boardPaths,message.action)){
    route=['POST','board/'+boardPaths[message.action]];
    if(message.action==='boardCapture'){
      rawBody=JSON.stringify(b);
      if(rawBody.length>2610000)throw Error('截图过大，请缩小播放器后重试。');
    }
  }
  if(message.action==='snapshotImport'){
    rawBody=JSON.stringify(b);
    if(new TextEncoder().encode(rawBody).length>16*1024*1024)throw Error('本次课堂采样超过容量。');
    route=['POST','snapshots'];
  }
  if(message.action==='sequenceCreate')route=['POST','sequence-groups'];
  if(['sequenceGet','sequenceAnalyze','sequenceCancel'].includes(message.action)&&uuid(b.group_id))route=[message.action==='sequenceGet'?'GET':'POST','sequence-groups/'+b.group_id+(message.action==='sequenceGet'?'':message.action==='sequenceAnalyze'?'/analyze':'/cancel')];
  if(message.action==='videoRename'&&uuid(b.job_id)&&typeof b.filename==='string'&&b.filename.length<=180)route=['POST','video-jobs/'+b.job_id+'/rename'];
  if(message.action==='videoBinding'&&typeof b.source_key==='string'&&/^[\da-f]{64}$/.test(b.source_key))route=['GET','video-bindings/'+b.source_key];
  if(message.action==='readerOutline'&&uuid(b.job_id)&&Number.isInteger(b.page)&&b.page>=0&&b.page<=100)route=['GET','video-jobs/'+b.job_id+'/outline?page='+b.page];
  if(message.action==='readerChapter'&&uuid(b.job_id)&&Number.isInteger(b.index)&&b.index>=0&&b.index<100)route=['GET','video-jobs/'+b.job_id+'/chapters/'+b.index];
  if(message.action==='videoFrame'&&uuid(b.job_id)&&Number.isInteger(b.index)&&b.index>=0&&b.index<1000)route=['GET','video-jobs/'+b.job_id+'/frames/'+b.index];
  if(['videoJob','videoAnalyze','videoCancel'].includes(message.action)&&uuid(b.job_id))route=[message.action==='videoJob'?'GET':'POST','video-jobs/'+b.job_id+(message.action==='videoJob'?'':message.action==='videoAnalyze'?'/analyze':'/cancel')];
  if(['videoFinish','videoAbort'].includes(message.action)&&uuid(b.import_id))route=['POST','video-imports/'+b.import_id+(message.action==='videoFinish'?'/finish':'/cancel')];
  if(message.action==='videoChunk'&&uuid(b.import_id)&&Number.isSafeInteger(b.offset)&&b.offset>=0&&b.offset<=2*1024**3&&typeof b.data==='string'&&b.data.length<=349528&&/^[A-Za-z0-9+/]*={0,2}$/.test(b.data)){
    const decoded=atob(b.data);if(!decoded.length||decoded.length>256*1024)throw Error('视频分块过大。');rawBody=Uint8Array.from(decoded,c=>c.charCodeAt(0));route=['POST','video-imports/'+b.import_id+'/chunks?offset='+b.offset];
  }
  if (!route) throw Error("不支持的伴学操作。");
  const selected=message.profile||'';if(selected&&!/^[a-f0-9]{32}$/.test(selected))throw Error('所选模型配置无效。');
  let jsonBody=message.body;if(['sequenceAnalyze','videoRename'].includes(message.action)){jsonBody={...b};delete jsonBody.group_id;delete jsonBody.job_id;}
  const c = await connection(), controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 150000);
  try {
    const response = await fetch(c.origin + "/canvas-bridge/" + route[1], {
      method:route[0],credentials:"omit",redirect:"error",signal:controller.signal,
      headers:{...(selected?{"X-MathPath-Model-Profile":selected}:{}),"Authorization":"Bearer " + c.token,"X-MathPath-Extension":chrome.runtime.id,...(route[0] === "POST" ? {"Content-Type":rawBody instanceof Uint8Array?'application/octet-stream':"application/json"} : {})},
      ...(route[0] === "POST" ? {body:rawBody||cleanBody(jsonBody)} : {})
    });
    if (!response.headers.get("content-type")?.includes("application/json")) throw Error("MathPath 没有返回有效数据，请检查端口。");
    const raw = await response.text(); if (raw.length > (message.action==='boardImage'?2610000:600000)) throw Error("返回片段过长。");
    const data = JSON.parse(raw); if (!response.ok) throw Error(typeof data.detail === "string" ? data.detail : "请求内容有缺项，请核对。"); return data;
  } finally { clearTimeout(timer); }
}
function selectClock(message, sender) {
  const v = message.clock;
  if (!v || typeof v.video_id !== "string" || !/^[\da-f-]{36}$/.test(v.video_id) || !Number.isFinite(v.time) || v.time < 0 || v.time > 10800 || !Number.isFinite(v.area) || v.area < 0 || v.area > 1e9 || typeof v.playing !== "boolean" || typeof v.caption !== "string" || v.caption.length > 8000) throw Error("无效播放状态");
  const id = sender.tab.id, frames = clocks.get(id) || new Map();
  frames.set(sender.frameId,{...v,frame:sender.frameId,seen:Date.now()});
  for (const [key,row] of frames) if (Date.now()-row.seen > 5000) frames.delete(key);
  clocks.set(id,frames); if (clocks.size > 100) clocks.delete(clocks.keys().next().value);
  const candidates = [...frames.values()].filter(r => r.area > 0).sort((a,b) => Number(b.playing)-Number(a.playing) || b.area-a.area);
  const primary = candidates[0] || null;
  chrome.tabs.sendMessage(id,{kind:"primaryClock",clock:primary}).catch(() => {});
  const parentCourse=frames.get(0)?.course;
  const parent=frames.get(0);
  return {primary,date:/^\d{4}-\d\d-\d\d$/.test(parent?.date)?parent.date:'',start:/^\d\d:\d\d$/.test(parent?.start)?parent.start:'',course:typeof parentCourse==='string'?parentCourse.slice(0,120):''};
}
function chosenFrame(id){
  const recent=[...(clocks.get(id)?.values()||[])].filter(r=>Date.now()-r.seen<5500&&r.area>0);
  recent.sort((a,b)=>Number(b.playing)-Number(a.playing)||b.area-a.area);
  return recent[0]?.frame||0;
}
async function visibleBoard(sender,rect){
  const id=sender.tab.id,win=sender.tab.windowId;
  const active=async()=>{const [tab]=await chrome.tabs.query({active:true,windowId:win});if(tab?.id!==id)throw Error('请回到要截取的课堂页面。');};
  await active();
  let box=rect;
  if(sender.frameId!==0){
    const top=await chrome.tabs.sendMessage(id,{kind:'boardFrameRect',origin:new URL(sender.url).origin},{frameId:0});
    if(!top)throw Error('请将课堂播放器单独打开再截图。');
    box={x:top.x+rect.x*top.w,y:top.y+rect.y*top.h,w:top.w*rect.w,h:top.h*rect.h};
  }
  if(!box||![box.x,box.y,box.w,box.h].every(Number.isFinite)||box.w<=0||box.h<=0)throw Error('当前没有可截图的画面。');
  let url;
  try{url=await chrome.tabs.captureVisibleTab(win,{format:'png'});}
  catch{throw Error('这个页面需要浏览器授权截图。请点一下工具栏的 MathPath 图标，收起弹窗，再按 W。');}
  await active();
  const bitmap=await createImageBitmap(await (await fetch(url)).blob());
  try{
    const x=Math.max(0,box.x)*bitmap.width,y=Math.max(0,box.y)*bitmap.height;
    const w=Math.min(1,box.x+box.w)*bitmap.width-x,h=Math.min(1,box.y+box.h)*bitmap.height-y;
    if(w<8||h<8)throw Error('请将要截取的内容移到可见区域。');
    const scale=Math.min(1,1520/w,1520/h),canvas=new OffscreenCanvas(Math.round(w*scale),Math.round(h*scale));
    canvas.getContext('2d').drawImage(bitmap,x,y,w,h,0,0,canvas.width,canvas.height);
    const blob=await canvas.convertToBlob({type:'image/jpeg',quality:0.88});
    const bytes=new Uint8Array(await blob.arrayBuffer());let encoded='';
    for(let i=0;i<bytes.length;i+=8192)encoded+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(encoded);
  }finally{bitmap.close();}
}
chrome.runtime.onMessage.addListener((message,sender,respond) => {
  (async () => {
    if (!popupSender(sender) && !pageSender(sender)) throw Error("伴学消息来源不匹配。");
    if(message.kind==='boardVisibility'&&pageSender(sender)){
      chrome.tabs.sendMessage(sender.tab.id,{kind:'boardOpenState',open:!!message.open}).catch(()=>{});return {};
    }
    if(message.kind==='boardFocus' && pageSender(sender) && ['capture','ask','review','open','minimize'].includes(message.action)){
      const id=sender.tab.id;
      await chrome.tabs.sendMessage(id,{kind:'boardAction',action:message.action},{frameId:chosenFrame(id)});
      return {};
    }
    if(message.kind==='boardVisible' && pageSender(sender))return {jpeg:await visibleBoard(sender,message.rect)};
    if (message.kind === "clock" && pageSender(sender)) return selectClock(message,sender);
    if (message.kind === "bridge" && pageSender(sender)) return {data:await bridge(message)};
    if (message.kind === "status") { try { const c = await connection(); return {connected:true,origin:c.origin,expires_at:c.expires_at}; } catch { return {connected:false}; } }
    if (message.kind === "preparePair" && popupSender(sender)) {
      const origin = localOrigin(message.origin), nonce = crypto.randomUUID();
      await chrome.storage.session.set({pending:{origin,nonce,created:Date.now()}});
      await chrome.tabs.create({url:origin + "/canvas-setup?extension_id=" + chrome.runtime.id + "&nonce=" + nonce});
      return {started:true};
    }
    if (message.kind === "forget" && popupSender(sender)) { await chrome.storage.local.remove("connection"); return {forgotten:true}; }
    if (message.kind === "openWorkbench") { const c = await connection(); await chrome.tabs.create({url:c.origin+"/research-workbench"+(message.section==="notes"?"#notes":"")}); return {opened:true}; }
    if(message.kind==='openCourseNotes' && pageSender(sender)){
      if(typeof message.course!=='string'||message.course.length>120|| (message.id && !/^[a-f0-9]{64}$/.test(message.id)))throw Error('笔记信息无效。');
      const c=await connection(),query=new URLSearchParams({course:message.course});
      if(message.id)query.set('id',message.id);
      await chrome.tabs.create({url:c.origin+'/notes/library?'+query});return {opened:true};
    }
    if(message.kind==='openSequence'&&typeof message.group_id==='string'&&/^[a-f0-9-]{36}$/.test(message.group_id)){const c=await connection();await chrome.tabs.create({url:c.origin+'/classroom?sequence='+message.group_id});return {opened:true};}
    if (message.kind === 'openAppearance') { const c=await connection(); await chrome.tabs.create({url:c.origin+'/?preferences=1'});return {opened:true}; }
    if (message.kind === 'openVideoSettings') { const c=await connection(); await chrome.tabs.create({url:c.origin+'/video-settings'});return {opened:true}; }
    throw Error("不支持的伴学操作。");
  })().then(value => respond({ok:true,...value})).catch(error => respond({ok:false,error:error.name === "AbortError" ? "请求超时，请稍后重试。" : error.message === "Failed to fetch" ? "无法连接本机 MathPath，请检查软件与端口。" : error.message}));
  return true;
});
chrome.runtime.onMessageExternal.addListener((message,sender,respond) => {
  (async () => {
    await trustedStorage;
    const {pending:p} = await chrome.storage.session.get("pending");
    if (!p || Date.now()-p.created > 300000 || message.kind !== "pair" || message.nonce !== p.nonce || message.origin !== p.origin) throw Error();
    const u = new URL(sender.url);
    if (u.origin !== p.origin || u.pathname !== "/canvas-setup" || u.searchParams.get("nonce") !== p.nonce || u.searchParams.get("extension_id") !== chrome.runtime.id || sender.frameId !== 0) throw Error();
    if (typeof message.token !== "string" || !/^[\w-]{40,100}$/.test(message.token) || !Number.isFinite(message.expires_at) || message.expires_at*1000 <= Date.now() || message.expires_at*1000 > Date.now()+31*86400000) throw Error();
    await chrome.storage.local.set({connection:{origin:p.origin,token:message.token,expires_at:message.expires_at}});
    await chrome.storage.session.remove("pending"); return {ok:true};
  })().then(respond).catch(() => respond({ok:false,error:"配对已过期或来源不匹配，请重新发起连接。"})); return true;
});
