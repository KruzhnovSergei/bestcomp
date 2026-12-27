/* Bestcomp — «Заказать онлайн»: заявка без мессенджера. Покупатель оставляет телефон, заявка попадает
   в программу магазина («Заказы с сайта», коллекция siteorders), продавец перезванивает.
   Кнопка добавляется рядом с каждой кнопкой WhatsApp; состав берётся из data-order у ссылки WhatsApp
   ({items:[{n,p,q}], total}) или из её текста. */
(function(){
  var NF=new Intl.NumberFormat('ru-RU');var money=function(v){return NF.format(Math.round(v||0))+' сом'};
  var esc=function(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})};
  var ICON='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></svg>';
  var css='#bcOrd{position:fixed;inset:0;z-index:10001;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px}'+
    '#bcOrd[hidden]{display:none}#bcOrd .box{width:min(100%,460px);max-height:calc(100vh - 32px);overflow:auto;background:var(--panel,var(--paper,#fff));color:var(--text,var(--ink,#111));border:1.5px solid var(--line,#ddd);border-radius:var(--rb,16px);padding:20px;display:flex;flex-direction:column;gap:12px;font-family:var(--body,var(--f-body,system-ui,sans-serif))}'+
    '#bcOrd h2{margin:0;font:400 22px/1.2 var(--display,var(--f-display,sans-serif));text-transform:uppercase}#bcOrd p{margin:0;color:var(--muted,#666);font-size:15px;line-height:1.4}'+
    '#bcOrd .sum{border:1px dashed var(--line,#ccc);border-radius:var(--r,10px);padding:10px 12px;font-size:14px;max-height:180px;overflow:auto}#bcOrd .sum li{display:flex;justify-content:space-between;gap:10px;padding:2px 0}#bcOrd .sum ul{margin:0;padding:0;list-style:none}#bcOrd .sum b{display:flex;justify-content:space-between;margin-top:6px}'+
    '#bcOrd label{display:flex;flex-direction:column;gap:5px;font-size:14px;font-weight:600}#bcOrd input,#bcOrd textarea{font:500 16px var(--body,system-ui);padding:12px;border-radius:var(--r,10px);border:1.5px solid var(--line,#ccc);background:var(--bg,#fff);color:inherit;min-height:48px;box-sizing:border-box;width:100%}'+
    '#bcOrd .err{color:#E5484D;font-size:14px;min-height:0;margin:0}#bcOrd .row2{display:flex;gap:10px;flex-wrap:wrap}#bcOrd .row2 .btn{flex:1 1 140px}#bcOrd .x{position:absolute;right:10px;top:8px;border:0;background:none;color:inherit;font-size:28px;cursor:pointer;line-height:1}'+
    '#bcOrd .ok[hidden]{display:none}#bcOrd .ok{font-size:16px;color:var(--text,#111);line-height:1.45}';
  var root=null,cur=null;
  function el(){if(root)return root;var st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
    root=document.createElement('div');root.id='bcOrd';root.hidden=true;root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-labelledby','bcOrdH');
    root.innerHTML='<div class="box" style="position:relative"><button type="button" class="x" aria-label="Закрыть">×</button><h2 id="bcOrdH">Заказать онлайн</h2>'+
      '<div class="stage" style="display:flex;flex-direction:column;gap:12px"><p>Оставьте телефон — мы перезвоним, подтвердим наличие и цену. Рабочее время: Пн–Сб 8:00–18:00.</p><div class="sum" id="bcOrdSum"></div><form novalidate style="display:flex;flex-direction:column;gap:12px;margin:0">'+
      '<label>Телефон *<input id="bcOrdPh" type="tel" inputmode="tel" autocomplete="tel" placeholder="+996 ___ ___ ___" maxlength="30" required></label>'+
      '<label>Имя<input id="bcOrdNm" autocomplete="name" maxlength="80" placeholder="Как к вам обращаться"></label>'+
      '<label>Комментарий<input id="bcOrdCm" maxlength="250" placeholder="Например: удобно звонить после 14:00"></label>'+
      '<p class="err" id="bcOrdErr" role="alert"></p><div class="row2"><button class="btn btn-accent btn-a btn-lg" type="submit" id="bcOrdGo">Отправить заявку</button><button class="btn btn-line btn-lg" type="button" data-close>Отмена</button></div></form></div><div class="ok" hidden></div></div>';
    document.body.appendChild(root);
    root.addEventListener('click',function(e){if(e.target===root||e.target.closest('.x,[data-close]'))close()});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!root.hidden)close()});
    root.querySelector('form').addEventListener('submit',function(e){e.preventDefault();send()});
    try{var w=JSON.parse(localStorage.getItem('bc_who')||'{}');if(w.n)root.querySelector('#bcOrdNm').value=w.n;if(w.p)root.querySelector('#bcOrdPh').value=w.p}catch(e){}
    return root}
  function close(){if(root){root.hidden=true;document.body.style.overflow=''}}
  function open(o){el();cur=o||{};var items=(cur.items||[]).filter(function(x){return x&&x.n});var s=root.querySelector('#bcOrdSum');
    s.innerHTML=items.length?'<ul>'+items.map(function(x){return '<li><span>'+esc(String(x.n).slice(0,90))+(x.q>1?' ×'+x.q:'')+'</span><span style="white-space:nowrap">'+(x.p?money(x.p*(x.q||1)):'')+'</span></li>'}).join('')+'</ul>'+(cur.total?'<b><span>Итого</span><span>'+money(cur.total)+'</span></b>':''):esc(cur.text||'Обратный звонок: подскажем, подберём, ответим на вопросы.');
    var H=root.querySelector('#bcOrdH');H.hidden=false;H.textContent=cur.title||'Заказать онлайн';
    root.querySelector('#bcOrdErr').textContent='';root.querySelector('.stage').style.display='flex';root.querySelector('.ok').hidden=true;
    root.querySelector('#bcOrdGo').disabled=false;root.hidden=false;document.body.style.overflow='hidden';setTimeout(function(){root.querySelector('#bcOrdPh').focus()},50)}
  function send(){var ph=root.querySelector('#bcOrdPh').value.trim(),nm=root.querySelector('#bcOrdNm').value.trim(),cm=root.querySelector('#bcOrdCm').value.trim(),er=root.querySelector('#bcOrdErr');
    if(ph.replace(/\D/g,'').length<9){er.textContent='Укажите телефон — по нему мы вам перезвоним';root.querySelector('#bcOrdPh').focus();return}
    er.textContent='';try{localStorage.setItem('bc_who',JSON.stringify({n:nm,p:ph}))}catch(e){}
    var items=(cur.items||[]).filter(function(x){return x&&x.n}).slice(0,100).map(function(x){return{n:String(x.n).slice(0,300),p:+x.p||0,q:Math.max(1,+x.q||1),st:x.st?1:0}});
    if(!items.length)items=[{n:String(cur.text||'Обратный звонок').slice(0,300),p:+cur.total||0,q:1,st:0}];
    var total=+cur.total||items.reduce(function(a,x){return a+x.p*x.q},0);
    var comment=('Заявка «Заказать онлайн» — перезвонить. '+(cur.note?cur.note+' ':'')+(cm?'Комментарий: '+cm+' ':'')+'Страница: '+location.pathname).slice(0,500);
    var go=root.querySelector('#bcOrdGo');go.disabled=true;go.textContent='Отправляем…';
    var done=function(no){go.textContent='Отправить заявку';var d=root.querySelector('.ok');
      var html=no?'<h2 style="margin:0 0 8px">Заявка '+esc(no)+' принята</h2>Мы перезвоним на '+esc(ph)+' в рабочее время (Пн–Сб 8:00–18:00) и подтвердим наличие и цену.<div class="row2" style="margin-top:14px"><button class="btn btn-line btn-lg" type="button" data-close>Готово</button></div>'
        :'<h2 style="margin:0 0 8px">Не удалось отправить</h2>Проверьте интернет и попробуйте ещё раз — или позвоните нам: <a href="tel:+996707198806">+996 707 198 806</a>.<div class="row2" style="margin-top:14px"><button class="btn btn-line btn-lg" type="button" data-close>Закрыть</button></div>';
      if(no){d.innerHTML=html;d.hidden=false;root.querySelector('.stage').style.display='none';root.querySelector('#bcOrdH').hidden=true}else{go.disabled=false;er.innerHTML=html.replace(/<h2[^>]*>.*?<\/h2>/,'').replace(/<div class="row2".*$/,'')}};
    try{if(!window.firebase)throw 0;if(!firebase.apps.length)firebase.initializeApp(window.SK_CONFIG.firebase);var ref=firebase.firestore().collection('siteorders').doc();var no='С-'+ref.id.slice(-5).toUpperCase();
      ref.set({at:firebase.firestore.FieldValue.serverTimestamp(),name:nm.slice(0,80),phone:ph.slice(0,30),comment:comment,items:items,total:Math.round(total)||0,st:'new'}).then(function(){track('order');notify({no:no,name:nm.slice(0,80),phone:ph.slice(0,30),comment:((cur.note?cur.note+' ':'')+cm).trim(),items:items,total:Math.round(total)||0,page:location.pathname});done(no)},function(e){console.warn('order',e);done('')})}catch(e){done('')}}
  // отметка для журнала консультанта: клиент, который общался с консультантом, нажал кнопку заказа
  var sent={};function track(what){try{var cid=localStorage.getItem('bc_cid'),ai=window.SK_CONFIG&&SK_CONFIG.ai;if(!cid||!ai||sent[what])return;sent[what]=1;
    var body=JSON.stringify({cid:cid,what:what,page:location.pathname});if(navigator.sendBeacon&&navigator.sendBeacon(ai+'/click',body))return;fetch(ai+'/click',{method:'POST',body:body,keepalive:true}).catch(function(){})}catch(e){}}
  window.BC_TRACK=track;
  // сразу сообщить менеджеру в Telegram (через бота на сервере консультанта)
  function notify(o){try{var ai=window.SK_CONFIG&&SK_CONFIG.ai;if(!ai)return;var body=JSON.stringify(o);if(navigator.sendBeacon&&navigator.sendBeacon(ai+'/notify',body))return;fetch(ai+'/notify',{method:'POST',body:body,keepalive:true}).catch(function(){})}catch(e){}}
  document.addEventListener('click',function(e){var t=e.target.closest&&e.target.closest('a,button');if(!t)return;
    if(t.matches('[data-tg]'))track('tg');else if(t.matches('a[href*="wa.me/996"]'))track('wa');else if(t.matches('[data-order-btn]'))track('form');
    else if(t.matches('a[href*="configurator.html"]')&&t.closest('#ai'))track('cfg')},true);
  // кнопка отзыва: предупредить в Telegram, чтобы быстрее ответить (с одного браузера — раз в 12 часов на каждую площадку)
  document.addEventListener('click',function(e){if(!e.isTrusted||navigator.webdriver||!/(^|\.)bestcomp\.kg$/.test(location.hostname))return;var a=e.target.closest&&e.target.closest('a');if(!a)return;
    var h=a.getAttribute('href')||'',w=/g\.page\/r\/[^/]+\/review/.test(h)?'google':/2gis\.kg\/.*\/tab\/reviews/.test(h)?'gis':'';if(!w)return;
    try{var ai=window.SK_CONFIG&&SK_CONFIG.ai,k='bc_rev_'+w,t=+localStorage.getItem(k)||0;if(!ai||Date.now()-t<432e5)return;localStorage.setItem(k,Date.now());
      fetch(ai+'/review',{method:'POST',body:JSON.stringify({w:w}),keepalive:true}).then(function(r){if(!r.ok)localStorage.removeItem(k)}).catch(function(){localStorage.removeItem(k)})}catch(x){}},true);
  window.BC_ORDER={open:open,notify:notify};
  function fromWa(w){var d=w.getAttribute('data-order');if(d){try{return JSON.parse(d)}catch(e){}}
    var t='';try{t=new URL(w.href,location.href).searchParams.get('text')||''}catch(e){}
    if(!t)return{title:'Перезвоните мне',text:'Обратный звонок: подскажем, подберём, ответим на вопросы.'};
    if(!/\d\s*сом/.test(t)){var q=t.replace(/^Здравствуйте!\s*/,'');return{title:'Перезвоните мне',text:q,items:[{n:q.slice(0,300),p:0,q:1}],total:0}}
    var m=t.match(/(\d[\d\s ]{2,})\s*сом(?![\s\S]*\d[\d\s ]{2,}\s*сом)/);var tot=m?+m[1].replace(/\D/g,''):0;
    return{text:t.replace(/^Здравствуйте!\s*/,''),items:[{n:t.replace(/^Здравствуйте!\s*/,'').slice(0,300),p:tot,q:1}],total:tot}}
  document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-order-btn]');if(!b)return;e.preventDefault();var w=b.previousElementSibling;while(w&&!(w.matches&&w.matches('a[href*="wa.me/996707198806"]')))w=w.previousElementSibling;open(w?fromWa(w):{title:'Перезвоните мне'})});
  // «Заказать в WhatsApp» / «Telegram»: заказ сразу записывается в «Заказы с сайта», его номер попадает в сообщение клиента.
  // Телефона сайт ещё не знает (если клиент не вводил его раньше) — продавец увидит его в переписке. Повторное нажатие за сутки — тот же номер.
  function waItems(w){var bar=w.closest('.buybar'),m=bar&&document.querySelector('#buyRow a[data-order]');if(m)w=m;var o=null,d=w.getAttribute('data-order');
    if(d)try{o=JSON.parse(d)}catch(e){}
    if(!o){var t='';try{t=new URL(w.href,location.href).searchParams.get('text')||''}catch(e){}if(!/\d\s*сом/.test(t)||/продать|Какие условия\?/.test(t))return null;o=fromWa(w)}
    var L=(o.items||[]).filter(function(x){return x&&x.n}).slice(0,100).map(function(x){return{n:String(x.n).slice(0,300),p:Math.round(+x.p||0),q:Math.max(1,Math.round(+x.q||1)),st:x.st?1:0}});
    return L.length?{items:L,total:Math.round(+o.total||L.reduce(function(a,x){return a+x.p*x.q},0)),note:o.note||''}:null}
  function say(t){var d=document.getElementById('bcOrdMsg');if(!d){d=document.createElement('div');d.id='bcOrdMsg';d.setAttribute('role','status');
      d.style.cssText='position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:10000;width:max-content;max-width:min(92vw,440px);box-sizing:border-box;padding:12px 16px;border-radius:12px;background:#1f2937;color:#fff;font:600 15px/1.35 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35);text-align:center';document.body.appendChild(d)}
    d.textContent=t;d.hidden=false;clearTimeout(d._h);d._h=setTimeout(function(){d.hidden=true},12000)}
  function waOrder(w,ch){
    var C=window.SK_CONFIG&&SK_CONFIG.firebase;if(!C||navigator.webdriver||!/(^|\.)bestcomp\.kg$/.test(location.hostname)||/bot|crawl|spider|headless|lighthouse/i.test(navigator.userAgent||''))return '';
    var o=waItems(w);if(!o)return '';
    var key=o.items.map(function(x){return x.n+'|'+x.p+'|'+x.q}).join(';'),h=0;for(var i=0;i<key.length;i++)h=(h*31+key.charCodeAt(i))|0;key='k'+h;
    var M={};try{M=JSON.parse(localStorage.getItem('bc_waord')||'{}')||{}}catch(e){}
    var T=Date.now();for(var k in M)if(!M[k]||T-M[k].t>864e5)delete M[k];
    var num=function(id){return 'С-'+id.slice(-5).toUpperCase()};if(M[key]&&M[key].ok)return num(M[key].id);
    // номер уже показан, но база запись не подтвердила — отправляем ещё раз с тем же номером
    var old=M[key];
    var AB='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',id='',R=new Uint8Array(20);crypto.getRandomValues(R);for(i=0;i<20;i++)id+=AB[R[i]%62];if(old)id=old.id;
    var save=function(){try{localStorage.setItem('bc_waord',JSON.stringify(M))}catch(e){}};M[key]={id:id,t:T};save();
    var who={};try{who=JSON.parse(localStorage.getItem('bc_who')||'{}')||{}}catch(e){}
    var S=function(v){return{stringValue:String(v)}},I=function(v){return{integerValue:String(v)}};
    var c='Нажал «'+(ch==='tg'?'Telegram':'Заказать в WhatsApp')+'» на сайте. '+(o.note?o.note+' ':'')+'Страница: '+location.pathname;
    var f={name:S(String(who.n||'').slice(0,80)),phone:S(String(who.p||'').replace(/\D/g,'').length>=9?String(who.p).slice(0,30):(ch==='tg'?'в Telegram':'в WhatsApp')),comment:S(c.slice(0,500)),total:I(o.total),st:S('new'),
      items:{arrayValue:{values:o.items.map(function(x){return{mapValue:{fields:{n:S(x.n),p:I(x.p),q:I(x.q),st:I(x.st)}}}})}}};
    var no=num(id),mark=function(){try{M=JSON.parse(localStorage.getItem('bc_waord')||'{}')||{}}catch(e){}M[key]={id:id,t:T,ok:1};save();if(ch!=='tg')say('Заказ '+no+' записан. Отправьте сообщение в WhatsApp, и мы ответим.')};
    // три пути по очереди: прямо в базу, через сервер консультанта, через библиотеку Firebase (что-то из этого может блокировать браузер клиента)
    // keepalive: запись уходит, даже если телефон сразу переключился в WhatsApp
    var why=[],go=function(u,b){var a=window.AbortController?new AbortController():null,tm=a&&setTimeout(function(){a.abort()},9000);
      return fetch(u,{method:'POST',keepalive:true,headers:{'Content-Type':'text/plain'},body:JSON.stringify(b),signal:a?a.signal:undefined}).then(function(r){clearTimeout(tm);if(!r.ok&&r.status!==409)throw r.status},function(e){clearTimeout(tm);throw 'сеть'})};
    go('https://firestore.googleapis.com/v1/projects/'+C.projectId+'/databases/(default)/documents:commit?key='+C.apiKey,
      {writes:[{update:{name:'projects/'+C.projectId+'/databases/(default)/documents/siteorders/'+id,fields:f},updateTransforms:[{fieldPath:'at',setToServerValue:'REQUEST_TIME'}],currentDocument:{exists:false}}]})
      .catch(function(e){why.push(e);if(!SK_CONFIG.ai)throw e;return go(SK_CONFIG.ai+'/order',{id:id,name:f.name.stringValue,phone:f.phone.stringValue,comment:f.comment.stringValue,items:o.items,total:o.total,why:String(e)})})
      .catch(function(e){why.push(e);if(!window.firebase)throw 'нет';if(!firebase.apps.length)firebase.initializeApp(C);
        return firebase.firestore().collection('siteorders').doc(id).set({at:firebase.firestore.FieldValue.serverTimestamp(),name:f.name.stringValue,phone:f.phone.stringValue,comment:f.comment.stringValue,items:o.items,total:o.total,st:'new'}).catch(function(x){throw x&&x.code||'ошибка'})})
      .then(mark,function(e){why.push(e);console.warn('waorder',why);if(!old)say('Заказ '+no+' не записался на сайте (код: '+why.join(', ')+'). Отправьте сообщение, менеджер примет заказ.')});
    return no}
  document.addEventListener('click',function(e){if(!e.isTrusted)return;var a=e.target.closest&&e.target.closest('a');if(!a)return;var tg=a.matches('[data-tg]'),w=tg?a.previousElementSibling:a;
    if(!w||!w.matches||!w.matches('a[href*="wa.me/996707198806"]'))return;
    try{var no=waOrder(w,tg?'tg':'wa');if(!no)return;var was=w.getAttribute('href'),u=new URL(was,location.href),t=u.searchParams.get('text')||'';
      t=/^Здравствуйте!\s*/.test(t)?t.replace(/^Здравствуйте!\s*/,'Здравствуйте! Заказ '+no+'. '):'Заказ '+no+'. '+t;
      w.setAttribute('href',u.origin+u.pathname+'?text='+encodeURIComponent(t));setTimeout(function(){w.setAttribute('href',was)},0)}catch(x){console.warn('waorder',x)}},true);
  function add(root){(root.querySelectorAll?root:document).querySelectorAll('a.btn[href*="wa.me/996707198806"]').forEach(function(w){
    if(w.closest('.buybar')||w.hasAttribute('data-ordx'))return;w.setAttribute('data-ordx','');var t=w.getAttribute('href')||'';var tx='';try{tx=new URL(t,location.href).searchParams.get('text')||''}catch(e){}var hasText=w.hasAttribute('data-order')||/\d\s*сом/.test(tx);
    var b=document.createElement('button');b.type='button';b.setAttribute('data-order-btn','');
    b.className=w.className.replace(/\bbtn-(accent|a|ok|dark)\b/g,'').trim()+' btn-line';b.style.cssText='display:inline-flex;align-items:center;justify-content:center;gap:8px;cursor:pointer';
    b.innerHTML=ICON+'<span>'+(hasText?'Заказать онлайн':'Перезвоните мне')+'</span>';
    var after=w.nextElementSibling&&w.nextElementSibling.hasAttribute('data-tg')?w.nextElementSibling:w;after.insertAdjacentElement('afterend',b)})}
  function start(){add(document);new MutationObserver(function(m){for(var i=0;i<m.length;i++)for(var j=0;j<m[i].addedNodes.length;j++){var n=m[i].addedNodes[j];if(n.nodeType===1&&n.id!=='bcOrd')add(n.parentNode||n)}}).observe(document.body,{childList:true,subtree:true})}
  // страница товара: выбор количества. Меняет заявку, текст WhatsApp/Telegram и количество в корзине
  function qtyInit(){var w=/^\/p\//.test(location.pathname)&&document.querySelector('#buyRow a[data-order]');if(!w||document.getElementById('bcQty'))return;
    var o;try{o=JSON.parse(w.getAttribute('data-order'))}catch(e){return}var it=o&&o.items&&o.items.length===1&&o.items[0];if(!it||!(it.p>0))return;
    var pm=!!document.querySelector('.pcd-price[data-pm]'),MX=pm?9999:999;
    var t0='',u;try{u=new URL(w.href);t0=u.searchParams.get('text')||''}catch(e){return}
    var cart=function(){try{return JSON.parse(localStorage.getItem('bc_cart')||'{}')||{}}catch(e){return{}}};
    var inCart=function(c){for(var i in c)if(c[i]&&c[i].n===it.n)return c[i];return null};
    var st=document.createElement('style');st.textContent='#bcQty{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin:0 0 14px;font-size:16px}#bcQty .q{display:inline-flex;align-items:center;gap:6px}#bcQty button{width:46px;height:46px;border-radius:10px;border:1.5px solid var(--line,#ccc);background:none;color:inherit;font:700 22px/1 system-ui,sans-serif;cursor:pointer;touch-action:manipulation}#bcQty button:disabled{opacity:.4;cursor:default}#bcQty input{width:64px;height:46px;box-sizing:border-box;text-align:center;border-radius:10px;border:1.5px solid var(--line,#ccc);background:none;color:inherit;font:700 18px system-ui,sans-serif;-moz-appearance:textfield;appearance:textfield}#bcQty input::-webkit-inner-spin-button,#bcQty input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}';
    document.head.appendChild(st);
    var box=document.createElement('div');box.id='bcQty';box.innerHTML='<label for="bcQtyN">'+(pm?'Сколько метров':'Количество')+'</label><span class="q"><button type="button" data-d="-1" aria-label="Меньше">−</button><input id="bcQtyN" type="number" inputmode="numeric" min="1" max="'+MX+'" step="1"><button type="button" data-d="1" aria-label="Больше">+</button></span><b id="bcQtyS" role="status"></b>';
    var row=document.getElementById('buyRow');row.parentNode.insertBefore(box,row);
    var inp=box.querySelector('input'),q=1;
    var set=function(v,init){q=Math.min(MX,Math.max(1,Math.round(+v)||1));inp.value=q;box.querySelector('[data-d="-1"]').disabled=q<=1;
      box.querySelector('#bcQtyS').textContent=q>1?'Итого: '+money(q*it.p):'';
      w.setAttribute('data-order',JSON.stringify(Object.assign({},o,{items:[Object.assign({},it,{q:q})],total:q*it.p})));
      var t=q>1?t0.replace(/ — [^—]*сом(?: за метр)?\. Есть в наличии\?\s*$/,' — '+q+(pm?' м × ':' шт × ')+money(it.p)+' = '+money(q*it.p)+'. Есть в наличии?'):t0;
      w.setAttribute('href',u.origin+u.pathname+'?text='+encodeURIComponent(t));
      var bb=document.querySelector('.buybar');if(bb){bb.querySelector('a').href=w.href;bb.querySelector('b').textContent=money(q*it.p)}
      if(!init){var c=cart(),x=inCart(c);if(x&&x.q!==q){x.q=q;try{localStorage.setItem('bc_cart',JSON.stringify(c))}catch(e){}}}};
    var x0=inCart(cart());set(x0?x0.q:1,true);
    box.addEventListener('click',function(e){var b=e.target.closest('button');if(b)set(q+ +b.getAttribute('data-d'))});
    inp.addEventListener('input',function(){if(+inp.value>=1){var p=inp.value;set(p);if(+p===q)inp.value=p}});inp.addEventListener('change',function(){set(inp.value)});
    row.addEventListener('click',function(e){if(e.target.closest('#toCart'))setTimeout(function(){set(q)},0)},true)}
  var start0=start;start=function(){try{qtyInit()}catch(e){console.warn('qty',e)}start0()};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();

