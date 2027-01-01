// сцена: фон Bestcomp + кино-модель + свечение
window.mk=(W,H,box)=>{const e=document.createElement('div');e.style.cssText=`position:fixed;left:0;top:0;width:${box.w}px;height:${box.h}px`;document.body.append(e);const o=PCF.mount(e,{still:true,dpr:1});o.R.setPixelRatio(1);
 const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d',{willReadFrequently:false}),g=document.createElement('canvas');g.width=box.w;g.height=box.h;const gx=g.getContext('2d');
 return {o,c,frame(t,p,bg){const kick=Math.exp(-((t%2)/2)*5);if(bg)BC_CORE.draw(x,W,H,t,bg);else x.clearRect(0,0,W,H);
  p.kick=kick;o.film(p.t,{...p,glow:true});gx.globalCompositeOperation='copy';gx.drawImage(o.R.domElement,0,0,box.w,box.h);
  // ореол за компьютером
  x.globalCompositeOperation='lighter';for(const [b,a] of [[70,.5],[28,.4]]){x.filter=`blur(${b}px)`;x.globalAlpha=a;x.drawImage(g,box.x,box.y)}x.filter='none';x.globalAlpha=1;x.globalCompositeOperation='source-over';
  o.film(p.t,{...p,glow:false});x.drawImage(o.R.domElement,box.x,box.y,box.w,box.h);
  x.globalCompositeOperation='screen';for(const [b,a] of [[5,.5],[16,.5],[48,.45]]){x.filter=`blur(${b}px)`;x.globalAlpha=a;x.drawImage(g,box.x,box.y)}x.filter='none';x.globalAlpha=1;x.globalCompositeOperation='source-over';return c}}};
