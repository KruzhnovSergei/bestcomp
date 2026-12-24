/* Bestcomp — заказ в Telegram рядом с WhatsApp.
   Чат магазина открывается с готовым текстом заказа (параметр text в ссылке, core.telegram.org/api/links).
   На всякий случай текст ещё и копируется: если старая версия Telegram его не подставит, клиент вставит сам. */
(function(){
  var TG='https://t.me/+996707198806',PH='996707198806';
  window.BC_TG=TG;
  // на телефоне открываем сразу приложение Telegram (ссылка t.me во встроенном браузере Instagram и иногда в Safari открывает веб-версию со входом)
  var UA=navigator.userAgent||'',AND=/Android/i.test(UA),IOS=/iPhone|iPad|iPod/i.test(UA)||(/Macintosh/.test(UA)&&navigator.maxTouchPoints>1);
  // слишком длинный текст в ссылку не кладём — останется скопированным
  function enc(txt){var e=txt?encodeURIComponent(txt):'';return e.length>6000?'':e}
  function openTg(txt){var q=enc(txt),WEB=TG+(q?'?text='+q:'');
    if(AND){location.href='intent://resolve?phone='+PH+(q?'&text='+q:'')+'#Intent;scheme=tg;S.browser_fallback_url='+encodeURIComponent(WEB)+';end';return}
    if(IOS){var t=setTimeout(function(){if(!document.hidden)location.href=WEB},1600);
      document.addEventListener('visibilitychange',function v(){if(document.hidden){clearTimeout(t);document.removeEventListener('visibilitychange',v)}});
      location.href='tg://resolve?phone='+PH+(q?'&text='+q:'');return}
    window.open(WEB,'_blank','noopener')}
  var ICON='<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style="flex:none"><path d="M21.9 4.3 18.6 20c-.2 1.1-.9 1.4-1.8.9l-5-3.7-2.4 2.3c-.3.3-.5.5-1 .5l.4-5.1 9.2-8.3c.4-.4-.1-.6-.6-.2L6 13.6 1.1 12.1c-1.1-.3-1.1-1.1.2-1.6L20.4 3.1c.9-.3 1.7.2 1.5 1.2z"/></svg>';
  function toast(msg){var t=document.getElementById('tgToast');if(!t){t=document.createElement('div');t.id='tgToast';t.setAttribute('role','status');
      t.style.cssText='position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:10000;max-width:min(92vw,420px);padding:12px 16px;border-radius:12px;background:#1f2937;color:#fff;font:600 15px/1.35 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35);text-align:center';
      document.body.appendChild(t)}t.textContent=msg;t.hidden=false;clearTimeout(t._h);t._h=setTimeout(function(){t.hidden=true},6000)}
  function copy(txt){try{if(navigator.clipboard&&window.isSecureContext)return navigator.clipboard.writeText(txt).then(function(){return true},function(){return fallback(txt)})}catch(e){}return Promise.resolve(fallback(txt))}
  function fallback(txt){try{var a=document.createElement('textarea');a.value=txt;a.setAttribute('readonly','');a.style.cssText='position:fixed;left:-9999px';document.body.appendChild(a);a.select();var ok=document.execCommand('copy');a.remove();return ok}catch(e){return false}}
  function waText(href){try{return new URL(href,location.href).searchParams.get('text')||''}catch(e){return ''}}
  // открыть Telegram с уже скопированным текстом (используется и кнопками, и корзиной)
  window.BC_TG_SEND=function(txt,win){if(txt){copy(txt).then(function(ok){toast(ok?(enc(txt)?'Нажмите «Отправить» в Telegram — текст заказа уже в сообщении. Если поле пустое, вставьте: текст скопирован.':'Состав заказа скопирован — вставьте его в чат Telegram и отправьте.'):'Откроется чат Telegram — напишите нам, что хотите заказать.')})}
    if(win!==false)openTg(txt)};
  document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[data-tg]');if(!a)return;
    var src=a.previousElementSibling&&a.previousElementSibling.matches('a[href*="wa.me/"]')?a.previousElementSibling:null;
    var txt=a.getAttribute('data-tg-text')||(src?waText(src.href):'');if(txt)window.BC_TG_SEND(txt,false);
    if(AND||IOS){e.preventDefault();openTg(txt)}
    else if(enc(txt)){a.href=TG+'?text='+enc(txt);setTimeout(function(){a.href=TG},0)}});
  // кнопка «Telegram» рядом с каждой кнопкой WhatsApp (кроме нижней плашки на телефоне)
  function add(root){(root.querySelectorAll?root:document).querySelectorAll('a.btn[href*="wa.me/996707198806"]').forEach(function(w){
    if(w.closest('.buybar')||w.hasAttribute('data-tgx'))return;w.setAttribute('data-tgx','');
    var t=document.createElement('a');t.href=TG;t.target='_blank';t.rel='noopener';t.setAttribute('data-tg','');
    t.className=w.className.replace(/\bbtn-(accent|a|ok|dark)\b/g,'').trim()+' btn-line btn-tg';
    t.style.cssText='display:inline-flex;align-items:center;justify-content:center;gap:8px'+(w.getAttribute('style')?';'+w.getAttribute('style'):'');
    t.innerHTML=ICON+'<span>Telegram</span>';w.insertAdjacentElement('afterend',t)})}
  function start(){add(document);new MutationObserver(function(m){for(var i=0;i<m.length;i++)for(var j=0;j<m[i].addedNodes.length;j++){var n=m[i].addedNodes[j];if(n.nodeType===1)add(n.parentNode||n)}}).observe(document.body,{childList:true,subtree:true})}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
