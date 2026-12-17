/* Sample the player's decoded frames. Only JPEGs and caption text cross the local bridge. */
(() => {
  'use strict';
  async function key(description) {
    const meta = description.metadata;
    const identity = description.uri.startsWith('blob:') && meta?.named && meta.course && meta.date && meta.start
      ? [location.origin, meta.course, meta.date, meta.start, description.duration].join('|') : description.key;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('snapshots|' + identity));
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('');
  }

  function seek(video, second, signal) {
    if (signal.aborted) return Promise.reject(new DOMException('已停止', 'AbortError'));
    if (!video.seeking && video.readyState >= 2 && Math.abs(video.currentTime-second) < .04) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const done = error => {
        clearTimeout(timer);
        video.removeEventListener('seeked', ready);
        video.removeEventListener('emptied', replaced);
        signal.removeEventListener('abort', abort);
        error ? reject(error) : resolve();
      };
      const abort = () => done(new DOMException('已停止', 'AbortError'));
      const ready = () => Math.abs(video.currentTime-second) < .3 ? done() : replaced();
      const replaced = () => done(Error('回放已切换，已停止读取。'));
      const timer = setTimeout(() => done(Error('播放器定位超时。请点播放后重试。')), 8000);
      video.addEventListener('seeked', ready);
      video.addEventListener('emptied', replaced);
      signal.addEventListener('abort', abort, {once:true});
      try {video.currentTime=second;} catch(error) {done(error);}
    });
  }

  function capture(video, canvas, preview, previous) {
    if (!video.videoWidth || !video.videoHeight) return null;
    const ctx = preview.getContext('2d', {willReadFrequently:true});
    ctx.drawImage(video, 0, 0, preview.width, preview.height);
    const pixels = ctx.getImageData(0, 0, preview.width, preview.height).data;
    let changed = 0;
    if (previous) for (let i=0;i<pixels.length;i+=4) {
      if (Math.abs(pixels[i]-previous[i])+Math.abs(pixels[i+1]-previous[i+1])+Math.abs(pixels[i+2]-previous[i+2]) > 48) changed++;
    }
    if (previous && changed < preview.width*preview.height*.012) return null;
    const scale = Math.min(1, 1280/video.videoWidth, 800/video.videoHeight);
    canvas.width=Math.max(1,Math.round(video.videoWidth*scale));canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
    canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
    for (const quality of [.8,.55,.32]) {
      const jpeg=canvas.toDataURL('image/jpeg',quality).split(',')[1];
      if (jpeg && jpeg.length<=135000) return {pixels,jpeg};
    }
    throw Error('画面过大，请使用整段识别。');
  }

  async function generate(video, description, api, {signal, progress, onJob, isCurrent, deferAnalysis=false}) {
    const check=()=>{
      if (signal.aborted) throw new DOMException('已停止', 'AbortError');
      if (!isCurrent() || !MathPathDirectVideo.sameSource(video,description)) throw Error('已切换课堂，采样已停止。');
    };
    check();
    const source_key=await key(description);
    let job=(await api('videoBinding',{source_key})).lecture;
    if (!job) {
      const previous=(await api('videoBinding',{source_key:description.key})).lecture;
      if(previous?.status==='completed')job=previous;
    }
    if (!job) {
      if (!(await api('videoSettings')).configured) throw Error('请先在 MathPath 中连接数学模型。');
      check();
      const original=video.currentTime, playing=!video.paused, frames=[], captions=new Map();
      const tracks=Array.from(video.textTracks||[]).filter(t=>t.kind==='captions'||t.kind==='subtitles');
      const track=tracks.find(t=>t.mode==='showing')||tracks[0], oldMode=track?.mode;
      const canvas=document.createElement('canvas'),preview=document.createElement('canvas');
      preview.width=96;preview.height=54;
      let readable=true;
      function readCaptions() {
        for (const cue of track?.cues||[]) {
          const start=Math.max(0,cue.startTime),end=Math.min(description.duration,cue.endTime);
          const text=String(cue.text||'').trim().slice(0,1500);
          if (text && end>start && captions.size<5500) captions.set(JSON.stringify([start,end,text]),{start,end,text});
        }
      }
      try {
        video.pause();
        if (track && oldMode==='disabled') track.mode='hidden';
        for (let start=0;start<description.duration;start+=300) {
          let previous=null;
          const length=Math.min(300,description.duration-start);
          const count=Math.min(3, Math.max(1,Math.ceil(length/40)));
          for (let i=0;i<count;i++) {
            check();
            const at=start+length*(i+.5)/count;
            progress('正在取板书与字幕 · '+Math.floor(at/60)+' / '+Math.ceil(description.duration/60)+' 分钟');
            await seek(video,at,signal);check();readCaptions();
            if (readable) try {
              const sample=capture(video,canvas,preview,previous);
              if (sample) {previous=sample.pixels;frames.push({time:Math.min(at,video.currentTime),jpeg:sample.jpeg});}
            } catch(error) {
              if (error.name!=='SecurityError') throw error;
              readable=false;
              if (!track) throw Error('此播放器限制截图，也没有可读字幕。请展开更多选项，使用整段识别。');
            }
          }
        }
      } finally {
        if (track && oldMode==='disabled') track.mode=oldMode;
        if (isCurrent() && MathPathDirectVideo.sameSource(video,description)) {
          video.currentTime=original;
          if (playing) video.play().catch(()=>{});
        }
      }
      check();
      if (!frames.length && !captions.size) throw Error('没有读到板书或字幕。请展开更多选项，使用整段识别。');
      progress('正在保存课堂采样…');
      job=await api('snapshotImport',{source_key,title:description.title.slice(0,150),duration:description.duration,frames,captions:[...captions.values()]});
    }
    check();onJob(job);
    if (deferAnalysis || job.status==='completed') return job;
    job=await api('videoAnalyze',{job_id:job.id});check();onJob(job);return job;
  }
  globalThis.MathPathSnapshots={key,generate};
})();
