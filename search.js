/* Bestcomp — поиск товаров. Общие правила для строки на главной и для каталога.
   Понимает «rtx4060» и «rtx 4060», окончания («видеокарту»), разговорные слова («ноут», «оперативка», «райзен»)
   и забытую раскладку («кеч 4060» → «rtx 4060»). Данные — data/search.json (собирает build/gen.mjs), грузятся, когда человек начал искать. */
window.BCS=(function(){
  const SYN={ноут:'ноутбук',ноуты:'ноутбук',видюха:'видеокарт',видеокарта:'видеокарт',видик:'видеокарт',гпу:'видеокарт',проц:'процессор',камень:'процессор',материнка:'материнск',мать:'материнск',оперативка:'оператив',оператива:'оператив',озу:'оператив',память:'памят',хард:'жестк',хдд:'hdd',ссд:'ssd',нвме:'nvme',бп:'блоки питан',блок:'блок',моник:'монитор',клава:'клавиатур',мышка:'мыш',мышь:'мыш',ушки:'наушник',комп:'компьютер',бесперебойник:'ибп',упс:'ибп',ртх:'rtx',гтх:'gtx',рх:'rx',райзен:'ryzen',рязань:'ryzen',радеон:'radeon',интел:'intel',кор:'core',амд:'amd',асус:'asus',гигабайт:'gigabyte',самсунг:'samsung',леново:'lenovo',ленова:'lenovo',хп:'hp',делл:'dell',асер:'acer',эйсер:'acer',мси:'msi',кингстон:'kingston',логитек:'logitech',кэнон:'canon',канон:'canon',эпсон:'epson',айфон:'iphone',сяоми:'xiaomi',ксиаоми:'xiaomi',дикпул:'deepcool',дипкул:'deepcool',белый:['бел','white'],белая:['бел','white'],белые:['бел','white'],черный:['черн','black'],черная:['черн','black'],роутер:['роутер','router','маршрутиз'],маршрутизатор:['роутер','router','маршрутиз'],вайфай:['wi-fi','wifi'],флешка:['флеш','flash'],камера:'камер',кресло:'кресл',стул:'кресл',колонки:['колон','акустик'],винда:'windows',виндовс:'windows',монобл:'моноблок',системник:['системные блок','компьютер'],принтер:['принтер','мфу'],батарейка:'батарейк',аккумулятор:['аккум','battery']};
  const RU='йцукенгшщзхъфывапролджэячсмитьбю',EN="qwertyuiop[]asdfghjkl;'zxcvbnm,.";
  const flip=s=>s.split('').map(c=>{let i=RU.indexOf(c);if(i>=0)return EN[i];i=EN.indexOf(c);return i>=0?RU[i]:c}).join('');
  const low=s=>String(s||'').toLowerCase().replace(/ё/g,'е');
  const comp=s=>s.replace(/[^a-zа-я0-9]+/g,'');
  // n — название, c — раздел и подгруппа
  function prep(n,c){const t=low(n);return{t,k:comp(t),g:low(c)}}
  function words(q){return low(q).split(/[^a-zа-я0-9.+]+/).map(w=>w.replace(/^[.]+|[.]+$/g,'')).filter(Boolean).map(w=>{
    const s0=SYN[w]||(/^[а-я]{5,}$/.test(w)?w.replace(/(ами|ями|ов|ев|ей|ая|ый|ий|ой|ую|ые|ие|ах|ях|а|ы|и|у|е|о|ь|й|ю|я)$/,''):w);
    return[].concat(SYN[s0]||s0).map(s=>({w:s,mix:s.length>=4&&/\d/.test(s)&&/[a-zа-я]/.test(s)}))})}
  // меньше — лучше; null — не подходит
  function one(x,{w,mix}){let sc=0,i=x.t.indexOf(w);const g=x.g.indexOf(w)>=0;
      if(i<0&&mix)i=x.k.indexOf(w)>=0?Math.min(60,x.k.indexOf(w)):-1;else if(i>=0&&/^\d+$/.test(w)){ // «4060» внутри «140600» — не то
        const ok=new RegExp('(^|\\D)'+w+'(\\D|$)').exec(x.t);if(ok)i=ok.index;else sc+=120}
      if(i<0&&!g)return null;return sc+(i<0?70:Math.min(i,160))-(g?60:0)}
  function score(x,W){let sc=0;for(const A of W){let b=null;for(const a of A){const s=one(x,a);if(s!=null&&(b==null||s<b))b=s}if(b==null)return null;sc+=b}
    if(W.some(A=>/^(rtx|gtx|rx|radeon|geforce)/.test(A[0].w))&&x.g.startsWith('видеокарт'))sc-=90; // «rtx 5060» — сначала видеокарты, потом ноутбуки с ней
    return sc}
  function find(L,q,get){get=get||(x=>x.f);const run=W=>{if(!W.length)return[];const R=[];for(const x of L){const s=score(get(x),W);if(s!=null)R.push([s-(x.st?25:0),x])}return R.sort((a,b)=>a[0]-b[0])};
    const W=words(q);let R=run(W),used=q,near=false;
    if(!R.length){const f=flip(low(q));if(f!==low(q)&&!/[\[\];',]/.test(f)){const r=run(words(f));if(r.length){R=r;used=f}}} // забыли переключить раскладку
    // точного нет — похожее по первым словам; «rtx4060ti» разбиваем на «rtx 4060 ti», ближе по номеру модели — выше
    const relax=q0=>{const V=words(low(q0).replace(/([a-zа-я])(?=\d)|(\d)(?=[a-zа-я])/g,'$&'+' '));
      for(let n=V.length-1;n>0;n--){if(!V.slice(0,n).some(A=>A[0].w.length>2&&/[a-zа-я]/.test(A[0].w)))break;const r=run(V.slice(0,n));if(!r.length)continue;
        const num=V.slice(n).map(A=>A[0].w).find(w=>/^\d{3,5}$/.test(w));
        if(num)for(const e of r){const M=(get(e[1]).t.slice(0,90).match(/\d{3,5}/g)||[]).map(m=>Math.abs(m-num));e[0]+=Math.min(400,Math.min(...M,4000)/10)}
        return r.sort((a,b)=>a[0]-b[0])}return[]};
    if(!R.length){R=relax(q);if(!R.length){const f=flip(low(q));if(!/[\[\];',]/.test(f))R=relax(f)}near=R.length>0}
    return{list:R.map(r=>r[1]),q:used,near}}
  return{prep,words,score,find,flip,low}})();

/* строка поиска на главной */
(function(){
  const form=document.getElementById('fsF');if(!form)return;
  const inp=document.getElementById('fsQ'),box=document.getElementById('fsR');
  const NF=new Intl.NumberFormat('ru-RU');const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const TR={а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'e',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya'};
  const slug=(s,n=60)=>{let t=String(s).toLowerCase().split('').map(c=>TR[c]??c).join('').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');if(t.length>n)t=t.slice(0,n).replace(/-[^-]*$/,'');return t||'item'};
  let L=null,P=null,act=-1,tm=0;
  const load=()=>P||(P=fetch('data/search.json').then(r=>{if(!r.ok)throw 0;return r.json()}).then(j=>{L=j.i.map(a=>{const c=j.c[a[2]]||'',s=j.s[a[3]]||'';return{n:a[0],p:a[1],c,s,st:a[5],img:a[6],href:a[7]||'p/'+slug(a[0])+'-'+a[4]+'.html',f:BCS.prep(a[0],c+' '+s)}})}).catch(()=>{P=null;L=null}));
  const hide=()=>{box.hidden=true;inp.setAttribute('aria-expanded','false');inp.removeAttribute('aria-activedescendant');act=-1};
  const show=h=>{box.innerHTML=h;box.hidden=false;inp.setAttribute('aria-expanded','true');act=-1};
  const all=q=>'catalog.html?q='+encodeURIComponent(q);
  async function run(){const q=inp.value.trim();if(q.length<2){hide();return}
    if(!L){show('<div class="fs-m">Ищу…</div>');await load();if(inp.value.trim()!==q)return;if(!L){show(`<a class="fs-all" href="${all(q)}">Искать в каталоге: «${esc(q)}» →</a>`);return}}
    const r=BCS.find(L,q);
    if(!r.list.length){show(`<div class="fs-m"><b>По запросу «${esc(q)}» ничего не нашлось.</b><br>Напишите иначе или спросите нас — подберём и привезём.</div><div class="fs-b"><button type="button" class="btn btn-a" id="fsAi">Спросить ИИ-консультанта</button><a class="btn" style="border-color:var(--line);color:var(--text)" href="https://wa.me/996707198806?text=${encodeURIComponent('Здравствуйте! Ищу: '+q)}" target="_blank" rel="noopener">Написать в WhatsApp</a></div>`);return}
    const T=r.list.slice(0,innerWidth<640?6:8);
    show((r.near?`<div class="fs-m"><b>«${esc(q)}» сейчас нет в каталоге.</b> Похожее:</div>`:r.q!==q?`<div class="fs-m">Показаны результаты для «${esc(r.q)}»</div>`:'')+T.map((x,i)=>`<a class="fs-i" id="fsI${i}" role="option" href="${esc(x.href)}"><span class="fs-p">${x.img?`<img src="${esc(x.img)}" alt="" loading="lazy" width="48" height="48">`:''}</span><span class="fs-n"><b>${esc(x.n)}</b><small>${esc(x.c+(x.s&&x.s!=='Другие'?' · '+x.s:''))}${x.st?' · <em>в наличии</em>':''}</small></span><span class="fs-c">${NF.format(x.p)} сом</span></a>`).join('')+
      `<a class="fs-all" href="${all(r.q)}">${r.list.length>T.length?`Показать все: ${NF.format(r.list.length)}`:'Открыть в каталоге'} →</a>`)}
  inp.addEventListener('focus',()=>{load();if(inp.value.trim().length>1&&box.hidden)run()});
  form.addEventListener('pointerenter',load,{once:true});
  inp.addEventListener('input',()=>{clearTimeout(tm);tm=setTimeout(run,120)});
  inp.addEventListener('keydown',e=>{const I=[...box.querySelectorAll('.fs-i')];
    if(e.key==='Escape'){hide();return}
    if((e.key==='ArrowDown'||e.key==='ArrowUp')&&I.length&&!box.hidden){e.preventDefault();act=(act+(e.key==='ArrowDown'?1:-1)+I.length+(act<0&&e.key==='ArrowUp'?1:0))%I.length;I.forEach((x,i)=>x.classList.toggle('on',i===act));inp.setAttribute('aria-activedescendant','fsI'+act);I[act].scrollIntoView({block:'nearest'})}
    else if(e.key==='Enter'&&act>=0&&I[act]&&!box.hidden){e.preventDefault();location.href=I[act].href}});
  form.addEventListener('submit',e=>{if(!inp.value.trim()){e.preventDefault();inp.focus()}});
  document.addEventListener('click',e=>{if(e.target.closest&&e.target.closest('#fsAi')){const a=document.getElementById('askQ');if(a){a.value=inp.value.trim();hide();a.scrollIntoView({block:'center',behavior:'smooth'});a.focus({preventScroll:true})}return}
    if(!form.contains(e.target))hide()});
})();
