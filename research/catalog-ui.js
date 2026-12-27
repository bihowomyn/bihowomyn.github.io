(function(){
'use strict';
const catalog=window.BIHO_SOURCE_CATALOG;
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x};
const norm=s=>String(s??'').normalize('NFKC').toLowerCase().trim();
const hit=(q,row)=>norm(q).split(/\s+/).filter(Boolean).every(w=>norm([row.name,row.application,row.category,row.id,row.url].join(' ')).includes(w));
const limit=12;
let page=0;
const rows=catalog.sources;
const states=['normal','corrected'];
function option(select,value,text){const o=el('option',text);o.value=value;select.append(o)}
for(const g of [...new Map(rows.map(r=>[r.category_number,r.category]))])option($('source-category'),String(g[0]),g[1]);
const s=catalog.summary;
$('catalog-summary').textContent=s.total+'곳 검증표 · 공개 탐색 '+s.public+'곳 (정상 '+s.normal+' · 주소 수정 '+s.corrected+') · 내부 재확인 '+(s.restricted+s.unconfirmed)+'곳 (접근 제한 '+s.restricted+' · 미확인 '+s.unconfirmed+')';
const filters=()=>({query:$('source-q').value,category:$('source-category').value,priority:$('source-priority').value,status:$('source-status').value,core:$('source-core').checked,benchmark:$('source-benchmark').checked});
function card(r){
 const a=el('article',undefined,'rcard');
 const title=el('h3'),link=el('a',r.name);const u=new URL(r.url);if(u.protocol==='https:'&&states.includes(r.status)){link.href=u.href;link.target='_blank';link.rel='noopener noreferrer'}title.append(link);
 a.append(el('p',r.id+' · '+r.category,'rmeta'),title,el('p',r.application),el('p',r.url,'source-url'),el('p',r.status_label+' · '+r.last_checked,'rmeta'));
 a.append(el('span','우선 '+r.priority,'rtag'));if(r.core)a.append(el('span','핵심','rtag'));if(r.benchmark)a.append(el('span','벤치마킹','rtag'));return a;
}
function render(){
 const f=filters();const matched=rows.filter(r=>hit(f.query,r)&&(!f.category||String(r.category_number)===f.category)&&(!f.priority||r.priority===f.priority)&&(!f.status||r.status===f.status)&&(!f.core||r.core)&&(!f.benchmark||r.benchmark)).sort((a,b)=>Number(b.benchmark)-Number(a.benchmark)||Number(b.core)-Number(a.core)||a.priority.localeCompare(b.priority)||a.id.localeCompare(b.id));
 const max=Math.max(1,Math.ceil(matched.length/limit));page=Math.max(0,Math.min(max-1,page));
 $('source-results').replaceChildren(...matched.slice(page*limit,(page+1)*limit).map(card));if(!matched.length)$('source-results').append(el('p','조건에 해당하는 탐색처가 없습니다.'));
 $('source-count').textContent=matched.length+'곳 · '+(page+1)+' / '+max+' 페이지';
 $('source-prev').disabled=page===0;$('source-next').disabled=page+1>=max;
}
for(const id of ['source-q','source-category','source-priority','source-status','source-core','source-benchmark']){const e=$(id);e.addEventListener(id==='source-q'?'input':'change',()=>{page=0;render()})}
$('source-prev').onclick=()=>{page--;render()};$('source-next').onclick=()=>{page++;render()};
$('source-reset').onclick=()=>{for(const id of ['source-q','source-category','source-priority','source-status'])$(id).value='';for(const id of ['source-core','source-benchmark'])$(id).checked=false;page=0;render()};
render();
})();
