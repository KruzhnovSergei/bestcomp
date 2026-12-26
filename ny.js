/* Новый год: живой снег, мерцание гирлянд и дым из трубы на фоне «Новый год».
   Подключается только пока включена тема (загрузчик BC_NY в <head>). Точки огней сняты с 3D-сцены: bg/ny-d.json, bg/ny-m.json.
   Кнопка «Снег» в панели «Стиль и фон» запоминает выбор (bc_snow). */
(function(){
  if(!window.BC_NY)return;
  var H=document.documentElement,L={get:function(k){try{return localStorage.getItem(k)}catch(e){return null}},set:function(k,v){try{localStorage.setItem(k,v)}catch(e){}}};
  var calm=matchMedia('(prefers-reduced-motion:reduce)').matches;   // система просит меньше движения — снег реже и медленнее
  var cv=document.createElement('canvas'),fr=document.createElement('canvas'),c=cv.getContext('2d'),g=fr.getContext('2d');
  cv.className='ny-cv';fr.className='ny-fr';cv.setAttribute('aria-hidden','true');fr.setAttribute('aria-hidden','true');
  var W,Hh,K,mob,S={},pts=null,T0=performance.now(),last=0,F=[],N=[],snow=L.get('bc_snow')!=='0',raf=0,wind=0;
  function spr(r,stops){var s=document.createElement('canvas');s.width=s.height=r*2;var x=s.getContext('2d'),q=x.createRadialGradient(r,r,0,r,r,r);stops.forEach(function(a){q.addColorStop(a[0],a[1])});x.fillStyle=q;x.fillRect(0,0,r*2,r*2);return s}
  var light=/^(light|sand)$/.test(H.dataset.theme||'');
  var FL=[spr(16,[[0,'rgba(255,255,255,1)'],[.45,'rgba(255,255,255,.85)'],[1,'rgba(255,255,255,0)']]),spr(32,[[0,'rgba(255,255,255,.75)'],[.6,'rgba(255,255,255,.42)'],[1,'rgba(255,255,255,0)']])];
  // снежинка с лучами — для ближнего слоя
  var ST=(function(){var s=document.createElement('canvas');s.width=s.height=48;var x=s.getContext('2d');x.translate(24,24);x.strokeStyle='#fff';x.lineWidth=2.4;x.lineCap='round';for(var i=0;i<6;i++){x.rotate(Math.PI/3);x.beginPath();x.moveTo(0,0);x.lineTo(0,-19);x.moveTo(0,-11);x.lineTo(-5,-16);x.moveTo(0,-11);x.lineTo(5,-16);x.stroke()}return s})();
  var GL=['255,70,45','255,190,80','90,160,255','90,255,130'].map(function(k){return spr(32,[[0,'rgba('+k+',1)'],[.18,'rgba('+k+',.55)'],[.5,'rgba('+k+',.14)'],[1,'rgba('+k+',0)']])});
  var WM=spr(64,[[0,'rgba(255,190,95,.8)'],[.3,'rgba(255,170,70,.3)'],[1,'rgba(255,150,50,0)']]),SM=spr(64,[[0,'rgba(190,200,225,.5)'],[.5,'rgba(180,190,215,.2)'],[1,'rgba(180,190,215,0)']]);
  function mk(z,any){return{z:z,x:Math.random()*W,y:any?Math.random()*Hh:-20,r:(z<.35?1.1+Math.random()*1.1:z<.8?2+Math.random()*1.8:4+Math.random()*4),v:(z<.35?16:z<.8?34:58)*(.8+Math.random()*.5),p:Math.random()*6.28,s:.4+Math.random()*.8,a:z<.35?.6:z<.8?.9:.5,k:z>.35&&z<.8&&Math.random()<.22,o:Math.random()*6.28}}
  function size(){W=innerWidth;Hh=innerHeight;mob=W/Hh<.8;K=Math.min(devicePixelRatio||1,1.5);[cv,fr].forEach(function(e){e.width=W*K;e.height=Hh*K});c.setTransform(K,0,0,K,0,0);g.setTransform(K,0,0,K,0,0);
    var n=Math.round(Math.min(150,W*Hh/9500))*(calm?.5:1);F=[];for(var i=0;i<n;i++)F.push(mk(i<n*.5?.2:i<n*.92?.6:1,true));N=[];var m=(mob?3:7)*(calm?.5:1);for(i=0;i<m;i++)N.push(mk(.6,true));
    var key=mob?'m':'d';if(S[key])pts=S[key];else fetch('/bg/ny-'+key+'.json?v=1').then(function(r){return r.json()}).then(function(j){S[key]=j;if((mob?'m':'d')===key)pts=j}).catch(function(){})}
  // точка картинки → точка экрана: фон стоит как background: 50% 100% / cover
  function map(){var iw=mob?900:1920,ih=mob?1600:1080,k=Math.max(W/iw,Hh/ih);return{k:k,w:iw*k,h:ih*k,x:(W-iw*k)/2,y:Hh-ih*k}}
  function flake(x,f,t,dt){var sp=calm?.55:1;f.y+=f.v*dt*sp;f.x+=(Math.sin(t*f.s+f.p)*(6+f.z*12)+wind*(.4+f.z))*dt*sp;if(f.y>Hh+12){var q=mk(f.z,false);for(var k in q)f[k]=q[k]}if(f.x>W+20)f.x=-18;else if(f.x<-20)f.x=W+18;
    x.globalAlpha=f.a;if(f.k){var r=f.r*2.6;x.save();x.translate(f.x,f.y);x.rotate(f.o+t*.35*f.s);x.drawImage(ST,-r,-r,r*2,r*2);x.restore()}else{var R=f.r*1.5;x.drawImage(FL[f.z>.9?1:0],f.x-R,f.y-R,R*2,R*2)}}
  function draw(now){raf=requestAnimationFrame(draw);if(now-last<30)return;var dt=Math.min(.06,(now-last)/1000),t=(now-T0)/1000;last=now;c.clearRect(0,0,W,Hh);g.clearRect(0,0,W,Hh);
    wind=9+Math.sin(t*.13)*9+Math.sin(t*.37)*4;
    if(H.dataset.bg==='ny'&&pts){var m=map(),u=m.w/(mob?900:1920);
      c.globalCompositeOperation='lighter';
      pts.l.forEach(function(p,i){var x=m.x+p[0]*m.w,y=m.y+p[1]*m.h;if(x<-30||x>W+30||y<-30||y>Hh+30)return;var st=p[2]==='star',w=Math.sin(t*(calm?.5:1)*(1.1+(i%7)*.23)+i*1.9);c.globalAlpha=Math.max(0,st?.55+.25*w:.16+.6*Math.max(0,w));var r=(st?64:p[2]===null?15:19)*u*(mob?1.1:1);c.drawImage(st?WM:GL[p[2]===null?1:p[2]],x-r,y-r,r*2,r*2)});
      pts.lamp.forEach(function(p,i){var r=95*u,f=.34+.05*Math.sin(t*2.3+i*2)+.03*Math.sin(t*7.1+i);c.globalAlpha=f;c.drawImage(WM,m.x+p[0]*m.w-r,m.y+p[1]*m.h-r,r*2,r*2)});
      c.globalCompositeOperation='source-over';
      pts.smoke.slice(0,1).forEach(function(p){for(var i=0;i<9;i++){var q=((t*.07+i/9)%1),r=(12+q*58)*u;c.globalAlpha=.5*Math.sin(Math.PI*Math.min(1,q*1.05))*(1-q*.4);c.drawImage(SM,m.x+p[0]*m.w+(q*q*70+Math.sin(t*.5+i*2)*5*q+wind*q*1.5)*u-r,m.y+p[1]*m.h-q*210*u-r,r*2,r*2)}})}
    if(snow){F.forEach(function(f){flake(c,f,t,dt)});N.forEach(function(f){flake(g,f,t,dt)})}
    c.globalAlpha=g.globalAlpha=1}
  function run(){cancelAnimationFrame(raf);if(!document.hidden){last=performance.now();raf=requestAnimationFrame(draw)}}
  function boot(){var D=document.querySelector('.decor');(D||document.body).appendChild(cv);document.body.appendChild(fr);size();run();
    var tm;addEventListener('resize',function(){if(innerWidth===W&&Math.abs(innerHeight-Hh)<140)return;clearTimeout(tm);tm=setTimeout(size,160)});document.addEventListener('visibilitychange',run);
    var b=document.getElementById('nySnow');if(b){b.hidden=false;var pr=function(){b.setAttribute('aria-pressed',snow)};pr();b.onclick=function(){snow=!snow;L.set('bc_snow',snow?'1':'0');pr()}}}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
