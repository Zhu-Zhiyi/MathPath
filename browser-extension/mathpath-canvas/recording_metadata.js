/* Visible recording labels only. No page APIs, cookies, signed URLs or tokens. */
(() => {
  'use strict';
  const clean=s=>String(s||'').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').trim();
  function parse(text,title=''){
    const match=String(text).match(/(20\d{2})[-年/](\d{1,2})[-月/](\d{1,2})日?(?:[ \t]+(\d{1,2}):(\d{2})(?:\s*[~～—–-]\s*(\d{1,2}):(\d{2}))?)?/);
    const lines=String(text).split(/[\r\n]+/).map(s=>s.trim()).filter(Boolean);
    let course=lines.find(s=>s.length<=100&&!/20\d{2}[-年/]|共\d+次|^(直播|点播|问题反馈|帮助中心|功能引导|课堂实录|MathPath)/.test(s))||'';
    if(!course&&title&&!/^(课堂实录|课堂回放|视频播放)$/.test(title.trim()))course=title.trim();
    const date=match?`${match[1]}-${match[2].padStart(2,'0')}-${match[3].padStart(2,'0')}`:'';
    const start=match?.[4]?`${match[4].padStart(2,'0')}:${match[5]}`:'',end=match?.[6]?`${match[6].padStart(2,'0')}:${match[7]}`:'';
    const named=!!(date&&start&&course),label=named?`${date}_${start.replace(':','-')}${end?'_'+end.replace(':','-'):''}_${clean(course)}`:clean(title)||'课堂回放';
    return {course:course.slice(0,100),date,start,end,label:label.slice(0,130),named};
  }
  function metadata(doc){const header=doc.querySelector('header,[role="banner"]');const display=header?.innerText||header?.textContent||'';const value=parse(display,doc.title);if(!value.date){const stamp=header?.querySelector?.('time[datetime]')?.getAttribute('datetime')||doc.title;const fallback=parse(String(stamp).replace(/(\d)T(\d)/,'$1 $2'));if(fallback.date)Object.assign(value,{date:fallback.date,start:fallback.start,end:fallback.end});}if(header){const first=[...header.querySelectorAll('h1,h2,span,div')].find(e=>!e.childElementCount&&e.textContent?.trim()&&!/20\d{2}[-年/]|共\d+次|^(直播|点播|问题反馈|帮助中心|功能引导)$/.test(e.textContent.trim()));if(first){value.course=first.textContent.trim().slice(0,100);if(value.date&&value.start)return parse(value.course+'\n'+value.date+' '+value.start+(value.end?'~'+value.end:''),doc.title);}}return value;}
  function candidates(doc){
    const current=metadata(doc),found=new Map();
    for(const e of doc.querySelectorAll('div,li,button,a')){
      const text=e.textContent?.trim()||'';
      if(text.length>220||!/(20\d{2})[-年/]/.test(text)||!(/第\s*\d+\s*节/.test(text)))continue;
      if([...e.children].some(c=>/第\s*\d+\s*节/.test(c.textContent||'')&&/20\d{2}[-年/]/.test(c.textContent||'')))continue;
      const time=parse(text,'');if(!time.date||!time.start||current.date&&time.date!==current.date)continue;
      const rect=e.getBoundingClientRect();if(!rect.width||!rect.height)continue;
      const key=time.date+' '+time.start;if(found.has(key))continue;
      const label=`${time.date}_${time.start.replace(':','-')}${time.end?'_'+time.end.replace(':','-'):''}_${clean(current.course)||'课堂回放'}`;
      found.set(key,{element:e,key,course:current.course,date:time.date,start:time.start,label,section:text.match(/第\s*\d+\s*周[^\n]*?第\s*\d+\s*节/)?.[0]||''});
    }
    return [...found.values()].sort((a,b)=>a.key.localeCompare(b.key)).slice(0,30);
  }
  function courseLabel(doc){
    const crumb=doc.querySelector('#breadcrumbs a[href*="/courses/"],[data-testid="course-name"]');
    const explicit=crumb?.textContent?.trim();
    if(explicit && explicit.length<=100)return explicit;
    const meta=metadata(doc);
    if(meta.named)return meta.course;
    const title=(meta.course||'').replace(/\s*[-|｜·]\s*(?:Canvas|课堂实录|上海交通大学.*)$/i,'').trim();
    return /^(?:课堂实录|课堂回放|视频播放|播放器|课堂|点播|Canvas|Recordings?)$/i.test(title)?'':title;
  }
  globalThis.MathPathRecording={parse,metadata,candidates,courseLabel};
})();
