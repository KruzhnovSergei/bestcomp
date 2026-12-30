/* Bestcomp — РУС / КЫР. Выбор хранится в браузере (bc_lang). Перевод лежит в kg.js и грузится, только если выбран кыргызский.
   Полностью переведены главная и рассрочка; на остальных страницах — окна заказа и «Отправить другу». Для Google страницы остаются русскими. */
(function(){
  var L='ru';try{L=localStorage.getItem('bc_lang')==='ky'?'ky':'ru'}catch(e){}
  window.BC_LANG=L;var d=document,h=d.documentElement;
  if(L==='ky'){var full=/^\/(index\.html|rassrochka\.html)?$/.test(location.pathname),s=d.createElement('script');window.BC_KY_FULL=full;s.src='/kg.js?v=1';
    if(full){h.lang='ky';h.classList.add('ky-w');var st=d.createElement('style');st.textContent='.ky-w body{visibility:hidden}';d.head.appendChild(st);var go=function(){h.classList.remove('ky-w')};setTimeout(go,2000);s.onerror=go}
    d.head.appendChild(s)}
  var css=d.createElement('style');css.textContent='.lang{display:inline-flex;align-items:center;justify-content:center;flex:none;min-height:44px;min-width:44px;box-sizing:border-box;padding:0 6px;border:1.5px solid var(--line,#59606d);border-radius:var(--r,10px);background:var(--bar,transparent);color:inherit;font:700 13px/1 "Exo 2",Manrope,system-ui,sans-serif;cursor:pointer;white-space:nowrap}.lang .on{display:none}.lang:hover{border-color:var(--a2,#ffc400)}.lang:focus-visible{outline:2px solid var(--a2,#ffc400);outline-offset:2px}@media(min-width:1101px){.top .wrap:has(>.lang){column-gap:12px}.top .wrap:has(>.lang) .nav{column-gap:14px}}@media(max-width:400px){.top .m-btn{padding:0 9px!important;gap:6px!important}}@media(max-width:384px){.top .m-btn span{display:none}.top .m-btn{width:44px;padding:0!important;justify-content:center}}';d.head.appendChild(css);
  function ready(){var B=d.querySelectorAll('.lang');for(var i=0;i<B.length;i++){var S=B[i].querySelectorAll('span');S[0].className=L==='ru'?'on':'';S[1].className=L==='ky'?'on':'';B[i].setAttribute('aria-label',L==='ky'?'Переключить на русский':'Кыргызчага которуу');B[i].title=L==='ky'?'Русский язык':'Кыргыз тили'}}
  d.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('.lang');if(!b)return;try{localStorage.setItem('bc_lang',L==='ky'?'ru':'ky')}catch(x){return}location.reload()});
  d.readyState==='loading'?d.addEventListener('DOMContentLoaded',ready):ready();
})();
