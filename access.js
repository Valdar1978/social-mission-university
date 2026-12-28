'use strict';
(()=>{
 const field=document.querySelector('#password'),toggle=document.querySelector('#toggle');
 const status=document.querySelector('#status'),enter=document.querySelector('#enter');
 toggle.onclick=()=>{
   const show=field.type==='password';
   field.type=show?'text':'password';
   toggle.setAttribute('aria-pressed',String(show));
   toggle.setAttribute('aria-label',show?'Скрыть пароль':'Показать пароль');
 };
 let pending;
 async function load(){
   const response=await fetch('preview.bin');
   if(!response.ok)throw Error('load');
   return new Uint8Array(await response.arrayBuffer());
 }
 async function unlock(password){
   const subtle=crypto.subtle;
   const secret=await subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
   const bytes=await (pending??=load());
   const key=await subtle.deriveKey({name:'PBKDF2',iterations:600000,hash:'SHA-256',salt:bytes.slice(0,16)},secret,{name:'AES-GCM',length:256},false,['decrypt']);
   const content=await subtle.decrypt({name:'AES-GCM',iv:bytes.slice(16,28)},key,bytes.slice(28));
   const stream=new Blob([content]).stream().pipeThrough(new DecompressionStream('gzip'));
   return new Response(stream).json();
 }
 function display(files){
   const urls={};
   const mime={webp:'image/webp',png:'image/png',jpeg:'image/jpeg',svg:'image/svg+xml',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'};
   function url(data,type){return URL.createObjectURL(new Blob([data],{type}))}
   function resolve(text){return text.replace(/assets\/[\w.-]+/g,s=>urls[s]||s)}
   for(const [name,value] of Object.entries(files)){
     const type=mime[name.split('.').pop()];
     if(type)urls[name]=url(Uint8Array.from(atob(value),c=>c.charCodeAt(0)),type);
   }
   for(const name of Object.keys(files)){
     if(name.endsWith('.js'))urls[name]=url(resolve(files[name]),'text/javascript');
   }
   const frame=resolve(files['constructor.html']).replaceAll('&','&amp;').replaceAll('"','&quot;');
   const html=resolve(files['index.html']).replace('src="constructor.html"',()=> 'srcdoc="'+frame+'"');
   document.open();document.write(html);document.close();
 }
 document.querySelector('form').onsubmit=async event=>{
   event.preventDefault();
   if(enter.disabled)return;
   enter.disabled=true;enter.textContent='Открываем сайт…';status.textContent='';
   try{
     const data=await unlock(field.value);
     field.value='';
     display(data);
   }catch(error){
     if(error.name==='OperationError')status.textContent='Неверный пароль. Попробуйте ещё раз.';
     else{pending=null;status.textContent='Не удалось открыть сайт. Проверьте соединение и обновите браузер.'}
     enter.disabled=false;enter.textContent='Войти';field.focus();field.select();
   }
 };
})();
