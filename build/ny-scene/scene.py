import bpy,math,random,sys,json
from mathutils import Vector,noise
from bpy_extras.object_utils import world_to_camera_view
MODE=sys.argv[1]; Q=float(sys.argv[2]); SPP=int(sys.argv[3])
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene;D=bpy.data;C=bpy.context
rnd=random.Random(5)
def mat(name,col=(1,1,1),rough=.7,em=None,es=0,metal=0):
    m=D.materials.new(name);m.use_nodes=True;b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*col,1);b.inputs['Roughness'].default_value=rough;b.inputs['Metallic'].default_value=metal
    if em: b.inputs['Emission Color'].default_value=(*em,1);b.inputs['Emission Strength'].default_value=es
    return m
def snowy(name,base,lo=.35,hi=.6,scale=6,basen=None):
    """материал: снег на поверхностях, глядящих вверх, иначе — основа"""
    m=D.materials.new(name);m.use_nodes=True;N=m.node_tree.nodes;L=m.node_tree.links;b=N['Principled BSDF']
    g=N.new('ShaderNodeNewGeometry');sp=N.new('ShaderNodeSeparateXYZ');L.new(g.outputs['Normal'],sp.inputs[0])
    nz=N.new('ShaderNodeTexNoise');nz.inputs['Scale'].default_value=scale;nz.inputs['Detail'].default_value=4
    ma=N.new('ShaderNodeMath');ma.operation='MULTIPLY_ADD';L.new(nz.outputs[0],ma.inputs[0]);ma.inputs[1].default_value=.7;L.new(sp.outputs[2],ma.inputs[2])
    mr=N.new('ShaderNodeMapRange');L.new(ma.outputs[0],mr.inputs[0]);mr.inputs[1].default_value=lo+.35;mr.inputs[2].default_value=hi+.35
    mx=N.new('ShaderNodeMix');mx.data_type='RGBA';L.new(mr.outputs[0],mx.inputs[0]);mx.inputs[6].default_value=(*base,1);mx.inputs[7].default_value=(.86,.9,.97,1)
    L.new(mx.outputs[2],b.inputs['Base Color']);b.inputs['Roughness'].default_value=.75
    return m
def snowmat():
    m=mat('snow',(.86,.9,.97),.65);N=m.node_tree.nodes;L=m.node_tree.links;b=N['Principled BSDF']
    n1=N.new('ShaderNodeTexNoise');n1.inputs['Scale'].default_value=9;n1.inputs['Detail'].default_value=8
    bp=N.new('ShaderNodeBump');bp.inputs['Strength'].default_value=.22;bp.inputs['Distance'].default_value=.12;L.new(n1.outputs[0],bp.inputs['Height']);L.new(bp.outputs[0],b.inputs['Normal'])
    b.inputs['Subsurface Weight'].default_value=.0
    return m
SN=snowmat();LOG=snowy('log',(.13,.062,.028),.72,.95,3);TRIM=mat('trim',(.5,.42,.32),.6);DARK=mat('dark',(.02,.02,.025),.5)
WARM=(1,.56,.2)
def add(me,name,mats,loc=(0,0,0),smooth=True):
    o=D.objects.new(name,me);S.collection.objects.link(o);o.location=loc
    for m in (mats if isinstance(mats,list) else [mats]): me.materials.append(m)
    if smooth: me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    return o
def mesh(v,f,name): m=D.meshes.new(name);m.from_pydata(v,[],f);m.update();return m
def box(c,s,m,rz=0,bev=0,name='box'):
    x,y,z=[q/2 for q in s];v=[(a*x,b*y,d*z) for a in(-1,1) for b in(-1,1) for d in(-1,1)]
    f=[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)];o=add(mesh(v,f,name),name,m,c,False);o.rotation_euler[2]=rz
    if bev: k=o.modifiers.new('b','BEVEL');k.width=bev;k.segments=4
    return o
