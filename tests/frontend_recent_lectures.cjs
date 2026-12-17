"use strict";
// Recent navigation: mixed records, exact lecture destinations, passive failures.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const support=fs.readFileSync(path.join(__dirname,'frontend_v03.cjs'),'utf8');
const Element=new Function('require','__dirname',support.slice(0,support.indexOf('function makeEnvironment'))+'\nreturn Element;')(require,__dirname);
Element.prototype.insertBefore=function(child,before){child.remove();child.parentElement=this;const i=this.children.indexOf(before);if(i<0)this.children.push(child);else this.children.splice(i,0,child);};
const document={createElement(tag){const e=new Element(tag,this);e.dataset={};return e;},getElementById(id){return this.root.querySelectorAll('*').find(e=>e.id===id)||null;},querySelector(s){return this.root.querySelector(s);}};
// This small harness matches only selectors used by the sidebar script.
const originalMatches=Element.prototype.matches;Element.prototype.matches=function(s){return s==='*'||originalMatches.call(this,s);};
document.root=document.createElement('html');document.body=document.createElement('body');document.root.append(document.body);
const nav=document.createElement('nav');nav.className='desktop-navigation';document.body.append(nav);const search=document.createElement('button');search.id='desktop-search-button';nav.append(search);
const requests=[],events={};let sequences=[],lectures=[{id:'same-id',filename:'<img onerror=bad>.mp4',created_at:'2026-11-16T10:00:00Z',updated_at:'2026-11-16T10:00:00Z'}],fail=false;
const location={pathname:'/',search:'',href:'/'},histories=[{id:'same-id',title:'原学习记录',created_at:'2026-11-15T10:00:00Z',updated_at:'2026-11-15T10:00:00Z'}];
const context=vm.createContext({document,location,URLSearchParams,Map,Set,Date,Promise,encodeURIComponent,MutationObserver:class{observe(){}},window:{addEventListener(t,f){events[t]=f;}},fetch:async url=>{requests.push(url);return {ok:!(url==='/lectures'&&fail),json:async()=>url==='/lectures'?lectures:url==='/lectures/sequences'?sequences:url.startsWith('/library/histories?')?histories:[]};}});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../static/sidebar_tree.js'),'utf8'),context);
async function main(){
 await context.window.MathPathTree.refresh();
 const list=document.getElementById('recent-studies-items');
 assert.equal(list.children[0].dataset.record,'lecture-same-id');assert.equal(list.children[1].dataset.record,'same-id','lecture IDs cannot collide with study IDs');
 const lecture=list.children[0],title=lecture.querySelector('.tree-record-title');assert.match(title.textContent,/课堂视频.*<img/);assert.equal(lecture.querySelectorAll('img').length,0,'source filename stays literal text');
 title.onclick();assert.equal(location.href,'/classroom?lecture=same-id');
 fail=true;await context.window.MathPathTree.refresh();assert(list.children.some(e=>e.dataset.record==='same-id'),'lecture list failure preserves study records');assert(list.children.includes(lecture),'temporary failure retains existing lecture navigation');
 fail=false;lectures=[];await context.window.MathPathTree.refresh();assert(!list.children.includes(lecture),'deleted lectures leave recent navigation');assert(list.children.some(e=>e.dataset.record==='same-id'));
 sequences=[{id:'group-id',title:'代数连续课堂',updated_at:'2026-11-17T00:00:00Z',entries:[{job_id:'first-class',title:'第一节'},{job_id:'second-class',title:'第二节'}]}];await context.window.MathPathTree.refresh();
 const group=list.children[0];assert.equal(group.dataset.record,'sequence-group-id');group.querySelector('.tree-record-title').onclick();assert.equal(location.href,'/classroom?sequence=group-id');
 const index=group.querySelector('.sidebar-content-index');index.children[1].onclick();assert.equal(location.href,'/classroom?sequence=group-id&lecture=second-class');
 assert(requests.every(u=>u==='/lectures'||u==='/lectures/sequences'||u==='/research/workspaces'||u.startsWith('/library/histories?')),'listing never reads video bytes or calls a model');
 console.log('PASS recent lectures: chronological mixed records, exact classroom route, namespaced IDs, literal filenames, passive failures and deletion.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
