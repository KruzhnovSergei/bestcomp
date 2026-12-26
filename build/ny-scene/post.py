import os;os.environ['OPENCV_IO_ENABLE_OPENEXR']='1'
import cv2,numpy as np,sys,json
M=sys.argv[1];EX=float(sys.argv[2]) if len(sys.argv)>2 else 1.0
import OpenEXR
ch=OpenEXR.File(f'/tmp/bl/{M}.exr').channels()
q=ch['RGBA'].pixels if 'RGBA' in ch else np.stack([ch[c].pixels for c in 'RGBA'],-1)
im=q[...,[2,1,0,3]].astype(np.float32).copy()
H,W=im.shape[:2];a=im[...,3:4];rgb=im[...,:3]   # BGR
k=W/1920 if M=='d' else W/900
y=np.linspace(0,1,H,dtype=np.float32)[:,None];x=np.linspace(0,1,W,dtype=np.float32)[None,:]
def ramp(pts):
    p=[q[0] for q in pts];return np.stack([np.interp(y[:,0],p,[q[1][2-c] for q in pts]) for c in range(3)],-1)[:,None,:].astype(np.float32)
sky=ramp([(0,(.004,.007,.018)),(.25,(.009,.016,.040)),(.45,(.024,.040,.088)),(.62,(.080,.095,.155)),(.72,(.155,.135,.165))])*np.ones((1,W,1),np.float32)
glow=np.exp(-(((x-.5)/.42)**2+((y-.66)/.14)**2))[...,None];sky+=glow*np.array([.05,.075,.12],np.float32)
r=np.random.default_rng(4);st=np.zeros((H,W),np.float32)
for i in range(230 if M=='d' else 170):
    u,v=r.random()*W,r.random()**1.4*H*.6;b=r.random()**4*1.6+.08;cv2.circle(st,(int(u*8),int(v*8)),max(3,int(8*k*(.3+.62*b))),float(b),-1,cv2.LINE_AA,3)
st=cv2.GaussianBlur(st,(0,0),.55*k)+cv2.GaussianBlur(st,(0,0),3*k)*.9
sky+=st[...,None]*np.array([1,.93,.85],np.float32)*.55*(1-np.clip((y-.35)/.25,0,1))[...,None]
f=rgb+sky*(1-a)
# дымка у подножия гор
mist=np.exp(-((y-(.665 if M=='d' else .70))/.055)**2)[...,None]*np.array([.17,.115,.085],np.float32)*.42
f=f+mist*(1-np.clip(f.max(-1,keepdims=True)*2.2,0,1))
f*=EX
lum=f.max(-1,keepdims=True);f*=np.interp(lum,[0,.12,.5,1.2,4],[.62,.66,.86,1.05,1.12]).astype(np.float32)
# свечение тёплых огней
br=np.maximum(f-1.05,0);br=np.minimum(br,9)
q=cv2.resize(br,(W//2,H//2),interpolation=cv2.INTER_AREA);bl=sum(w*cv2.GaussianBlur(q,(0,0),s*k/2) for s,w in((4,.32),(14,.20),(44,.16),(120,.10)))
f+=cv2.resize(bl,(W,H))
# тонкарта (ACES, мягкая) и лёгкая виньетка
c=f*.92;t=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);t=np.clip(t,0,1)
g=t@np.array([.114,.587,.299],np.float32);t=g[...,None]+(t-g[...,None])*1.08
v=1-.30*np.clip((((x-.5)*1.25)**2+((y-.55)*1.1)**2)*1.35,0,1)[...,None];t=np.clip(t*v,0,1)
s=np.where(t<=.0031308,12.92*t,1.055*np.power(np.maximum(t,1e-6),1/2.4)-.055)
n=r.normal(0,.0045,(H,W,1)).astype(np.float32);o=(np.clip(s+n,0,1)*255+.5).astype(np.uint8)
cv2.imwrite(f'/tmp/bl/{M}.png',o)
