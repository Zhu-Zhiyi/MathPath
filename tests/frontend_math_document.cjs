'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
class Element{
  constructor(tag){this.tagName=tag;this.children=[];this.attributes={};this.classList={add(){}};this.textContent='';}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;}
  setAttribute(k,v){this.attributes[k]=v;}
}
const document={createElement:t=>new Element(t),createTextNode:t=>({textContent:t})};
const window={katex:{render:(tex,node,opts)=>{node.tex=tex;node.opts=opts;}}};
const ctx=vm.createContext({window,document,URL});vm.runInContext(fs.readFileSync('static/math_document.js','utf8'),ctx);
const render=window.MathPathDocument.render,out=new Element('p');
render(out,'定理。\n\n设 $V$ 有限维。\n\n$$\\dim V=\\dim\\ker T+\\dim\\operatorname{im}T$$\n\n[核](#node:rn_kernel)；[出处](https://example.org/book#theorem)。[危险](javascript:alert(1)) <img src=x onerror=bad()>');
const all=[];function walk(e){all.push(e);for(const c of e.children||[])walk(c);}walk(out);
assert(all.some(e=>e.tex==='V'&&e.opts.trust===false));assert(all.some(e=>e.tex?.includes('dim')&&e.opts.displayMode));
const links=all.filter(e=>e.tagName==='a');assert.equal(links.length,2);assert.equal(links[0].href,'#node:rn_kernel');assert.equal(links[1].rel,'noopener noreferrer');
assert(!all.some(e=>e.tagName==='img'));assert(all.some(e=>e.textContent?.includes('<img')));assert.equal(window.MathPathDocument.safeLink('file:///c:/secret'),null);
assert.equal(window.MathPathDocument.safeLink('https://user:pass@example.org'),null);
render(out,'替换内容');assert.equal(out.children.length,1);assert.equal(out.children[0].children[0].textContent,'替换内容');
console.log('PASS mathematical document: paragraph/display math, exact node/source links, unsafe URLs and HTML remain inert, replacement rendering.');
