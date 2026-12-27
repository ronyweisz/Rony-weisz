// Small DOM helpers shared by the screens.
import {L} from './i18n.js';
export function h(tag,props,...children){
  const [name,...classes]=tag.split('.'),e=document.createElement(name||'div');
  if(classes.length) e.className=classes.join(' ');
  for(const [k,v] of Object.entries(props||{})){
    if(v===undefined || v===null || v===false) continue;
    if(k.startsWith('on')) e.addEventListener(k.slice(2),v);
    else if(k==='class') e.className+=' '+v;
    else if(k==='style') e.style.cssText=v;
    else if(k in e && !['list','form','type','role','width','height'].includes(k)) e[k]=v;
    else e.setAttribute(k,v===true?'':v);
  }
  e.append(...children.flat(3).filter(c=>c!==null && c!==undefined && c!==false).map(c=>c instanceof Node?c:document.createTextNode(c)));
  return e;
}
const PATHS={
  left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',
  expand:'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',shrink:'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
  system:'M9 2v7l-2 5v8M15 2v6M4.5 14.5h5v4h-5zM13 8h8v7h-8zM15.5 11.5h3M17 15v3.5c0 2-4 2.5-7.5.5',
  bone:'M8.5 15.5l7-7M15.5 8.5a2.6 2.6 0 112.2-4.2 2.6 2.6 0 111.9 4.6 2.6 2.6 0 01-4.1-.4M8.5 15.5a2.6 2.6 0 10-2.2 4.2 2.6 2.6 0 10-1.9-4.6 2.6 2.6 0 004.1.4',
  home:'M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10',people:'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-7 7-7s7 3 7 7M16 3.5a4 4 0 010 7M18 14.5c2.5.8 4 3 4 6.5',
  list:'M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01',setup:'M9 4h6v3H9zM15 5h4v16H5V5h4M9 12l2 2 4-4M9 18h6',target:'M12 21a9 9 0 100-18 9 9 0 000 18zM12 15a3 3 0 100-6 3 3 0 000 6zM12 1v4M12 19v4M1 12h4M19 12h4',
  record:'M12 21a9 9 0 100-18 9 9 0 000 18zM12 16a4 4 0 100-8 4 4 0 000 8z',review:'M4 5h16v14H4zM10 9l5 3-5 3z',chart:'M4 4v16h16M8 15l3-4 3 2 5-7',cloud:'M7 18a4.5 4.5 0 01-.5-9A6 6 0 0118 10a4 4 0 010 8M12 20v-8M9 14l3-3 3 3',
  gear:'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-2-4-2 .7-2-1.2L14.5 4h-5L9 6.5 7 7.7 5 7l-2 4 2 1v0l-2 1 2 4 2-.7 2 1.2.5 2.5h5l.5-2.5 2-1.2 2 .7 2-4z',
  sensor:'M5 7h14v10H5zM9 11h2v2H9zM15 11v2M2 10v4M22 10v4',camera:'M3 7h12v10H3zM15 11l6-3v8l-6-3',plus:'M12 5v14M5 12h14',check:'M5 12.5l4.5 4.5L19 7.5',warn:'M12 3.5L2.5 20h19zM12 10v4.5M12 17.5h.01',x:'M6 6l12 12M18 6L6 18',
  dash:'M6 12h12',flag:'M5 21V4h13l-3 4.5 3 4.5H5',note:'M5 4h14v12l-4 4H5zM9 9h6M9 13h4',play:'M7 4.5v15l12-7.5z',pause:'M8 5v14M16 5v14',next:'M6 5v14l9-7zM18 5v14',back:'M18 5v14l-9-7zM6 5v14',stop:'M6 6h12v12H6z',repeat:'M4 12a8 8 0 0114-5l2 2M20 4v5h-5M20 12a8 8 0 01-14 5l-2-2M4 20v-5h5',
  down:'M12 4v11M7 11l5 5 5-5M4 20h16',up:'M12 20V9M7 13l5-5 5 5M4 4h16',folder:'M3 6h7l2 2h9v11H3z',trash:'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',search:'M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5',edit:'M4 20l1-4L16 5l3 3L8 19z',sync:'M4 8h13l-3-3M20 16H7l3 3',body:'M12 6a2 2 0 100-4 2 2 0 000 4zM12 6v8M12 9l-5 2M12 9l5 1M12 14l-4 7M12 14l4 3 1 5',more:'M5 12h.01M12 12h.01M19 12h.01'};
