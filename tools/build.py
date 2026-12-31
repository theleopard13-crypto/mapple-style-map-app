import os
import sys,glob,json,time,collections as C,numpy as np,shapely,pyarrow as pa,pyarrow.parquet as pq,pyarrow.compute as pc
from shapely.geometry import shape,box
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components as cc
from ov import CITY
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','data','');t0=time.time();log=lambda *a:print(who,round(time.time()-t0),*a,flush=True)
who=sys.argv[1]
AB='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
def enc(vals):
    o=[]
    for v in vals:
        v=v*2 if v>=0 else -v*2-1
        while v>=32: o.append(AB[(v&31)|32]);v>>=5
        o.append(AB[v])
    return ''.join(o)
CL={'motorway':0,'trunk':1,'primary':2,'secondary':3,'tertiary':4,'residential':5,'unclassified':5,'living_street':5,'pedestrian':5}
def load(city):
    T=[]
    for f in sorted(glob.glob('ex/j/roads?.parquet' if city=='jaipur' else 'ex/roads?.parquet')):
        t=pq.read_table(f);t=t.filter(pc.equal(t['subtype'],'road'))
        t=t.filter(t['cty'] if city else t['nat'])
        t=t.filter(pc.is_in(t['class'],pa.array(list(CL)[:4] if not city else list(CL))));T.append(t)
    t=pa.concat_tables(T,promote_options='default')
    if city:
        g=shapely.from_wkb(t['geometry'].to_numpy());t=t.filter(pa.array(shapely.intersects_xy(box(*CITY[city]),0,0)|shapely.intersects(g,box(*CITY[city]))))
    return t
def access(l):
    ow=0;nomc=0;no=0
    for a in l or ():
        if a['access_type']!='denied': continue
        b=a['between']
        if b and b[1]-b[0]<.5: continue
        w=a['when'] or {};m=w.get('mode');h=w.get('heading')
        if w.get('during') or w.get('vehicle'): continue
        if h and (not m or 'motor_vehicle' in m or 'car' in m): ow=1 if h=='backward' else 2
        elif not h and not m and not w.get('recognized') and not w.get('using'): no=1
        elif not h and m and ('motor_vehicle' in m or 'car' in m): no=1
        elif not h and m and 'motorcycle' in m: nomc=1
    return ow,nomc,no
def name(p,r,city):
    ref=None
    for x in r or ():
        if x.get('ref') and x.get('network'):
            n=x['network']
            if n.startswith('IN:NH') or n.startswith('IN:NE') : ref=('NE ' if 'NE' in n[3:6] else 'NH ')+x['ref'].replace('NH','').replace('NE','').strip(' -');break
            if n.startswith('IN:SH') and not ref: ref='SH '+x['ref'].replace('SH','').strip(' -')
    p=(p or '').strip()
    if city: return p or ref or ''
    return ref or p