def cyl(c,r,h,m,axis='z',n=20):
    bpy.ops.mesh.primitive_cylinder_add(radius=r,depth=h,location=c,vertices=n);o=C.object;o.data.materials.append(m)
    if axis=='x':o.rotation_euler[1]=math.pi/2
    if axis=='y':o.rotation_euler[0]=math.pi/2
    bpy.ops.object.shade_smooth();return o
def ball(c,r,m,seg=12):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r,location=c,segments=seg,ring_count=max(6,seg//2));o=C.object;o.data.materials.append(m);bpy.ops.object.shade_smooth();return o
# ---- земля
def hgt(x,y):
    h=noise.fractal(Vector((x*.09,y*.09,1.3)),1,2,4)*.55+noise.noise(Vector((x*.35,y*.35,4)))*.12
    # протоптанная дорожка к дому
    px=1.2*math.sin(y*.16)+ -.4*(y)*.12; d=abs(x-px); h-=.32*math.exp(-(d/.75)**2)*(1 if y<16 else 0)
    if y>22: h+=(y-22)*.045
    return h
nx,ny=260,220;v=[];X0,X1,Y0,Y1=-34,34,-9,70
for j in range(ny+1):
    t=(j/ny)**1.7;y=Y0+(Y1-Y0)*t
    for i in range(nx+1): x=X0+(X1-X0)*i/nx; v.append((x,y,hgt(x,y)))
f=[(j*(nx+1)+i,j*(nx+1)+i+1,(j+1)*(nx+1)+i+1,(j+1)*(nx+1)+i) for j in range(ny) for i in range(nx)]
add(mesh(v,f,'ground'),'ground',SN)
# ---- горы
MT=snowy('mount',(.05,.06,.09),.30,.50,.5)
def mount(y0,h,seed,sc,xw=110):
    n,m=240,70;v=[]
    for j in range(m+1):
        for i in range(n+1):
            x=-xw+2*xw*i/n;t=j/m;y=y0+t*26
            r=1-abs(2*t-1);r=r**1.05
            q=noise.ridged_multi_fractal(Vector((x*sc,y*sc*.9,seed)),1,2.1,7,1,2)
            v.append((x,y,-1+h*r*(.30+.40*q)+.5*noise.fractal(Vector((x*.4,y*.4,seed)),1,2,4)*r))
    f=[(j*(n+1)+i,j*(n+1)+i+1,(j+1)*(n+1)+i+1,(j+1)*(n+1)+i) for j in range(m) for i in range(n)]
    add(mesh(v,f,'mt'),'mt',MT)
mount(78,19,3.1,.035);mount(66,8.5,8.7,.06)
# ---- ёлки: ярусы лап с провисом, снег сверху
FIR=snowy('fir',(.016,.05,.032),.30,.55,5);FIRX=snowy('firx',(.02,.075,.04),.62,.9,7);BARK=mat('bark',(.05,.03,.02),.9)
def firmesh(h,r,tiers,sp,seed,droop=.32):
    q=random.Random(seed);v=[];f=[]
    for t in range(tiers):
        k=t/(tiers-1);z=h*(.10+.86*k);R=r*(1-k)**.86+.05*r;th=h/tiers*1.75;b=len(v);n=sp*2
        v.append((0,0,z+th*.75));a0=q.random()*6.28
        rings=((.45,.38),(.8,.05),(1,-.18))
        for rr,dz in rings:
            for i in range(n):
                a=a0+2*math.pi*i/n;tip=(1 if i%2==0 else .68)
                if rr<.5: tip=1-(1-tip)*.35
                w=q.uniform(.9,1.1);rad=R*rr*tip*w
                v.append((rad*math.cos(a),rad*math.sin(a),z+th*dz*(1 if i%2==0 else .55)-droop*R*rr*rr*(.55 if i%2 else .75)*q.uniform(.85,1.15)))
        for i in range(n): f.append((b,b+1+i,b+1+(i+1)%n))
        for g in range(2):
            for i in range(n):
                a,c=b+1+g*n+i,b+1+g*n+(i+1)%n;f.append((a,a+n,c+n,c))
    return mesh(v,f,'fir')
def subs(o,l=1):
    m=o.modifiers.new('s','SUBSURF');m.levels=m.render_levels=l
    tx=D.textures.new('t','CLOUDS');tx.noise_scale=.18;d=o.modifiers.new('d','DISPLACE');d.texture=tx;d.strength=.10;d.mid_level=.5
VAR=[firmesh(1,.30,q,s,i) for i,(q,s) in enumerate(((13,9),(14,10),(12,8),(15,9)))]
for m in VAR: m.materials.append(FIR);m.polygons.foreach_set('use_smooth',[True]*len(m.polygons))
bases=[]
for m in VAR:
    o=D.objects.new('b',m);S.collection.objects.link(o);mo=o.modifiers.new('s','SUBSURF');mo.levels=mo.render_levels=1
    tx=D.textures.new('t','CLOUDS');tx.noise_scale=.05;d=o.modifiers.new('d','DISPLACE');d.texture=tx;d.strength=.022
    C.view_layer.update();me=D.meshes.new_from_object(o.evaluated_get(C.evaluated_depsgraph_get()));D.objects.remove(o);bases.append(me)
def fir(x,y,h):
    o=D.objects.new('f',rnd.choice(bases));S.collection.objects.link(o);o.location=(x,y,hgt(x,y)-.05*h);o.scale=(h*rnd.uniform(.9,1.15),h*rnd.uniform(.9,1.15),h);o.rotation_euler=(0,0,rnd.random()*6.28)
P=MODE=='m'
def lane(x,y): return False
for _ in range(330):
    y=rnd.uniform(20,60);x=rnd.uniform(-1,1)*(y*.95+6)
    if y<30 and abs(x)<6: continue
    fir(x,y,rnd.uniform(2.6,5.4))
if P: near=((-4.9,13,5.2),(5.3,14.5,5.6),(-6.8,17,6),(7.5,18.5,6),(3.4,19,4.4),(-2.4,20,4.2))
else: near=((-13.4,10.5,6.2),(-15.8,14,7),(-4.6,17.5,4.6),(-2.7,20.5,4),(4.2,18.6,4.4),(13.7,12,6.4),(15.6,15.5,7),(11.8,17,5.6),(6.4,21,5),(-7.4,20,5.2))
for a in near: fir(*a)
# ---- домик
LIGHTS=[]   # огоньки для мерцания на странице: точка, цвет, группа
COL=[(1,.22,.12),(1,.62,.16),(.25,.6,1),(.3,1,.45)]
BM=[mat('bulb%d'%i,c,.4,c,11) for i,c in enumerate(COL)];GOLD=mat('gold',(1,.6,.2),.4,(1,.55,.18),9)
def bulb(p,i=None,r=.055):
    m=GOLD if i is None else BM[i%4];ball(p,r,m,8);LIGHTS.append((tuple(p),i if i is None else i%4))
def pt(p,e,col=WARM,r=.25):
    l=D.lights.new('l','POINT');l.energy=e;l.color=col;l.shadow_soft_size=r;o=D.objects.new('l',l);S.collection.objects.link(o);o.location=p
SMOKE=[]
def house(cx,cy,rz,sc=1):
    root=D.objects.new('house',None);S.collection.objects.link(root);before=set(D.objects)
    W,Dp,H=4.6,3.8,2.35;RH=1.95;ov=.55
    z0=0
    for k in range(9):   # брёвна
        z=z0+.13+k*.265
        cyl((0,-Dp/2,z),.15,W+.5,LOG,'x');cyl((0,Dp/2,z),.15,W+.5,LOG,'x')
        cyl((-W/2,0,z+.02),.15,Dp+.5,LOG,'y');cyl((W/2,0,z+.02),.15,Dp+.5,LOG,'y')
    box((0,0,H/2),(W-.1,Dp-.1,H),DARK)
    # фронтон (щипец смотрит на зрителя, вдоль -y)
    for s in(-1,1):
        y=s*Dp/2;me=mesh([(-W/2-.1,y-.08,H),(W/2+.1,y-.08,H),(0,y-.08,H+RH),(-W/2-.1,y+.08,H),(W/2+.1,y+.08,H),(0,y+.08,H+RH)],[(0,1,2),(3,5,4),(0,3,4,1),(1,4,5,2),(2,5,3,0)],'gab');add(me,'gab',LOG,smooth=False)
    a=math.atan2(RH,W/2);Ls=math.hypot(RH,W/2)+ov
    for s in(-1,1):
        cxr=s*(W/4+ov*.5*math.cos(a));cz=H+RH/2-ov*.5*math.sin(a)
        o=box((cxr,0,cz+.1),(Ls,Dp+2*ov,.12),TRIM);o.rotation_euler[1]=s*a
        n=36;m=26;v=[];
        for j in range(m+1):
            for i in range(n+1):
                u=i/n;w=j/m;e=min(u,1-u)*n/36*Ls;ew=min(w,1-w)*(Dp+2*ov);ed=min(1,min(1-u+0,1)*Ls/.28,ew/.28);ed=max(0,ed)
                th=.10+.30*math.sqrt(max(0,1-(1-ed)**2))+.05*noise.noise(Vector((u*4,w*5,s*3)))
                sag=.14*max(0,(u-.93)/.07)**2+(.05*noise.noise(Vector((w*9,s,2))) if u>.97 else 0)
                v.append(((u-.5)*(Ls+.16)+.05,(w-.5)*(Dp+2*ov+.14),th-sag))
        f=[(j*(n+1)+i,j*(n+1)+i+1,(j+1)*(n+1)+i+1,(j+1)*(n+1)+i) for j in range(m) for i in range(n)]
        sn=add(mesh(v,f,'rs'),'rs',SN,(cxr,0,cz+.1));sn.rotation_euler[1]=s*a
        if s<0: sn.scale[0]=-1;sn.rotation_euler[1]=-a
        so=sn.modifiers.new('so','SOLIDIFY');so.thickness=.12;so.offset=-1
    o=cyl((0,0,H+RH+.25),.2,Dp+2*ov+.1,SN,'y');o.scale[0]=1.3
    # окна
    GL=mat('glass',(1,.6,.25),.4,(1,.50,.16),2.6)
    def win(x,z,w,h,y=-Dp/2-.17,sill=True):
        box((x,y,z),(w,.05,h),GL)
        for q in((x,z+h/2,w+.2,.1),(x,z-h/2,w+.2,.1)): box((q[0],y-.05,q[1]),(q[2],.12,q[3]),TRIM)
        for xx in(x-w/2,x+w/2): box((xx,y-.05,z),(.1,.12,h+.1),TRIM)
        box((x,y-.04,z),(.055,.07,h),TRIM);box((x,y-.04,z+h*.12),(w,.07,.055),TRIM)
        o=box((x,y-.12,z-h/2+.11),(w+.3,.26,.13),SN,bev=.06)
        wx=x+cx
    win(-1.35,1.32,.95,1.05);win(1.4,1.32,.95,1.05);win(0,H+.72,.62,.66)
    box((0,-Dp/2-.17,.92),(.86,.1,1.8),mat('door',(.20,.035,.02),.5));box((0,-Dp/2-.2,1.86),(1.1,.14,.12),TRIM)
    for xx in(-.5,.5): box((xx,-Dp/2-.2,.92),(.1,.14,1.85),TRIM)
    bpy.ops.mesh.primitive_torus_add(location=(0,-Dp/2-.27,1.28),rotation=(math.pi/2,0,0),major_radius=.24,minor_radius=.075);w=C.object;w.data.materials.append(FIRX);tx=D.textures.new('tw','CLOUDS');tx.noise_scale=.05;dd=w.modifiers.new('d','DISPLACE');dd.texture=tx;dd.strength=.07
    box((0,-Dp/2-.55,.06),(1.6,.9,.2),SN,bev=.08)
    # боковое окно
    for sx in(-1,1):
        o=box((sx*(W/2+.17),-.2,1.32),(.05,1.0,1.0),GL)
        for yy in(-.72,.32): box((sx*(W/2+.2),yy,1.32),(.12,.1,1.15),TRIM)
        for zz in(.8,1.84): box((sx*(W/2+.2),-.2,zz),(.12,1.15,.1),TRIM)
        box((sx*(W/2+.2),-.2,1.32),(.07,.055,1),TRIM)
    # труба
    BR=snowy('brick',(.16,.05,.035),.8,.95,9);box((1.15,.7,H+RH+.05),(.62,.62,1.5),BR);box((1.15,.7,H+RH+.86),(.78,.78,.2),SN,bev=.09)
    LOC=[]
    # гирлянда по скатам
    for s in(-1,1):
        for i in range(15):
            u=i/14;x=s*u*(W/2+ov*.86);z=H+RH-u*(W/2+ov*.86)*math.tan(a)+.02-.055*abs(math.sin(i*math.pi/2));LOC.append((x,-Dp/2-ov-.08,z))
    for i in range(9): LOC.append((-W/2-.1+i*(W+.2)/8,-Dp/2-.26,H-.02-.08*(i%2)))
    ob=[o for o in D.objects if o not in before]
    for o in ob: 
        if o.parent is None and o is not root: o.parent=root
    root.location=(cx,cy,hgt(cx,cy)-.12);root.rotation_euler[2]=rz;root.scale=(sc,)*3;C.view_layer.update()
    for i,p in enumerate(LOC): bulb(root.matrix_world@Vector(p),None if i<30 else i,.05*sc)
    for x in(-1.35,1.4): pt(root.matrix_world@Vector((x,-Dp/2-.75,1.2)),24*sc*sc)
    pt(root.matrix_world@Vector((0,-Dp/2-.9,1.9)),15*sc*sc)
    for sx in(-1,1): pt(root.matrix_world@Vector((sx*(W/2+.8),-.2,1.2)),16*sc*sc)
    SMOKE.append(tuple(root.matrix_world@Vector((1.15,.7,H+RH+1.0))))
    return root
# ---- большая ёлка с огнями
def xmas(x,y,h):
    r=h*.36;me=firmesh(h,r,17,13,77,.30);o=add(me,'x',FIRX,(x,y,hgt(x,y)+.1));subs(o,2);cyl((x,y,hgt(x,y)+.2),.16,1.2,BARK)
    q=random.Random(3);n=150;zb=hgt(x,y)+.1
    for i in range(n):
        k=(i+.5)/n;zz=h*(.09+.86*k);R=r*(1-k)**.86*.97+.04;a=i*2.39996+q.uniform(-.2,.2)
        if math.sin(a)>.45: continue
        bulb((x+R*math.cos(a),y+R*math.sin(a),zb+zz-.26*R+.05),i if i%3 else None,.062)
    OR=[mat('or%d'%i,c,.18,metal=.85) for i,c in enumerate(((.8,.03,.02),(.95,.55,.1),(.75,.78,.85)))]
    for i in range(64):
        k=(i+.5)/64;zz=h*(.08+.8*k);R=r*(1-k)**.86*.9+.03;a=i*2.39996*1.7
        if math.sin(a)<.4: ball((x+R*math.cos(a),y+R*math.sin(a),zb+zz-.3*R-.08),q.uniform(.09,.13),OR[i%3],16)
    sv=[];SR=.36
    for i in range(10):
        a=math.pi/2+i*math.pi/5;R=SR if i%2==0 else SR*.42;sv.append((R*math.cos(a),0,R*math.sin(a)))
    sv+=[(0,-.12,0),(0,.12,0)];sf=[(i,(i+1)%10,10) for i in range(10)]+[((i+1)%10,i,11) for i in range(10)]
    add(mesh(sv,sf,'star'),'star',mat('st',(1,.75,.3),.3,(1,.66,.2),6),(x,y,zb+h*1.0+.16),False)
    LIGHTS.append(((x,y,zb+h+.16),'star'))
    pt((x-.2,y-r*1.25,zb+h*.32),62,(1,.6,.26),.6);pt((x+r,y-r*.9,zb+h*.2),26,(1,.45,.3),.5);pt((x-r,y-r*.8,zb+h*.55),22,(1,.7,.35),.5)
    GB=[((.55,.03,.03),(.95,.7,.3)),((.05,.16,.32),(.9,.9,.95)),((.62,.42,.1),(.6,.03,.03)),((.06,.25,.12),(.95,.7,.3))]
    for i,(dx,dy,s) in enumerate(((-1.35,-1.75,.62),(-.62,-2.2,.46),(.35,-2.15,.7),(1.2,-1.75,.5),(1.75,-1.2,.42))):
        s*=h/6;gx,gy=x+dx*h/6,y+dy*h/6;z=hgt(gx,gy)+s*.4;a,b=GB[i%4];rz=rnd.uniform(-.5,.5);box((gx,gy,z),(s,s,s*.85),mat('g',a,.45),rz,.02);rb=mat('rb',b,.3)
        box((gx,gy,z),(s*1.02,s*.16,s*.87),rb,rz);box((gx,gy,z),(s*.16,s*1.02,s*.87),rb,rz)
        for t in(-1,1):
            bpy.ops.mesh.primitive_torus_add(location=(gx+t*s*.13*math.cos(rz),gy+t*s*.13*math.sin(rz),z+s*.5),rotation=(math.pi/2,t*.5,rz),major_radius=s*.12,minor_radius=s*.035);C.object.data.materials.append(rb)
LAMPS=[]
def lamp(x,y,h=3.1):
    z=hgt(x,y);cyl((x,y,z+h/2),.05,h,DARK);cyl((x,y,z+.15),.11,.4,DARK);box((x,y,z+h+.24),(.26,.26,.4),mat('lg',(1,.7,.35),.4,(1,.6,.24),6));
    for a in(-1,1):
        for b in(-1,1): box((x+a*.14,y+b*.14,z+h+.24),(.03,.03,.44),DARK)
    o=box((x,y,z+h+.52),(.46,.46,.14),SN,bev=.06);pt((x,y-.28,z+h+.1),64,WARM,.2);LAMPS.append((x,y,z+h+.24))
def snowman(x,y,s=1):
    z=hgt(x,y);ball((x,y,z+.42*s),.52*s,SN,28);ball((x,y,z+1.08*s),.37*s,SN,28);ball((x,y,z+1.6*s),.26*s,SN,28)
    bpy.ops.mesh.primitive_cone_add(radius1=.05*s,depth=.34*s,location=(x,y-.36*s,z+1.6*s),rotation=(math.pi/2,0,0));C.object.data.materials.append(mat('car',(.9,.25,.03),.5))
    for a in(-.09,.09): ball((x+a*s,y-.235*s,z+1.68*s),.032*s,DARK)
    for q in(1.0,1.18): ball((x,y-.365*s,z+q*s),.036*s,DARK)
    cyl((x,y,z+1.83*s),.3*s,.035*s,DARK);cyl((x,y,z+1.99*s),.19*s,.3*s,DARK);RD=mat('sc',(.6,.03,.02),.8)
    bpy.ops.mesh.primitive_torus_add(location=(x,y,z+1.38*s),major_radius=.25*s,minor_radius=.075*s);C.object.data.materials.append(RD);box((x+.17*s,y-.3*s,z+1.12*s),(.13*s,.06*s,.5*s),RD)
def fence(x0,y0,x1,y1,n):
    for i in range(n+1):
        x=x0+(x1-x0)*i/n;y=y0+(y1-y0)*i/n;z=hgt(x,y);box((x,y,z+.38),(.13,.13,.95),LOG);box((x,y,z+.9),(.2,.2,.12),SN,bev=.05)
    L=math.hypot(x1-x0,y1-y0);a=math.atan2(y1-y0,x1-x0);xm,ym=(x0+x1)/2,(y0+y1)/2;z=hgt(xm,ym)
    for h in(.32,.64): box((xm,ym,z+h),(L,.06,.1),LOG,a);box((xm,ym,z+h+.075),(L,.1,.06),SN,a,.02)
if P:
    house(-2.15,11.8,.32,.92);xmas(2.35,9.6,5.2);lamp(-.35,8.6,2.6);snowman(-2.6,7.3,.72)
    house(6.2,27,-.3,.9);house(-7.5,30,.3,.85)
else:
    house(-9.5,9.6,.46,1.1);xmas(8.6,8.4,6.3);lamp(-5.6,6.9,3);snowman(-6.9,4.9,.86);house(17.5,19.5,-.55,1.0);house(-1.6,30,.15,.95);house(3.6,34,-.2,.9)
    fence(-13.5,5.4,-10.6,4.9,3);fence(11.2,4.6,14.4,5.2,3);lamp(5.0,13.5,2.9)
# ---- небо
w=D.worlds.new('w');S.world=w;w.use_nodes=True;N=w.node_tree.nodes;L=w.node_tree.links;bg=N['Background']
tc=N.new('ShaderNodeTexCoord');sp=N.new('ShaderNodeSeparateXYZ');L.new(tc.outputs['Generated'],sp.inputs[0]);cr=N.new('ShaderNodeValToRGB');L.new(sp.outputs[2],cr.inputs[0])
e=cr.color_ramp.elements;e[0].position=0;e[0].color=(.075,.115,.24,1);e[1].position=.55;e[1].color=(.008,.014,.045,1);q=e.new(.14);q.color=(.04,.07,.17,1)
L.new(cr.outputs[0],bg.inputs[0]);bg.inputs[1].default_value=.8
sun=D.lights.new('moon','SUN');sun.energy=.62;sun.color=(.55,.7,1);sun.angle=.05;so=D.objects.new('moon',sun);S.collection.objects.link(so);so.rotation_euler=(math.radians(48),0,math.radians(-38))
# ---- камера
cd=D.cameras.new('c');cam=D.objects.new('c',cd);S.collection.objects.link(cam);S.camera=cam
if P: cam.location=(0,-7.5,3.1);cd.lens=36;cd.sensor_fit='VERTICAL';cd.sensor_height=36;tgt=Vector((0,12,6.6));S.render.resolution_x,S.render.resolution_y=900,1600
else: cam.location=(0,-8.2,3.2);cd.lens=27;tgt=Vector((0,12,4.75));S.render.resolution_x,S.render.resolution_y=1920,1080
cam.rotation_euler=(tgt-cam.location).to_track_quat('-Z','Y').to_euler();cd.dof.use_dof=False
S.render.resolution_percentage=int(Q*100);C.view_layer.update()
pr=lambda p:[round(c,4) for c in ((lambda u:(u.x,1-u.y))(world_to_camera_view(S,cam,Vector(p))))]
json.dump({'l':[[*pr(p),g] for p,g in LIGHTS],'smoke':[pr(p) for p in SMOKE],'lamp':[pr(p) for p in LAMPS]},open(f'/tmp/bl/{MODE}.json','w'))
S.render.engine='CYCLES';c=S.cycles;c.samples=SPP;c.use_denoising=True;c.denoiser='OPENIMAGEDENOISE';c.max_bounces=5;c.diffuse_bounces=3;c.glossy_bounces=2;c.sample_clamp_indirect=4;c.use_adaptive_sampling=True;c.adaptive_threshold=.03;c.use_light_tree=True
S.view_layers[0].use_pass_z=True
S.view_settings.view_transform='Raw';S.render.image_settings.file_format='OPEN_EXR_MULTILAYER' if False else 'OPEN_EXR';S.render.image_settings.color_mode='RGBA';S.render.film_transparent=True
S.render.threads_mode='FIXED';S.render.threads=2
S.render.filepath=f'/tmp/bl/{MODE}.exr';bpy.ops.render.render(write_still=True);print('DONE',len(LIGHTS))