export function icon(name){
  const s=document.createElementNS('http://www.w3.org/2000/svg','svg');
  s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');s.classList.add('icon');
  s.innerHTML=`<path d="${PATHS[name]||''}"/>`;
  return s;
}
export const button=(text,onclick,{icon:i,kind='',disabled,title,name}={})=>h('button',{type:'button',class:kind,onclick,disabled,title,'data-name':name},i&&icon(i),text&&h('span',null,text));
const MARK={pass:'check',good:'check',warn:'warn',fail:'x',bad:'x',na:'dash',busy:'sync'};
export const badge=(level,text)=>h('span.badge.'+level,null,icon(MARK[level]||'dash'),text);
export const field=(label,input,hint)=>h('label.field',null,h('span',null,label),input,hint&&h('small',null,hint));
export const input=(value,onchange,props={})=>h('input',{value:value??'',onchange:e=>onchange(e.target.value,e.target),...props});
export const choose=(value,options,onchange,props={})=>h('select',{onchange:e=>onchange(e.target.value,e.target),...props},options.map(([v,t])=>h('option',{value:v,selected:String(v)===String(value)},t)));
export const tick=(checked,text,onchange,props={})=>h('label.tick',null,h('input',{type:'checkbox',checked,onchange:e=>onchange(e.target.checked),...props}),h('span',null,text));
export const card=(title,...body)=>h('section.card',null,title&&h('h2',null,title),...body);
export const row=(...c)=>h('div.row',null,...c);
export const empty=(text,...actions)=>h('div.empty',null,h('p',null,text),row(...actions));
export const table=(head,rows)=>h('div.scroll',null,h('table',null,h('thead',null,h('tr',null,head.map(t=>h('th',{scope:'col'},t)))),h('tbody',null,rows.map(r=>h('tr',null,r.map(c=>h('td',null,c)))))));

export function toast(text,level='good'){
  const host=document.querySelector('#toasts'),t=h('div.toast.'+level,{role:level==='bad'?'alert':'status'},icon(MARK[level]||'check'),h('span',null,text));
  for(const old of [...host.children].slice(0,-2)) old.remove();
  host.append(t);
  setTimeout(()=>t.remove(),level==='good'?4500:9000);
}
export const failed=e=>{console.error(e);toast(e.message||String(e),'bad')};
// Runs a button's work once, shows errors.
export const busy=work=>async e=>{
  const b=e?.currentTarget;
  if(b?.dataset.busy) return;
  if(b){b.dataset.busy='1';b.disabled=true}
  try{await work(e)}catch(x){failed(x)}finally{if(b){delete b.dataset.busy;b.disabled=false}}
};
// Resolves to the chosen value or null. body may hold inputs; ok() returns the value, or a string starting with '!' to show a problem.
export function dialog({title,body,ok=()=>true,yes=L('אישור','OK'),no=L('ביטול','Cancel'),danger=false,wide=false}){
  return new Promise(done=>{
    const problem=h('p.problem',{role:'alert'}),d=h('dialog',{class:wide?'wide':''},
      h('form',{method:'dialog',onsubmit:async e=>{
        e.preventDefault();
        const v=await ok();
        if(typeof v==='string' && v[0]==='!'){problem.textContent=v.slice(1);return}
        d.close();done(v);
      }},h('h2',null,title),body,problem,h('div.row.end',null,no&&h('button',{type:'button',class:'quiet',onclick:()=>{d.close();done(null)}},no),h('button',{class:danger?'danger':'primary'},yes))));
    d.addEventListener('cancel',()=>done(null));
    d.addEventListener('close',()=>d.remove());
    document.body.append(d);
    d.showModal();
  });
}
export const ask=(title,text,options)=>dialog({title,body:h('p',null,text),...options});
