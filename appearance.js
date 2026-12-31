(()=>{
 const key='biho-appearance', system=matchMedia('(prefers-color-scheme: dark)');
 let mode='auto';
 try{mode=localStorage.getItem("biho-theme")||localStorage.getItem(key)||mode}catch{}
 function paint(){
 const night=mode==='dark'||(mode==='auto'&&system.matches);
 document.documentElement.toggleAttribute('data-night',night);
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',night?'#191b1e':'#f8f7f4');
 }
 paint();system.addEventListener('change',paint);
 document.addEventListener('DOMContentLoaded',()=>{
 const select=document.querySelector('#appearance');
 select.value=mode;
 select.onchange=()=>{mode=select.value;paint();try{localStorage.setItem(key,mode);localStorage.setItem("biho-theme",mode)}catch{}};
 document.querySelectorAll('.quick button').forEach(b=>b.onclick=()=>{
 const id=b.dataset.go;
 if(id!=="notice" && document.querySelector("#panel-cases").hidden)document.querySelector('#tab-cases').click();
 const target=document.getElementById(id);
 if(target.tagName==='DETAILS')target.open=true;
 if(id==='summary-strip')document.querySelector('#metric-details').open=true;
 target.scrollIntoView({block:'start'});
 if(id==='search-input')target.focus({preventScroll:true});
 });
 document.querySelectorAll('a[href="#notice"]').forEach(a=>a.addEventListener('click',()=>document.querySelector('#notice').open=true));
 });
})();
