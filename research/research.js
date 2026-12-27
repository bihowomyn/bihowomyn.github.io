(function(){
'use strict';
const data=window.BIHO_RESEARCH;
const $=x=>document.getElementById(x);
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const safe=s=>{try{const u=new URL(s);return u.protocol==='https:'?u.href:null}catch{return null}};
const link=(r)=>{const a=node('a',r.title);const u=safe(r.url);if(u){a.href=u;a.target='_blank';a.rel='noopener noreferrer'}return a};
const norm=s=>String(s??'').normalize('NFKC').toLowerCase().trim();
const matches=(query,values)=>norm(query).split(/\s+/).filter(Boolean).every(w=>norm(values.join(' ')).includes(w));
function refs(ids){const div=node('div',undefined,'rmeta');div.append('관련 참고처(원문 또는 탐색처): ');ids.forEach((id,i)=>{const r=data.resources.find(x=>x.id===id);if(r){if(i)div.append(' · ');div.append(link(r))}});return div}
function resourceCard(r){const a=node('article',undefined,'rcard');a.append(node('p',[r.kind,r.category,r.scope==='navigation'?'기관/자료 탐색':'기존 v1.0 선별 자료'].join(' · '),'rmeta'),node('h3'));a.lastChild.append(link(r));a.append(node('p',[r.publisher,r.year].filter(Boolean).join(' · '),'rmeta'),node('p',r.use));for(const tag of r.tags)a.append(node('span',tag,'rtag'));return a}
function renderResources(){const q=$('rq').value,c=$('rc').value;const rows=data.resources.filter(r=>(!c||r.category===c)&&matches(q,[r.title,r.publisher,r.category,r.kind,r.use,...r.tags]));$('resources-list').replaceChildren(...rows.map(resourceCard));$('count').textContent=rows.length+'개 자료';if(!rows.length)$('resources-list').append(node('p','일치하는 자료가 없습니다.'))}
for(const c of [...new Set(data.resources.map(x=>x.category))]){const o=node('option',c);o.value=c;$('rc').append(o)}
$('rq').oninput=renderResources;$('rc').onchange=renderResources;$('reset').onclick=()=>{$('rq').value='';$('rc').value='';renderResources()};
function renderConcepts(){const rows=data.concepts.filter(x=>matches($('cq').value,x.slice(0,3)));$('concept-list').replaceChildren(...rows.map(([ko,en,desc,ids])=>{const a=node('article',undefined,'rcard');a.append(node('h3',ko),node('p',en,'rmeta'),node('p',desc),refs(ids));return a}));if(!rows.length)$('concept-list').append(node('p','일치하는 개념이 없습니다.'))}
$('cq').oninput=renderConcepts;
for(const [title,body] of data.principles){const a=node('article',undefined,'rrow');a.append(node('h3',title),node('p',body));$('principles').append(a)}
for(const [id,title,question,ids] of data.criteria){const a=node('article',undefined,'rrow');a.append(node('h3',title),node('p',question),refs(ids));const label=node('label','검토 상태');const select=node('select');select.id=id;label.htmlFor=id;for(const s of ['미검토','근거 확인','자료 부족','해당 없음','추가 검토 필요'])select.append(node('option',s));label.append(select);a.append(label);$('criteria').append(a)}
$('clear').onclick=()=>document.querySelectorAll('#criteria select').forEach(s=>s.selectedIndex=0);
const params=new URLSearchParams(location.search),topic=params.get('topic'),doc=data.resources.find(r=>r.id===params.get('doc'));if(doc)$('rq').value=doc.title;else if(topic)$('rq').value=topic;
renderResources();renderConcepts();
const stat=(k,v)=>{const e=document.querySelector('[data-stat="'+k+'"]');if(e)e.textContent=v};stat('resources',data.resources.length);stat('concepts',data.concepts.length);const catalog=window.BIHO_SOURCE_CATALOG;if(catalog&&catalog.summary)stat('directory',catalog.summary.public+'곳');
})();
