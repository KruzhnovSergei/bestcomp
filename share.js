/* Bestcomp — «Поделиться»: товар, готовый ПК, список из корзины, сборка.
   Кнопка: <button data-share="/p/….html" data-share-t="Название — цена">, из кода: BC_SHARE({url, text}).
   На телефоне открывается системное меню. Во встроенном браузере Instagram его нет — там своё окошко. */
(function(){
  var UA=navigator.userAgent||'',AND=/Android/i.test(UA),touch=matchMedia('(pointer:coarse)').matches,box=null,back=null;
  var css='.bc-sh{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-width:44px;min-height:44px;padding:0 12px;border:0;border-radius:var(--r,10px);background:none;color:inherit;font:600 15px var(--f-body,inherit);cursor:pointer;white-space:nowrap}.bc-sh:not([aria-label]){padding:0;font-size:14.5px}.bc-sh:hover{text-decoration:underline}.bc-sh svg{flex:none}'
    +'.sh-ov{position:fixed;inset:0;z-index:9000;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.6);padding:16px;box-sizing:border-box}.sh-ov[hidden]{display:none}@media(min-width:640px){.sh-ov{align-items:center}}'
    +'.sh-b{width:100%;max-width:420px;box-sizing:border-box;display:grid;gap:10px;padding:20px;border-radius:18px;background:#1d2027;color:#f4f2ec;font:400 16px/1.4 var(--f-body,system-ui,sans-serif)}.sh-b h2{margin:0;font:700 20px/1.25 var(--f-body,system-ui,sans-serif);color:inherit;text-transform:none}.sh-b p{margin:0 0 4px;color:#c3c7cf;font-size:15px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}'
    +'.sh-b a,.sh-b button{display:flex;align-items:center;justify-content:center;min-height:50px;padding:0 16px;box-sizing:border-box;border-radius:12px;border:1.5px solid #59606d;background:none;color:#f4f2ec;font:700 16px var(--f-body,system-ui,sans-serif);text-decoration:none;cursor:pointer}.sh-b .m{background:#ffc400;border-color:#ffc400;color:#14161a}.sh-b .cl{border-color:transparent;min-height:44px;font-weight:600;color:#c3c7cf}.sh-b :focus-visible{outline:3px solid #fff;outline-offset:2px}';
  var st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
  function copy(t){function old(){try{var a=document.createElement('textarea');a.value=t;a.setAttribute('readonly','');a.style.cssText='position:fixed;left:-9999px';document.body.appendChild(a);a.select();a.setSelectionRange(0,t.length);var ok=document.execCommand('copy');a.remove();return ok}catch(e){return false}}
    try{if(navigator.clipboard&&window.isSecureContext)return navigator.clipboard.writeText(t).then(function(){return true},old)}catch(e){}return Promise.resolve(old())}
  function close(){if(!box||box.hidden)return;box.hidden=true;if(back)try{back.focus()}catch(e){}}
  function sheet(o){
    if(!box){box=document.createElement('div');box.className='sh-ov';box.hidden=true;box.innerHTML='<div class="sh-b" role="dialog" aria-modal="true" aria-labelledby="shT"><h2 id="shT">Отправить другу</h2><p></p><a class="m" target="_blank" rel="noopener">WhatsApp</a><a target="_blank" rel="noopener">Telegram</a><button type="button">Скопировать ссылку</button><button type="button" class="cl">Закрыть</button></div>';
      document.body.appendChild(box);box.addEventListener('click',function(e){if(e.target===box||e.target.classList.contains('cl'))close()});document.addEventListener('keydown',function(e){if(e.key==='Escape')close()})}
    var a=box.querySelectorAll('a'),b=box.querySelector('button'),t=encodeURIComponent(o.text||''),u=encodeURIComponent(o.url),web='https://t.me/share/url?url='+u+'&text='+t;
    box.querySelector('p').textContent=o.text||'';
    a[0].href='https://wa.me/?text='+encodeURIComponent((o.text?o.text+'\n':'')+o.url);
    a[1].href=AND?'intent://msg_url?url='+u+'&text='+t+'#Intent;scheme=tg;S.browser_fallback_url='+encodeURIComponent(web)+';end':web;if(AND)a[1].removeAttribute('target');
    b.textContent='Скопировать ссылку';b.onclick=function(){copy(o.url).then(function(ok){if(ok)b.textContent='Ссылка скопирована';else prompt('Скопируйте ссылку:',o.url)})};
    back=document.activeElement;box.hidden=false;a[0].focus({preventScroll:true})}
  window.BC_SHARE=function(o){
    if(touch&&navigator.share){try{navigator.share({title:'Bestcomp',text:o.text||'',url:o.url}).catch(function(e){if(!e||e.name!=='AbortError')sheet(o)});return}catch(e){}}
    sheet(o)};
  document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-share]');if(!b)return;e.preventDefault();
    BC_SHARE({url:new URL(b.getAttribute('data-share')||location.pathname+location.search,'https://bestcomp.kg/').href,text:b.getAttribute('data-share-t')||document.title})});
})();