def graph(t,city,tol):
    geo=shapely.from_wkb(t['geometry'].to_numpy());n=len(geo)
    cl=np.array([CL[c] for c in t['class'].to_pylist()],np.int8);lk=np.array([s=='link' for s in t['subclass'].to_pylist()])
    acc=[access(x) for x in t['access_restrictions'].to_pylist()]
    nm=[name(p,r,city) for p,r in zip(pc.struct_field(t['names'],'primary').to_pylist(),t['routes'].to_pylist())]
    ids={};nid=np.array([ids.setdefault(x,len(ids)) for x in nm]);names=list(ids)
    keep=np.array([not a[2] for a in acc]);log('attrs',n,'drop',(~keep).sum())
    geo=np.array([shapely.reverse(g) if a[0]==2 else g for g,a in zip(geo,acc)],object)[keep]
    cl=cl[keep];lk=lk[keep];nid=nid[keep];ow=np.array([a[0]>0 for a in acc])[keep];mc=np.array([a[1] for a in acc])[keep]
    attr=cl.astype(np.int64)|(lk<<3)|(ow<<4)|(mc<<5);akey=attr+(nid.astype(np.int64)<<6)
    xy,ix=shapely.get_coordinates(geo,return_index=True);q=np.round(xy*1e7).astype(np.int64);key=q[:,0]*2_000_000_000+q[:,1]
    u,inv,cnt=np.unique(key,return_inverse=True,return_counts=True)
    first=np.r_[True,ix[1:]!=ix[:-1]];last=np.r_[ix[1:]!=ix[:-1],True]
    isn=(cnt[inv]>1)|first|last;log('verts',len(key))
    # split into sub-edges
    p=np.flatnonzero(isn);a=p[:-1];b=p[1:];ok=ix[a]==ix[b];a=a[ok];b=b[ok];sid=ix[a];U=inv[a];V=inv[b];K=akey[sid];log('subedges',len(a))
    inc=C.defaultdict(list)
    ends=np.bincount(np.r_[U,V],minlength=len(u))
    for i,(x,y) in enumerate(zip(U.tolist(),V.tolist())):
        if ends[x]==2: inc[x].append(i)
        if ends[y]==2: inc[y].append(i)
    Kl=K.tolist();Ul=U.tolist();Vl=V.tolist();OW=((K>>4)&1).tolist()
    def thru(v,i):
        l=inc.get(v)
        if not l or len(l)!=2: return -1
        j=l[0] if l[1]==i else l[1]
        if j==i or Kl[j]!=Kl[i]: return -1
        if OW[i] and ((Vl[i]==v)!=(Ul[j]==v)): return -1
        return j
    used=np.zeros(len(a),bool);E=[]
    for i in range(len(a)):
        if used[i]: continue
        used[i]=True;ch=[(i,False)];v=Vl[i]
        while (j:=thru(v,ch[-1][0]))>=0 and not used[j]:
            used[j]=True;r=Vl[j]==v;ch.append((j,r));v=Ul[j] if r else Vl[j]
        v=Ul[i];hd=[];e=i
        while (j:=thru(v,e))>=0 and not used[j]:
            used[j]=True;r=Ul[j]==v;hd.append((j,r));v=Vl[j] if r else Ul[j];e=j
        E.append(hd[::-1]+ch)
    log('edges',len(E))
    L=[]
    for ch in E:
        s=[]
        for i,r in ch:
            c=xy[a[i]:b[i]+1]
            if r:c=c[::-1]
            s.append(c if not s else c[1:])
        L.append(np.concatenate(s))
    k=np.array([Kl[ch[0][0]] for ch in E]);
    g=shapely.linestrings(np.concatenate(L),indices=np.repeat(np.arange(len(L)),[len(x) for x in L]))
    ln=np.array([np.hypot(np.diff(x[:,0])*np.cos(np.radians(x[0,1])),np.diff(x[:,1])).sum()*111195 for x in L])
    g=shapely.simplify(g,tol,preserve_topology=False);log('simplified')
    return g,k,ln,names
def clean(g,k,ln,names,minc,poly=None):
    if poly is not None:
        m=shapely.intersects(g,poly);g=g[m];k=k[m];ln=ln[m]
    c,ix=shapely.get_coordinates(g,return_index=True);Q=np.round(c*1e5).astype(np.int64);st=np.flatnonzero(np.r_[True,ix[1:]!=ix[:-1]]);en=np.r_[st[1:],len(ix)]
    key=Q[:,0]*10_000_000+Q[:,1];s=key[st];t=key[en-1];uu,iv=np.unique(np.r_[s,t],return_inverse=True);s=iv[:len(st)];t=iv[len(st):]
    n=len(uu);ow=(k>>4)&1;M=coo_matrix((np.ones(len(s)*2),(np.r_[s,t[ow==0],s[ow==1]],np.r_[t,s[ow==0],t[ow==1]])),shape=(n,n))
    nw,wl=cc(M,directed=False);sz=np.bincount(wl);keep=sz[wl[s]]>=minc
    _,sl=cc(M,directed=True,connection='strong');big=np.bincount(sl);main=(big[sl[s]]>=max(50,minc))&(sl[s]==sl[t])
    log('nodes',n,'weak keep',keep.sum(),'/',len(keep),'routable',main.sum())
    return Q,st,en,k,ln,keep,main
