/* Call with public tags only; no conclusions about individual cases. */
(function(root){
'use strict';
const map=[
[/여성살해|페미사이드|살인|살해/,'여성살해'],
[/성폭력|강간|추행|디지털/,'성폭력'],
[/교제|연인|데이트/,'교제폭력'],
[/가정|배우자|가족/,'가정폭력'],
[/스토킹|접근금지/,'보호'],
[/민사|국가|기관/,'제도적 실패'],
[/생존자|방어/,'사법 접근권']
];
function topics(tags){const text=Array.isArray(tags)?tags.filter(t=>typeof t==='string').join(' '):'';return [...new Set(map.filter(([re])=>re.test(text)).map(x=>x[1]))]}
function mount(container,tags,base='research/',archiveId=null){
 if(!container||container.querySelector('.related-research'))return;
 const found=topics(tags);const ids=archiveId===null?[]:(root.BIHO_APPROVED_RESEARCH_LINKS?.[String(archiveId)]||[]);const approved=Array.isArray(ids)?ids.filter(id=>/^D[0-9]+$/.test(id)&&root.BIHO_RESEARCH?.resources.some(r=>r.id===id)):[];if(!found.length&&!approved.length)return;
 const d=document.createElement('details');d.className='related-research';const s=document.createElement('summary');s.textContent='관련 연구 주제';d.append(s);
 const p=document.createElement('p');p.textContent='분류에 따른 자동 추천이며, 이 사건의 사실이나 젠더적 동기를 증명하지 않습니다.';d.append(p);
 const ul=document.createElement('ul');
 for(const topic of found){const li=document.createElement('li'),a=document.createElement('a');a.href=base+'?topic='+encodeURIComponent(topic)+'#resources';a.textContent=topic+' 자료';li.append(a);ul.append(li)}
 d.append(ul);if(approved.length){d.append(Object.assign(document.createElement('p'),{textContent:'검토된 관련 참고자료 (사건 사실의 증거 아님)'}));const list=document.createElement('ul');for(const id of [...new Set(approved)]){const r=root.BIHO_RESEARCH.resources.find(x=>x.id===id),li=document.createElement('li'),a=document.createElement('a');a.href=base+'?doc='+encodeURIComponent(id)+'#resources';a.textContent=r.title;li.append(a);list.append(li)}d.append(list)}container.append(d);
}
root.BIHO_RELATED={topics,mount};
})(typeof window!=='undefined'?window:globalThis);
