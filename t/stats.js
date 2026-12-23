/* Посетители по дням, неделям и месяцам (sitedays) — для вкладки «Посетители» в «Складе и кассе».
   Без личных данных: только «+1» к счётчикам. Документы: D2026-12-23 (день), W2026-12-21 (неделя с понедельника), M2026-12 (месяц).
   v — разных посетителей, n — из них впервые, pv — открыто страниц, s_* — откуда пришли, m/d — телефон/компьютер. */
(function(){
  try{
    const C=window.SK_CONFIG&&SK_CONFIG.firebase,ua=navigator.userAgent||'';
    if(!C||navigator.webdriver||/bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|inspection/i.test(ua))return;
    if(!/(^|\.)bestcomp\.kg$/.test(location.hostname))return;
    if(/[?&]owner=1/.test(location.search)||localStorage.getItem('bc_owner')==='1')return;
    localStorage.setItem('bc_t','1');if(localStorage.getItem('bc_t')!=='1')return;localStorage.removeItem('bc_t');
    const isNew=!localStorage.getItem('bc_seen');
    const t=new Date(Date.now()+6*3600e3),iso=x=>x.toISOString().slice(0,10); // сутки по Бишкеку
    const mon=new Date(t.getTime()-((t.getUTCDay()+6)%7)*864e5);
    const ids={bc_dD:'D'+iso(t),bc_dW:'W'+iso(mon),bc_dM:'M'+iso(t).slice(0,7)};
    const src=()=>{let h='';try{h=document.referrer?new URL(document.referrer).host.toLowerCase():''}catch(e){}
      const q=location.search,utm=(q.match(/[?&]utm_source=([^&]+)/)||[])[1]||'';const has=r=>r.test(utm)||r.test(h);
      if(has(/instagram|^ig$/i)||/Instagram/.test(ua))return 's_ig';
      if(has(/telegram|(^|\.)t\.me$|^tg$/i))return 's_tg';
      if(has(/whatsapp|(^|\.)wa\.me$|^wa$/i))return 's_wa';
      if(has(/tiktok/i)||/musical_ly|BytedanceWebview|TikTok/i.test(ua))return 's_tt';
      if(has(/facebook|(^|\.)fb\./i)||/FBAN|FBAV/.test(ua))return 's_fb';
      if(has(/2gis/i))return 's_gis';if(has(/lalafo/i))return 's_la';
      if(has(/(^|\.)google\.|googlequicksearchbox/i)||/[?&]gclid=/.test(q))return 's_go';
      if(has(/(^|\.)(yandex|ya)\./i))return 's_ya';
      if(!h||/(^|\.)bestcomp\.kg$/.test(h))return 's_dir';return 's_oth'};
    const dev=/Android|iPhone|iPad|iPod|Mobile/i.test(ua)||(navigator.maxTouchPoints>1&&/Macintosh/.test(ua))?'m':'d';
    const fresh=[],writes=[];
    for(const k in ids){const f=[];if(localStorage.getItem(k)!==ids[k]){fresh.push([k,localStorage.getItem(k)]);localStorage.setItem(k,ids[k]);f.push('v',src(),dev);if(isNew)f.push('n')}
      if(k==='bc_dD')f.push('pv');if(!f.length)continue;
      writes.push({update:{name:`projects/${C.projectId}/databases/(default)/documents/sitedays/${ids[k]}`,fields:{}},updateMask:{fieldPaths:[]},updateTransforms:f.map(x=>({fieldPath:x,increment:{integerValue:'1'}}))})}
    const back=()=>{for(const [k,v] of fresh)try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch(e){}}; // не записалось — посчитаем при следующем открытии
    fetch(`https://firestore.googleapis.com/v1/projects/${C.projectId}/databases/(default)/documents:commit?key=${C.apiKey}`,{method:'POST',keepalive:true,headers:{'Content-Type':'text/plain'},body:JSON.stringify({writes})}).then(r=>{if(!r.ok)back()}).catch(back);
  }catch(e){}
})();
/* Bestcomp — счётчик посетителей и «сейчас на сайте» внизу страницы.
   Посетитель считается один раз на браузер. «Онлайн» — кто открывал сайт за последние 2 минуты. */
(function(){
  const box=document.getElementById('siteStats');if(!box||!window.firebase||!window.SK_CONFIG)return;
  try{if(!firebase.apps.length)firebase.initializeApp(window.SK_CONFIG.firebase)}catch(e){return}
  const db=firebase.firestore(),FV=firebase.firestore.FieldValue;
  const NF=new Intl.NumberFormat('ru-RU');
  const ls={get:k=>{try{return localStorage.getItem(k)}catch(e){return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}}};
  // Браузеры владельца не считаются: один раз открыть сайт со ссылкой …/?owner=1
  if(/[?&]owner=1/.test(location.search)){ls.set('bc_owner','1');ls.set('bc_seen','1');
    try{history.replaceState(null,'',location.pathname+location.hash)}catch(e){}}
  const owner=ls.get('bc_owner')==='1';
  let vis=null,on=null;
  const show=()=>{if(vis==null&&on==null)return;box.hidden=false;
    box.innerHTML=`<span>Посетителей: <b>${NF.format(vis||0)}</b></span><span class="dot-on"><i aria-hidden="true"></i>Сейчас на сайте: <b>${NF.format(Math.max(owner?0:1,on||0))}</b></span>${owner?'<span>· ваш браузер не учитывается</span>':''}`};

  // всего посетителей: +1 при первом заходе с этого браузера
  (async()=>{
    if(!owner&&!ls.get('bc_seen')){try{await db.doc('sitestats/main').set({visits:FV.increment(1)},{merge:true});ls.set('bc_seen','1')}catch(e){}}
    db.doc('sitestats/main').onSnapshot(d=>{vis=d.exists?d.data().visits||0:0;show()},()=>{});
  })();

  // онлайн: отметка раз в минуту, подсчёт тех, кто отмечался за 2 минуты
  let id=ls.get('bc_vid');if(!id){id=Math.random().toString(36).slice(2)+Date.now().toString(36);ls.set('bc_vid',id)}
  const ping=()=>{if(owner||document.visibilityState==='hidden')return;db.doc('siteonline/'+id).set({t:FV.serverTimestamp()}).catch(()=>{})};
  const count=()=>db.collection('siteonline').where('t','>',firebase.firestore.Timestamp.fromMillis(Date.now()-120000)).get()
    .then(s=>{on=s.size;show()}).catch(()=>{});
  ping();setTimeout(count,1500);
  setInterval(()=>{ping();setTimeout(count,1500)},60000);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){ping();setTimeout(count,1500)}});
})();