/* меню на телефоне: шапка в одну строку, пункты открываются кнопкой */
(function(){function go(){var top=document.querySelector('.top'),nav=top&&top.querySelector('.nav');if(!nav||top.querySelector('.m-btn'))return;
  var b=document.createElement('button');b.type='button';b.className='m-btn';b.setAttribute('aria-expanded','false');nav.id=nav.id||'topNav';b.setAttribute('aria-controls',nav.id);
  b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg><span>Меню</span>';
  nav.parentNode.appendChild(b);var set=function(on){top.classList.toggle('open',on);b.setAttribute('aria-expanded',on)};
  b.onclick=function(){set(!top.classList.contains('open'))};
  document.addEventListener('click',function(e){if(top.classList.contains('open')&&!b.contains(e.target)&&(!top.contains(e.target)||e.target.closest('.nav a')))set(false)});
  document.addEventListener('keydown',function(e){if(e.key==='Escape')set(false)});
  // высота закреплённой шапки изменилась — обновить отступ для якорей
  if(getComputedStyle(top).position==='sticky')document.documentElement.style.setProperty('--hh',(top.offsetHeight+16)+'px')}
  // страница товара: цена и заказ всегда под рукой, когда основные кнопки ушли за экран
  function bar(){if(!/^\/p\//.test(location.pathname)||document.querySelector('.buybar'))return;var row=document.getElementById('buyRow'),w=row&&row.querySelector('a[data-order]'),pr=document.querySelector('.pcd-price'),h=document.querySelector('.g-info h1');
    if(!w||!pr||!window.IntersectionObserver)return;var d=document.createElement('div');d.className='buybar';d.hidden=true;
    d.innerHTML='<div><b></b><span></span></div><a class="btn btn-accent" target="_blank" rel="noopener">Заказать в WhatsApp</a>';
    d.querySelector('b').textContent=pr.textContent;d.querySelector('span').textContent=h?h.textContent:'';d.querySelector('a').href=w.href;document.body.appendChild(d);
    new IntersectionObserver(function(e){d.hidden=e[0].isIntersecting||innerWidth>860;document.body.classList.toggle('has-bar',!d.hidden)}).observe(row)}
  function start(){try{go()}catch(e){console.warn('menu',e)}try{bar()}catch(e){console.warn('bar',e)}}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start()})();
