/* Bestcomp — готовые сборки: карточки, список и страница компьютера.
   Данные: sitecat/pcs (список с обложками), pcphotos/{sn} (все фото одной сборки). */
window.BCPC=(function(){
  const NF=new Intl.NumberFormat('ru-RU');
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>NF.format(v)+' сом';
  // Тип берётся из модели, выбранной при сборке («Офисный ПК», «Игровой ПК», «Рабочая станция»…);
  // только если в названии модели тип не указан — угадываем по комплектующим
  const kind=x=>{const n=String(x.n||'').toLowerCase();
    if(/офис|office/.test(n))return 'Офисный';if(/игров|gaming|gamer/.test(n))return 'Игровой';if(/рабоч|workstation|станци/.test(n))return 'Рабочая станция';
    const t=(n+' '+(x.cfg||'')+' '+(x.parts||[]).join(' ')).toLowerCase();
    return /rtx|gtx\s?1[0-6]|rx\s?[5-9]\d{3}|arc a|arc b|игров|gaming/.test(t)?'Игровой':/офис|office/.test(t)?'Офисный':'Компьютер'};
  const buy=x=>'https://wa.me/996707198806?text='+encodeURIComponent('Здравствуйте! Хочу купить готовый компьютер с сайта: '+x.n+(x.cfg?' ('+x.cfg+')':'')+(x.q>1?'':', S/N '+x.sn)+', цена '+money(x.p)+'. Он ещё в наличии?');
  const ph='<div class="pc-ph" aria-hidden="true"><svg width="54" height="54" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2" width="12" height="20" rx="2"/><circle cx="12" cy="16" r="2.5"/><path d="M9 6h6M9 9h6"/></svg></div>';
  // Название для показа и поиска: «Игровой ПК» → «Игровой ПК i5-12400F, RTX 3050 8GB, 16GB DDR4» (из строки состава).
  // Своё название, вписанное при сборке («Акция, бюджетный игровой ПК…»), не трогаем. В заказ уходит исходное x.n.
  function title(x){const n=String(x.n||'').trim();if(!/^(игровой|офисный|домашний|рабочий|готовый)?\s*(пк|компьютер|системный блок)$|^рабочая станция$/i.test(n))return n;
    const S=String(x.cfg||'').split('/').map(s=>s.replace(/\([^)]*\)/g,' ').replace(/\s+/g,' ').trim()).filter(Boolean);
    let cpu=S.find(s=>/^(intel |amd )?(core )?(i[3579]|ultra|ryzen|xeon|fx|athlon|pentium|celeron|a\d)\b/i.test(s))||'';
    cpu=cpu.replace(/^(intel|amd)\s+|^core\s+/ig,'').replace(/^(i[3579])\s+(\d)/i,'$1-$2').replace(/(E\d-\d+)\s*(V\d)/i,(m,a,b)=>a.toUpperCase()+' '+b.toLowerCase());
    // «Ryzen 3600» → «Ryzen 5 3600», если так написано в комплектующих
    const ry=(cpu.match(/^ryzen\s+(\d{4}\w*)$/i)||[])[1];if(ry){const m=(x.parts||[]).join(' ').match(new RegExp('ryzen\\s+([3579])\\s+'+ry+'\\b','i'));if(m)cpu='Ryzen '+m[1]+' '+ry}
    const gpu=(S.find(s=>/^(geforce |radeon )?(rtx|gtx|rx|arc)\s*[a-z]?\d/i.test(s))||'').replace(/^(geforce|radeon)\s+/i,'').replace(/^(rtx|gtx|rx)\s*(\d+)(?:\s*(xt|ti)\b)?/i,(m,a,b,c)=>a.toUpperCase()+' '+b+(c?' '+(/ti/i.test(c)?'Ti':'XT'):''));
    const ram=(S.find(s=>/^\d+\s*gb\s+ddr\d/i.test(s))||'').replace(/^(\d+)\s*gb/i,'$1GB');
    const T=[cpu,gpu,ram].filter(Boolean);return T.length?n+' '+T.join(', '):n}
  const alt=title;
  // Группы страницы «Готовые ПК»: игровые по бюджету, потом остальные. Этим же кодом build/gen.mjs пишет готовый HTML.
  const GR=[
    ['Игровые ПК до 40 000 сом','Для популярных сетевых игр — CS2, Dota 2, Valorant — и для учёбы.',x=>kind(x)==='Игровой'&&x.p<=40000],
    ['Игровые ПК от 40 000 до 60 000 сом','Для CS2, GTA V и других игр в Full HD, с запасом для работы и учёбы.',x=>kind(x)==='Игровой'&&x.p>40000&&x.p<=60000],
    ['Игровые ПК от 60 000 сом','Для новых игр в Full HD, монтажа видео и 3D.',x=>kind(x)==='Игровой'&&x.p>60000],
    ['Компьютеры для офиса и работы','Для документов, 1С, интернета и рабочих программ.',x=>kind(x)!=='Игровой']];
  function groups(L){return GR.map(([t,d,f])=>{const X=L.filter(f).sort((a,b)=>a.p-b.p);
    return X.length?`<section class="pc-gr"><h2 class="h2">${t}</h2><p class="lead">${d}</p><div class="pcs-grid">${X.map(card).join('')}</div></section>`:''}).join('')}
  // «от 30 000 до 75 000 сом» — по игровым, которые сейчас в наличии
  function range(L){const P=L.filter(x=>kind(x)==='Игровой').map(x=>x.p);if(!P.length)return '';const a=Math.min(...P),b=Math.max(...P);return a===b?money(a):'от '+NF.format(a)+' до '+money(b)}
  // карточки на главной: игровые вперёд, не больше восьми
  function homeCards(L){const G=L.filter(x=>kind(x)==='Игровой');
    const tier=x=>x.p>=70000?['ELITE','var(--a1)']:x.p>=45000?['PRO','var(--a2)']:['START','var(--a3)'];
    return (G.length>3?G:L).slice(0,8).map(x=>{const t=tier(x);return `<a class="card pc" href="/pc/${encodeURIComponent(x.sn)}.html">
        <span class="tag" style="background:${t[1]}">${t[0]} · ${esc(kind(x))}</span>
        <div class="ph">${x.th?`<img src="${esc(x.th)}" alt="${esc(alt(x))}" loading="lazy">`:'Фото скоро'}</div>
        <h3>${esc(title(x))}</h3>${x.cfg?`<span class="muted" style="font-size:14px">${esc(x.cfg)}</span>`:''}${x.q>1?`<span style="font-size:13px;font-weight:700;color:#C0392B">Осталось ${x.q} шт</span>`:''}
        <div class="pr"><b>${money(x.p)}</b><span class="mono" style="color:var(--a2)">Подробнее →</span></div></a>`}).join('')}
  function card(x){
    return `<a class="pc pc-card" href="/pc/${encodeURIComponent(x.sn)}.html">
      <div class="pc-img">${x.th?`<img src="${x.th}" alt="${esc(alt(x))}" loading="lazy">`:ph}<span class="pc-kind">${kind(x)}</span>${x.q>1?`<span class="pc-left" style="position:absolute;right:12px;top:12px;padding:3px 10px;border-radius:999px;background:#C0392B;color:#fff;font-size:12px;font-weight:700">Осталось ${x.q} шт</span>`:''}</div>
      <div class="pc-body"><h3>${esc(title(x))}</h3>${x.cfg?`<p class="pc-cfg">${esc(x.cfg)}</p>`:''}
      <div class="pc-foot"><span class="pc-price">${money(x.p)}</span><span class="pc-more-link">Подробнее →</span></div></div></a>`}
  async function load(){try{if(!firebase.apps.length)firebase.initializeApp(window.SK_CONFIG.firebase)}catch(e){}
    const db=firebase.firestore();const d=await db.doc('sitecat/pcs').get();const rows=d.exists?(d.data().rows||[]):[];
    // свежие фото и описания, которые сотрудники добавили после последней выгрузки сайта
    let M={};const M_has=sn=>!!(M[sn]&&(M[sn].th||M[sn].np===0));
    try{M={};await Promise.all(rows.map(x=>db.doc('pcthumbs/'+x.sn).get().then(t=>{if(t.exists)M[x.sn]=t.data()}).catch(()=>{})));
      for(const x of rows){const m=M[x.sn];if(!m)continue;if(m.th)x.th=m.th;else if(m.np===0)delete x.th;if(m.desc!=null)x.desc=m.desc;if(m.np!=null)x.np=m.np}}catch(e){}
    // запасной путь: обложки нет ни в выгрузке, ни в pcthumbs — берём из самих фото сборки
    try{await Promise.all(rows.filter(x=>!x.th&&!M_has(x.sn)).map(x=>db.doc('pcphotos/'+x.sn).get().then(t=>{if(!t.exists)return;const d=t.data();if(d.thumb)x.th=d.thumb;else if((d.imgs||[])[0])x.th=d.imgs[0];if(!x.desc&&d.desc)x.desc=d.desc}).catch(()=>{})))}catch(e){}
    // порядок по умолчанию: сначала игровые, потом рабочие станции, прочие, офисные; внутри — как было (новые первыми)
    const rk={'Игровой':0,'Рабочая станция':1,'Компьютер':2,'Офисный':3};
    rows.forEach((x,i)=>x._i=i);rows.sort((a,b)=>(rk[kind(a)]??2)-(rk[kind(b)]??2)||a._i-b._i);
    return rows}
  async function photos(sn){const d=await firebase.firestore().doc('pcphotos/'+sn).get();return d.exists?d.data():null}
  return {NF,esc,money,kind,title,buy,card,groups,range,homeCards,load,photos,ph};
})();
