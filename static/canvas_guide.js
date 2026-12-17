(() => {
  "use strict";
  const section=document.getElementById("pair-section");if(!section)return;
  if(location.pathname==='/canvas-setup'){document.title='MathPath · Chrome 插件连接';document.getElementById('pair-title').textContent='Chrome 插件连接';}
  const el=(tag,text,parent)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(parent)parent.append(n);return n;};
  const box=el("details");box.className="canvas-guide";box.open=true;(document.getElementById("pair-guide")||section).append(box);
  el("summary","Chrome 插件：安装与连接（5 步）",box);
  const list=el("ol",undefined,box);
  const one=el("li",undefined,list);el("strong","保持 MathPath 运行，在 Chrome 打开连接页",one);el("p","入口：MathPath 左下角“设置”→“Chrome 插件连接”。复制下面的本机地址，在 Chrome 地址栏粘贴打开；配对必须在安装插件的浏览器中完成。",one);
  const open=el('button','在浏览器打开连接页',one);open.type='button';open.className='quiet';open.onclick=async()=>{if(window.pywebview?.api?.open_canvas_guide){await window.pywebview.api.open_canvas_guide();}else window.open(location.origin+'/canvas-setup','_blank','noopener');};
  el('p','上面的按钮使用系统默认浏览器；如果它不是 Chrome，请复制本机地址自行在 Chrome 打开。',one);
  const address=el("code",location.origin,one),copy=el("button","复制本机地址",one);copy.type="button";copy.className="quiet";copy.onclick=async()=>{try{await navigator.clipboard.writeText(location.origin);copy.textContent="已复制";}catch{copy.textContent="请手动复制左边地址";}};
  const page=el('code',location.origin+'/canvas-setup',one),copyPage=el('button','复制连接页地址',one);copyPage.type='button';copyPage.className='quiet';copyPage.onclick=async()=>{try{await navigator.clipboard.writeText(location.origin+'/canvas-setup');copyPage.textContent='已复制';}catch{copyPage.textContent='请手动复制左边地址';}};
  const two=el("li",undefined,list);el("strong","安装分享包中的浏览器扩展（只需一次）",two);el("p","Chrome 地址栏输入 chrome://extensions；Edge 输入 edge://extensions。开启“开发者模式”→“加载已解压的扩展程序”→选择分享包里的“Canvas伴学扩展”文件夹。看到 MathPath 卡片且没有报错，再做下一步。",two);
  el('p','找不到插件文件夹？先把 MathPath 的 Windows 分享 ZIP 完整解压，再进入解压后的文件夹 → Canvas伴学扩展。应直接看到 manifest.json；不要选 ZIP、整个分享包或里面的 vendor 文件夹。仅下载 EXE 不含外部插件文件夹。',two);
  const three=el("li",undefined,list);el("strong","让扩展连接这台电脑的 MathPath",three);el("p","点击浏览器工具栏的拼图图标 → MathPath。把上面复制的本机地址填进去 → 点击“连接 MathPath”→ 在新打开的本机页面点击“允许这个扩展连接”。此步骤不需要 Canvas 密钥，也不需要把密码交给扩展。",three);
  const four=el("li",undefined,list);el("strong","选择数学模型",four);el("p","沿用 MathPath 中选择的模型。使用看图模型时会发送本次截图；DeepSeek 文字模型读取本机识别后的板书文字。",four);
  const five=el("li",undefined,list);el("strong","回到课堂，按 W 截板书",five);el("p","按 W 整理当前画面，按 Q 提问，按 R 回看关系图，按 Esc 收起。“生成笔记”会把板书与问答一起保存。",five);
  const status=el("p","正在检查连接…",box);status.setAttribute("role","status");
  const refresh=el("button","检查是否连好",box);refresh.type="button";refresh.className="quiet";
  async function check(){refresh.disabled=true;try{const r=await fetch("/canvas/pair/status",{cache:"no-store"});if(!r.ok)throw Error();const v=await r.json();status.textContent=v.connected?"本机已配对扩展。接下来到回放页刷新；配对成功不代表已经读到了播放器。":"尚未配对：完成上面的第 2、3 步后，再点击检查。";}catch{status.textContent="无法确认连接，请检查主程序是否保持运行，并使用当前本机地址。";}finally{refresh.disabled=false;}}
  refresh.onclick=check;window.addEventListener("mathpath-paired",check);check();
  const detail=el("details",undefined,box);el("summary","常见情况：我看不到侧栏 / 没有当前内容 / 全屏后消失",detail);
  el("p","确认扩展已启用并允许访问交大课堂网站，再刷新回放页。键盘焦点在输入框外时，按 W 截图，按 Q 提问。播放器限制直接读取画面时，可点一次浏览器工具栏的 MathPath 图标授权本页截图。",detail);
  const demo=el("a","先用本地合成回放试一遍 →",box);demo.href="/canvas-demo";
})();
