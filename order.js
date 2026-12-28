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
  css+=css.replace(/#bcOrd/g,'#bcAsk')+'#bcAsk .box{position:relative;margin:0}#bcAsk h2{padding-right:34px}#bcAsk .skip{border:0;background:none;color:var(--muted,#666);font:500 15px/1.3 var(--body,system-ui,sans-serif);text-decoration:underline;text-underline-offset:3px;min-height:44px;cursor:pointer;padding:6px}';
  // телефон: приводим к виду +996 555 123 456; случайные цифры и недописанный номер не принимаем
  function goodPhone(v){v=String(v||'').trim();var plus=/^(\+|00)/.test(v),d=v.replace(/\D/g,'').replace(/^00/,''),n='';
    if(/^9960?\d{9}$/.test(d))n=d.slice(-9);else if(/^0\d{9}$/.test(d))n=d.slice(1);else if(/^\d{9}$/.test(d)&&!plus)n=d;
    if(n)return /^[2-9]/.test(n)&&!/^(\d)\1+$/.test(n)&&!/000000$/.test(n)&&!/^(234567890|345678901|987654321)$/.test(n)?'+996 '+n.slice(0,3)+' '+n.slice(3,6)+' '+n.slice(6):'';
    if(/^996/.test(d))return '';
    if(/^[78]\d{10}$/.test(d)&&!(plus&&d[0]==='8'))return /^(\d)\1+$/.test(d.slice(1))?'':'+7 '+d.slice(1,4)+' '+d.slice(4,7)+' '+d.slice(7);
    return plus&&/^[1-9]\d{9,14}$/.test(d)&&!/^(\d)\1+$/.test(d)?'+'+d:''}
  function goodName(v){v=String(v||'').replace(/\s+/g,' ').trim().slice(0,80);return /[a-zа-яёңөүәғқұһі]{2}/i.test(v)?v:''}
  var BADNAME='Напишите имя, чтобы мы знали, как к вам обращаться',BADPH='Проверьте номер телефона. Например: 0555 123 456';
  window.BC_WHO={phone:goodPhone,name:goodName,badName:BADNAME,badPhone:BADPH};
  var root=null,cur=null;
  function el(){if(root)return root;var st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
    root=document.createElement('div');root.id='bcOrd';root.hidden=true;root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-labelledby','bcOrdH');
    root.innerHTML='<div class="box" style="position:relative"><button type="button" class="x" aria-label="Закрыть">×</button><h2 id="bcOrdH">Заказать онлайн</h2>'+
      '<div class="stage" style="display:flex;flex-direction:column;gap:12px"><p>Оставьте имя и телефон — мы перезвоним, подтвердим наличие и цену. Рабочее время: Пн–Сб 8:00–18:00.</p><div class="sum" id="bcOrdSum"></div><form novalidate style="display:flex;flex-direction:column;gap:12px;margin:0">'+
      '<label>Имя *<input id="bcOrdNm" autocomplete="name" maxlength="80" placeholder="Как к вам обращаться" required></label>'+
      '<label>Телефон *<input id="bcOrdPh" type="tel" inputmode="tel" autocomplete="tel" placeholder="0555 123 456" maxlength="30" required></label>'+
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
    root.querySelector('#bcOrdGo').disabled=false;root.hidden=false;document.body.style.overflow='hidden';setTimeout(function(){var n=root.querySelector('#bcOrdNm');(goodName(n.value)?root.querySelector('#bcOrdPh'):n).focus()},50)}
  function send(){var ph=root.querySelector('#bcOrdPh').value.trim(),nm=root.querySelector('#bcOrdNm').value.trim(),cm=root.querySelector('#bcOrdCm').value.trim(),er=root.querySelector('#bcOrdErr');
    if(!goodName(nm)){er.textContent=BADNAME;root.querySelector('#bcOrdNm').focus();return}
    if(!goodPhone(ph)){er.textContent=BADPH;root.querySelector('#bcOrdPh').focus();return}
    nm=goodName(nm);ph=goodPhone(ph);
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
  // Без имени и телефона в базу ничего не пишем (решение от 28.12.2026): сначала окошко «имя и телефон», они запоминаются на устройстве.
  // «Просто написать» в окошке открывает мессенджер без записи заказа. Окошко появляется при каждом заказе, уже заполненное.
  function waItems(w){var bar=w.closest('.buybar'),m=bar&&document.querySelector('#buyRow a[data-order]');if(m)w=m;var o=null,d=w.getAttribute('data-order');
    if(d)try{o=JSON.parse(d)}catch(e){}
    if(!o){var t='';try{t=new URL(w.href,location.href).searchParams.get('text')||''}catch(e){}if(!/\d\s*сом/.test(t)||/продать|Какие условия\?/.test(t))return null;o=fromWa(w)}
    var L=(o.items||[]).filter(function(x){return x&&x.n}).slice(0,100).map(function(x){return{n:String(x.n).slice(0,300),p:Math.round(+x.p||0),q:Math.max(1,Math.round(+x.q||1)),st:x.st?1:0}});
    return L.length?{items:L,total:Math.round(+o.total||L.reduce(function(a,x){return a+x.p*x.q},0)),note:o.note||''}:null}
  function say(t){var d=document.getElementById('bcOrdMsg');if(!d){d=document.createElement('div');d.id='bcOrdMsg';d.setAttribute('role','status');
      d.style.cssText='position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:10000;width:max-content;max-width:min(92vw,440px);box-sizing:border-box;padding:12px 16px;border-radius:12px;background:#1f2937;color:#fff;font:600 15px/1.35 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35);text-align:center';document.body.appendChild(d)}
    d.textContent=t;d.hidden=false;clearTimeout(d._h);d._h=setTimeout(function(){d.hidden=true},12000)}
  var AB='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',PEND='bc_pend',busy={};
  var rd=function(k){try{return JSON.parse(localStorage.getItem(k)||'{}')||{}}catch(e){return{}}},wr=function(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
  var numOf=function(id){return 'С-'+id.slice(-5).toUpperCase()};
  function live(){return window.SK_CONFIG&&SK_CONFIG.firebase&&!navigator.webdriver&&/(^|\.)bestcomp\.kg$/.test(location.hostname)&&!/bot|crawl|spider|headless|lighthouse/i.test(navigator.userAgent||'')}
  // Записать заказ. d: {id,name,phone,comment,items,total,msg}. Пока база не подтвердила запись, заказ лежит в памяти телефона (bc_pend)
  // и отправляется снова, когда клиент вернётся на сайт: переход в WhatsApp мог оборвать связь.
  function push(d,again){if(busy[d.id])return busy[d.id];var C=SK_CONFIG.firebase,S=function(v){return{stringValue:String(v)}},I=function(v){return{integerValue:String(v)}};
    // три пути по очереди: прямо в базу, через сервер консультанта, через библиотеку Firebase (что-то из этого может блокировать браузер клиента)
    // keepalive: запись уходит, даже если телефон сразу переключился в WhatsApp. Отказ 403 при повторе значит, что заказ уже записан
    var why=[],go=function(u,b){var a=window.AbortController?new AbortController():null,tm=a&&setTimeout(function(){a.abort()},9000),body=JSON.stringify(b);
      return fetch(u,{method:'POST',keepalive:body.length<60000,headers:{'Content-Type':'text/plain'},body:body,signal:a?a.signal:undefined}).then(function(r){clearTimeout(tm);if(!r.ok&&r.status!==409&&!(again&&r.status===403))throw r.status},function(e){clearTimeout(tm);throw 'сеть'})};
    return busy[d.id]=go('https://firestore.googleapis.com/v1/projects/'+C.projectId+'/databases/(default)/documents:commit?key='+C.apiKey,
      {writes:[{update:{name:'projects/'+C.projectId+'/databases/(default)/documents/siteorders/'+d.id,fields:{name:S(d.name),phone:S(d.phone),comment:S(d.comment),total:I(d.total),st:S('new'),
        items:{arrayValue:{values:d.items.map(function(x){return{mapValue:{fields:{n:S(x.n),p:I(x.p),q:I(x.q),st:I(x.st)}}}})}}}},updateTransforms:[{fieldPath:'at',setToServerValue:'REQUEST_TIME'}],currentDocument:{exists:false}}]})
      .catch(function(e){why.push(e);if(!SK_CONFIG.ai)throw e;return go(SK_CONFIG.ai+'/order',{id:d.id,name:d.name,phone:d.phone,comment:d.comment,items:d.items,total:d.total,why:String(e)})})
      .catch(function(e){why.push(e);if(!window.firebase)throw 'нет';if(!firebase.apps.length)firebase.initializeApp(C);
        return firebase.firestore().collection('siteorders').doc(d.id).set({at:firebase.firestore.FieldValue.serverTimestamp(),name:d.name,phone:d.phone,comment:d.comment,items:d.items,total:d.total,st:'new'}).catch(function(x){throw x&&x.code||'ошибка'})})
      .then(function(){delete busy[d.id];var P=rd(PEND);delete P[d.id];wr(PEND,P);
        notify({no:numOf(d.id),name:d.name,phone:d.phone,comment:d.msg||'',items:d.items.slice(0,20),total:d.total,page:d.page||location.pathname})},
        function(e){delete busy[d.id];why.push(e);console.warn('order',why);throw why.join(', ')})}
  // Новый заказ: каждый оформленный заказ — отдельная запись со своим номером. Возвращает {no, p}
  function save(o,who,comment,msg){if(!live()||!o||!o.items.length||!who||!who.n||!who.p)return null;
    var id='',R=new Uint8Array(20);crypto.getRandomValues(R);for(var i=0;i<20;i++)id+=AB[R[i]%62];
    var d={id:id,t:Date.now(),name:who.n.slice(0,80),phone:who.p.slice(0,30),comment:String(comment||'').slice(0,500),msg:String(msg||'').slice(0,600),items:o.items,total:o.total,page:location.pathname};
    var P=rd(PEND);P[id]=d;wr(PEND,P);return{no:numOf(id),p:push(d),drop:function(){var P=rd(PEND);delete P[id];wr(PEND,P)}}}
  // не подтверждённые базой заказы: ещё раз при открытии сайта и при возврате на вкладку (до 4 попыток, не дольше суток)
  function retry(){if(!live()||document.hidden)return;var P=rd(PEND),T=Date.now(),L=[];for(var id in P){var d=P[id];if(!d||!d.items||!(T-d.t<864e5)||(d.k|0)>=4){delete P[id];continue}
      if(busy[id]||T-(d.r||d.t)<12000)continue;d.k=(d.k|0)+1;d.r=T;L.push(d)}wr(PEND,P);L.forEach(function(d){push(d,true).catch(function(){})})}
  document.addEventListener('visibilitychange',function(){setTimeout(retry,1500)});addEventListener('pageshow',function(){setTimeout(retry,2500)});
  window.BC_SAVE=save;
  function waOrder(w,ch,who){var o=waItems(w),M=ch==='tg'?'Telegram':'WhatsApp';if(!o)return '';
    var r=save(o,who,'Нажал «'+(ch==='tg'?M:'Заказать в WhatsApp')+'» на сайте. '+(o.note?o.note+' ':'')+'Страница: '+location.pathname,'Клиент перешёл в '+M+(o.note?'. '+o.note:''));if(!r)return '';
    r.p.then(function(){if(ch!=='tg')say('Заказ '+r.no+' записан. Отправьте сообщение в WhatsApp, и мы ответим.')},function(e){say('Заказ '+r.no+' пока не записался (код: '+e+'). Отправьте сообщение, менеджер примет заказ.')});
    return r.no}
  function waText(t,no,who){t=/^Здравствуйте!\s*/.test(t)?t.replace(/^Здравствуйте!\s*/,'Здравствуйте! '+(no?'Заказ '+no+'. ':'')):(no?'Заказ '+no+'. ':'')+t;return who?t+'\nИмя: '+who.n+'\nТелефон: '+who.p:t}
  function txtOf(w){try{return new URL(w.href,location.href).searchParams.get('text')||''}catch(e){return ''}}
  function go2(ch,t){if(ch==='tg'&&window.BC_TG_SEND)return window.BC_TG_SEND(t);
    var a=document.createElement('a');a.href=ch==='tg'?'https://t.me/+996707198806?text='+encodeURIComponent(t):'https://wa.me/996707198806?text='+encodeURIComponent(t);a.target='_blank';a.rel='noopener';a.style.display='none';document.body.appendChild(a);a.click();a.remove()}
  // окошко «имя и телефон» перед WhatsApp / Telegram
  var ask=null;
  function askWho(w,ch){el();var M=ch==='tg'?'Telegram':'WhatsApp',t=txtOf(w),o=waItems(w),back=document.activeElement;if(ask)ask.remove();
    ask=document.createElement('div');ask.id='bcAsk';ask.setAttribute('role','dialog');ask.setAttribute('aria-modal','true');ask.setAttribute('aria-labelledby','bcAskH');
    var one=o.items.length===1?esc(o.items[0].n.length>80?o.items[0].n.slice(0,80).replace(/\s+\S*$/,'')+'…':o.items[0].n)+(o.items[0].q>1?' ×'+o.items[0].q:''):'Товаров в заказе: '+o.items.length;
    ask.innerHTML='<form class="box" novalidate><button type="button" class="x" aria-label="Закрыть">×</button><h2 id="bcAskH">Заказ в '+M+'</h2><div class="sum"><b style="margin:0;gap:10px"><span>'+one+'</span><span style="white-space:nowrap">'+(o.total?money(o.total):'')+'</span></b></div>'+
      '<label>Имя<input name="n" autocomplete="name" maxlength="80" placeholder="Как к вам обращаться"></label>'+
      '<label>Телефон<input name="p" type="tel" inputmode="tel" autocomplete="tel" maxlength="30" placeholder="0555 123 456"></label>'+
      '<p class="err" role="alert"></p><button class="btn btn-accent btn-a btn-lg" type="submit">Оформить и открыть '+M+'</button>'+
      '<button type="button" class="skip">Просто написать в '+M+'</button></form>';
    document.body.appendChild(ask);document.body.style.overflow='hidden';
    var f=ask.querySelector('form'),er=ask.querySelector('.err');try{var s=JSON.parse(localStorage.getItem('bc_who')||'{}')||{};f.n.value=s.n||'';f.p.value=s.p||''}catch(e){}
    var key=function(e){if(e.key==='Escape')end();else if(e.key==='Tab'){var F=ask.querySelectorAll('button,input'),a=F[0],z=F[F.length-1];if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus()}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus()}}};
    var end=function(){document.removeEventListener('keydown',key);if(ask)ask.remove();ask=null;document.body.style.overflow='';try{back&&back.focus({preventScroll:true})}catch(e){}};
    document.addEventListener('keydown',key);
    ask.addEventListener('click',function(e){if(e.target===ask||e.target.closest('.x'))end();else if(e.target.closest('.skip')){end();go2(ch,t)}});
    f.addEventListener('submit',function(e){e.preventDefault();var n=goodName(f.n.value),p=goodPhone(f.p.value);
      if(!n){er.textContent=BADNAME;f.n.focus();return}if(!p){er.textContent=BADPH;f.p.focus();return}
      var who={n:n,p:p},no='';try{localStorage.setItem('bc_who',JSON.stringify(who))}catch(x){}
      try{no=waOrder(w,ch,who)}catch(x){console.warn('waorder',x)}end();go2(ch,waText(t,no,who))});
    // на телефоне поле не выделяем: клавиатура закрыла бы кнопки
    setTimeout(function(){if(ask)(window.matchMedia&&matchMedia('(hover:hover)').matches?(goodName(f.n.value)?goodPhone(f.p.value)?f.querySelector('[type=submit]'):f.p:f.n):(goodName(f.n.value)&&goodPhone(f.p.value)?f.querySelector('[type=submit]'):ask.querySelector('.x'))).focus()},30)}
  document.addEventListener('click',function(e){if(!e.isTrusted)return;var a=e.target.closest&&e.target.closest('a');if(!a)return;var tg=a.matches('[data-tg]'),w=tg?a.previousElementSibling:a;
    if(!w||!w.matches||!w.matches('a[href*="wa.me/996707198806"]'))return;
    try{if(!waItems(w))return;askWho(w,tg?'tg':'wa');e.preventDefault();e.stopImmediatePropagation()}catch(x){console.warn('waorder',x)}},true);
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
