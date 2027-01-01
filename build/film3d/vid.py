from playwright.sync_api import sync_playwright
import base64,sys,math,subprocess,os,time
kind,out=sys.argv[1],sys.argv[2];FPS=30;N={'asm':180,'hero':240}[kind]
only=[int(x) for x in sys.argv[3].split(',')] if len(sys.argv)>3 else None
def par(T):
    if kind=='asm':
        on=0 if T<4 else 1 if T>4.35 else (1 if int((T-4)*30)%3!=1 else .35)
        k=min(1,max(0,T/6));e=k*k*(3-2*k)
        sp=max(0,T-4);ang=5.2*(sp-(1-math.exp(-sp*2.2))/2.2)
        return dict(t=(T-.35)*.97,on=on,ang=ang,az=.80-.42*e,el=.17-.03*e,dist=17.3-.5*e)
    a=2*math.pi*T/8
    return dict(t=9,on=1,ang=T*2*math.pi*7/8,az=.46+.27*math.sin(a),el=.135+.02*math.cos(a),dist=16.8)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    g=b.new_page(viewport={'width':1080,'height':1300});g.on('pageerror',lambda e:print('ERR',e))
    g.set_content('<html><body style="margin:0;background:#000">')
    for f in('/home/claude/bestcomp/film.js','ПАПКА/pcfilm.js','ПАПКА/comp.js'):g.add_script_tag(path=f)
    g.evaluate("window.K=mk(1080,1920,{x:0,y:380,w:1080,h:1200})");g.evaluate("K.frame(0,{t:9},{core:0})")
    fr=lambda T:base64.b64decode(g.evaluate("([T,a])=>K.frame(T,a,{core:0}).toDataURL('image/jpeg',.96).split(',')[1]",[T,par(T)]))
    if only:
        for i in only:open(f'ПАПКА/{kind}_{i}.jpg','wb').write(fr(i/FPS))
    else:
        ff=subprocess.Popen(['ffmpeg','-v','error','-y','-f','image2pipe','-framerate','30','-c:v','mjpeg','-i','-','-vf','scale=out_range=tv:out_color_matrix=bt709','-c:v','libx264','-crf','15','-preset','veryfast','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart',out+'.tmp.mp4'],stdin=subprocess.PIPE)
        t0=time.time()
        for i in range(N):
            ff.stdin.write(fr(i/FPS))
            if i%20==0:print(i,round(time.time()-t0),flush=True)
        ff.stdin.close()
        if ff.wait()==0:os.rename(out+'.tmp.mp4',out);print('ГОТОВО',flush=True)
    b.close()
