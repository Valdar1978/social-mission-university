'use strict';
(()=>{
 const field=document.querySelector('#password'),toggle=document.querySelector('#toggle');
 const status=document.querySelector('#status'),enter=document.querySelector('#enter');
 const build=document.querySelector('#build');
 if(!build){
   const next=new URL(location.href);
   if(!next.searchParams.has('refresh')){next.searchParams.set('refresh','1');location.replace(next)}
   else status.textContent='Обновите страницу для входа в новую версию сайта.';
   return;
 }
 const meta=JSON.parse(build.textContent);
 const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 const wrapped=bytes(meta.wrapped);
 toggle.onclick=()=>{
   const show=field.type==='password';
   field.type=show?'text':'password';
   toggle.setAttribute('aria-pressed',String(show));
   toggle.setAttribute('aria-label',show?'Скрыть пароль':'Показать пароль');
 };
 const decrypt=(key,data)=>crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(0,12)},key,data.slice(12));
 async function unlock(password){
   const subtle=crypto.subtle;
   const secret=await subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
   const key=await subtle.deriveKey({name:'PBKDF2',iterations:600000,hash:'SHA-256',salt:wrapped.slice(0,16)},secret,{name:'AES-GCM',length:256},false,['decrypt']);
   const raw=await decrypt(key,wrapped.slice(16));
   return subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
 }
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 async function fetchPart(name){
   for(let round=0;round<2;round++){
     const controller=new AbortController();
     const timer=setTimeout(()=>controller.abort(),name==='page-0'?105000:round?60000:35000);
     try{
       const r=await fetch('content/'+name+'.bin?v='+(name==='page-0'?meta.rev:meta.media||meta.rev),{signal:controller.signal});
       if(!r.ok)throw Error('load');
       if(name!=='page-0'||!r.body)return new Uint8Array(await r.arrayBuffer());
       const reader=r.body.getReader(),blocks=[];
       let received=0;
       for(;;){
         const {done,value}=await reader.read();
         if(done)break;
         blocks.push(value);received+=value.length;
         if(opening)enter.textContent='Загружаем сайт · '+Math.min(99,Math.round(100*received/meta.size))+'%';
       }
       return new Uint8Array(await new Blob(blocks).arrayBuffer());
     }catch(e){if(round)throw e;await wait(300)}
     finally{clearTimeout(timer)}
   }
 }
 const parts=new Map();
 let completed=0,opening=false;
 function progress(){
   if(opening)enter.textContent=completed<meta.count?'Загружаем сайт · '+Math.round(100*completed/meta.count)+'%':'Готовим страницу…';
 }
 function preload(i){
   if(!parts.has(i)){
     const task=fetchPart('page-'+i).then(data=>{completed++;progress();return data},()=>{parts.delete(i);return null});
     parts.set(i,task);
   }
   return parts.get(i);
 }
 const indices=Array.from({length:meta.count},(_,i)=>i);
 indices.forEach(preload);
 async function unpack(key){
   const chunks=await Promise.all(indices.map(async i=>{
     const block=await preload(i);
     if(!block)throw Error('load');
     try{return await decrypt(key,block)}catch(e){parts.delete(i);completed--;throw e}
   }));
   const stream=new Blob(chunks).stream().pipeThrough(new DecompressionStream('gzip'));
   return new Response(stream).json();
 }
 function display(files,key){
   const urls={};
   function url(data,type){return URL.createObjectURL(new Blob([data],{type}))}
   function resolve(text){return text.replace(/assets\/[\w.-]+/g,s=>urls[s]||s)}
   for(const [name,value] of Object.entries(files)){
     if(name.endsWith('.png'))urls[name]=url(bytes(value),'image/png');
   }
   for(const name of Object.keys(files)){
     if(name.endsWith('.js'))urls[name]=url(resolve(files[name]),'text/javascript');
   }
   function prepare(text){
     return resolve(text).replace(/<link rel="stylesheet" href="(assets\/[\w.-]+\.css)">/g,(_,name)=>'<style>'+files[name].replaceAll('url(./','url(assets/')+'</style>');
   }
   const frame=prepare(files['constructor.html']).replaceAll('&','&amp;').replaceAll('"','&quot;');
   const cover='<style id="preparing">html{background:#f4eef8}html body{visibility:hidden!important}html:after{content:"Открываем сайт…";position:fixed;inset:0;display:grid;place-items:center;background:#f4eef8;color:#550577;font:700 19px Fact,Arial;z-index:2147483647}</style>';
   const html=prepare(files['index.html']).replace('src="constructor.html"',()=> 'srcdoc="'+frame+'"')
     .replace(/<img\b([^>]*?)src="assets\/([\w.-]+\.(?:webp|jpeg|png))"/g,(match,attrs,name)=>name==='d98d6f280a76c284.png'?match:'<img'+attrs+'data-secure="'+name+'"')
     .replace('</head>',()=>cover+'</head>');
   document.open();
   document.addEventListener('DOMContentLoaded',()=>{
     // Documents are fetched only on demand. Keep a working native download link after decryption.
     document.querySelectorAll('a[download][href$=".docx"]').forEach(link=>{
       const name=link.getAttribute('href').split('/').pop();
       link.addEventListener('click',async event=>{
         if(link.href.startsWith('blob:'))return;
         event.preventDefault();
         if(link.hasAttribute('aria-busy'))return;
         const original=link.dataset.normalLabel??=link.innerHTML;
         link.setAttribute('aria-busy','true');
         link.textContent='Готовим документ…';
         try{
           const file=await decrypt(key,await fetchPart(name));
           link.href=url(file,'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
           link.innerHTML=original;
           link.click();
         }catch{
           link.textContent='Не удалось скачать. Повторить';
         }finally{link.removeAttribute('aria-busy')}
       });
     });
     const cache=new Map();
     function picture(name){
       if(!cache.has(name))cache.set(name,fetchPart(name).then(b=>decrypt(key,b)).then(b=>url(b,'image/'+name.split('.').pop())));
       return cache.get(name);
     }
     const observer=new IntersectionObserver(entries=>{
       for(const entry of entries){
         if(!entry.isIntersecting)continue;
         const img=entry.target,name=img.dataset.secure;
         observer.unobserve(img);
         picture(name).then(src=>{delete img.dataset.preview;img.src=src}).catch(()=>{
           cache.delete(name);
           if(!img.dataset.retried){img.dataset.retried='1';setTimeout(()=>observer.observe(img),3000)}
         });
       }
     },{rootMargin:'500px'});
     const previews=new Map();
     document.querySelectorAll('img[data-secure]').forEach(img=>{
       const name=img.dataset.secure;
       img.addEventListener('load',()=>{
         if(img.naturalWidth)img.classList.add('photo-loaded');
       });
       img.addEventListener('error',()=>img.classList.remove('photo-loaded'));
       if(files.portraits?.[name]){
         if(!previews.has(name))previews.set(name,url(bytes(files.portraits[name]),'image/webp'));
         img.loading='eager';
         img.dataset.preview='true';img.src=previews.get(name);
       }
       observer.observe(img);
     });
     document.addEventListener('prepare-story',e=>{
       const img=e.target,name=img.dataset.secure;
       if(!name||!img.closest('.story')||(!img.dataset.preview&&img.hasAttribute('src')))return;
       picture(name).then(src=>{delete img.dataset.preview;img.src=src}).catch(()=>cache.delete(name));
     });
     const done=()=>document.getElementById('preparing')?.remove();
     void document.body.offsetHeight;
     Promise.race([document.fonts.ready,wait(2200)]).then(()=>requestAnimationFrame(()=>requestAnimationFrame(done)));
     setTimeout(done,2800);
   },{once:true});
   document.write(html);document.close();
 }
 document.querySelector('form').onsubmit=async event=>{
   event.preventDefault();
   if(enter.disabled)return;
   enter.disabled=true;enter.textContent='Проверяем пароль…';status.textContent='';
   try{
     const key=await unlock(field.value);
     opening=true;progress();
     const data=await unpack(key);
     field.value='';
     display(data,key);
   }catch(error){
     if(!opening&&error.name==='OperationError')status.textContent='Неверный пароль. Попробуйте ещё раз.';
     else status.textContent='Не удалось загрузить сайт. Проверьте соединение и повторите вход.';
     opening=false;enter.disabled=false;enter.textContent='Войти';field.focus();field.select();
   }
 };
})();