def emit(Q,st,en,k,ln,keep,main,names,sel):
    # order spatially so deltas stay small
    I=np.flatnonzero(keep&sel);o=np.lexsort((Q[st[I],0],Q[st[I],1]//4000));I=I[o]
    used={};out=[];px=py=0;pts=0
    for i in I.tolist():
        q=Q[st[i]:en[i]].tolist();f=int(k[i]&63)|(int(main[i])<<6);nn=used.setdefault(int(k[i]>>6),len(used))
        d=[f,nn,len(q),max(1,round(ln[i]))]
        for x,y in q: d+=[x-px,y-py];px=x;py=y
        pts+=len(q);out.append(enc(d))
    return {'names':[names[j] for j in used],'n':len(I),'pts':pts,'edges':''.join(out)}
def save(f,o):
    s=json.dumps(o,ensure_ascii=False,separators=(',',':')).replace('],"',']\n,"');open(OUT+f,'w').write(s);log(f,round(len(s.encode())/1e6,2),'MB')
def polys(g,tol,minA):
    g=shapely.simplify(shapely.make_valid(g),tol);P=[]
    for q in shapely.get_parts(shapely.get_parts(g)):
        if q.geom_type!='Polygon' or q.area<minA: continue
        P.append([q.exterior]+[r for r in q.interiors if shapely.Polygon(r).area>minA])
    return P
def encpoly(P,tag=0):
    d=[len(P)];px=py=0
    for rings in P:
        d.append(len(rings))
        for r in rings:
            q=np.round(shapely.get_coordinates(r)*1e5).astype(int).tolist();d.append(len(q))
            for x,y in q: d+=[x-px,y-py];px=x;py=y
    return enc(d)
def enclines(L):
    d=[len(L)];px=py=0
    for r in L:
        q=np.round(shapely.get_coordinates(r)*1e5).astype(int).tolist();d.append(len(q))
        for x,y in q: d+=[x-px,y-py];px=x;py=y
    return enc(d)
def states():
    import shapefile
    r=shapefile.Reader('raw/Admin2');return [(x.record[0],shapely.make_valid(shape(x.shape.__geo_interface__))) for x in r.shapeRecords()]
if who=='nat':
    ind=shapely.unary_union([shapely.simplify(g,.01) for _,g in states()]).buffer(.03)
    t=load(None);shapely.prepare(ind)
    g,k,ln,names=graph(t,None,.0006);R=clean(g,k,ln,names,20,ind);c=k_=R[3]&7
    save('roads-major.json',emit(*R,names,c<=1));save('roads-minor.json',emit(*R,names,(c==2)));save('roads-secondary.json',emit(*R,names,(c==3)))
elif who in CITY:
    b=box(*CITY[who]);t=load(who);g,k,ln,names=graph(t,who,.00003);R=clean(g,k,ln,names,12)
    o=emit(*R,names,np.ones(len(R[3]),bool));o['box']=CITY[who]
    w=pq.read_table('ex/water.parquet');G=shapely.from_wkb(w['geometry'].to_numpy());m=shapely.intersects(G,b);G=G[m];G=G[shapely.area(G)>0]
    o['water']=encpoly(polys(shapely.intersection(shapely.make_valid(G),b.buffer(.02)),.00006,2e-7))
    w=pq.read_table('ex/green.parquet');G=shapely.from_wkb(w['geometry'].to_numpy());m=shapely.intersects(G,b)&(shapely.area(G)>0)&~pc.is_in(w['class'],pa.array(['airfield','stadium'])).to_numpy();o['green']=encpoly(polys(G[m],.00006,4e-7))
    save(f'city-{who}.json',o)
