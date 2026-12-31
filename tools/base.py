import os
import sys;sys.argv=['x','base']
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'build.py')).read().split("if who=='nat'")[0])
import re,unicodedata
def G(f): return json.load(open('raw/'+f))['features']
ST=states();FIX={'Andaman & Nicobar':'Andaman and Nicobar Islands','Jammu & Kashmir':'Jammu and Kashmir'}
o={'states':[],'land':None}
simp=shapely.coverage_simplify(shapely.set_precision(np.array([g for _,g in ST],object),1e-6),.012)
for (n,_),g in zip(ST,simp):
    c=shapely.maximum_inscribed_circle(max(shapely.get_parts(g),key=lambda p:p.area),.02) if g.area>0 else None
    p=shapely.get_point(c,0);o['states'].append({'name':FIX.get(n,n),'at':[round(p.x,3),round(p.y,3)],'poly':encpoly(polys(np.array([g]),.0,2e-5))})
view=box(58,-2,108,45)
land=[shape(f['geometry']) for f in G('ne_10m_land.geojson')];land=[shapely.intersection(shapely.make_valid(g),view) for g in land]
o['land']=encpoly(polys(np.array([g for g in land if not g.is_empty],object),.03,2e-3))
ib=shapely.union_all(simp).buffer(.1)
riv=[shapely.intersection(shape(f['geometry']),ib) for f in G('ne_10m_rivers_lake_centerlines.geojson') if f['geometry'] and f['properties']['featurecla']!='Lake Centerline'];riv=[p for g in riv for p in shapely.get_parts(shapely.simplify(g,.008)) if p.geom_type=='LineString' and p.length>.05]
o['rivers']=enclines(riv)
lk=[shapely.intersection(shapely.make_valid(shape(f['geometry'])),ib) for f in G('ne_10m_lakes.geojson')];o['lakes']=encpoly(polys(np.array([g for g in lk if not g.is_empty],object),.006,1e-4))
T=pa.concat_tables([pq.read_table(f,columns=['subtype','class','geometry','subclass']).filter(pc.equal(pq.read_table(f,columns=['subtype'])['subtype'],'rail')) for f in glob.glob('ex/roads?.parquet')],promote_options='default')
def rail(cls,tol,mn):
    g=shapely.from_wkb(T.filter(pc.is_in(T['class'],pa.array(cls)))['geometry'].to_numpy());g=g[shapely.intersects(g,ib)] if len(g) else g
    return [x for x in shapely.get_parts(shapely.line_merge(shapely.multilinestrings(shapely.simplify(g,0)))) if x.length>mn]
shapely.prepare(ib)
r=rail(['standard_gauge','broad_gauge','narrow_gauge','unknown'],0,.01);r=shapely.simplify(np.array(r,object),.0015);o['rail']=enclines(r)
m=rail(['subway','light_rail','monorail'],0,.002);m=shapely.simplify(np.array(m,object),.0001);o['metro']=enclines(m)
log(len(riv),'rivers',len(r),'rail',len(m),'metro');save('india.json',o)
# places
d=pq.read_table('ex/div.parquet').filter(pc.is_in(pq.read_table('ex/div.parquet',columns=['subtype'])['subtype'],pa.array(['locality','neighborhood','macrohood','county'])))
p=shapely.from_wkb(d['geometry'].to_numpy());X=np.round(shapely.get_x(p),4);Y=np.round(shapely.get_y(p),4)
reg=d['region'].to_pylist();sub=d['subtype'].to_pylist();cls=d['class'].to_pylist();pop=[v or 0 for v in d['population'].to_pylist()];nms=d['names'].to_pylist()
towns=[];vil=C.defaultdict(list);areas=[]
lat=re.compile(r'[A-Za-z]')
for i,n in enumerate(nms):
    c=dict(n['common'] or []);en=c.get('en') or n['primary']
    if not en or not lat.search(en): continue
    hi=c.get('hi') or '';alt=[r['value'] for r in n['rules'] or [] if r['variant']=='alternate' and not r['language'] and lat.search(r['value'])][:2]
    s=(reg[i] or 'IN-')[3:]
    if sub[i]=='locality' and (cls[i] in('city','town') or pop[i]>=20000): towns.append([en,hi,s,float(X[i]),float(Y[i]),pop[i],2 if cls[i]=='city' else 1,'|'.join(alt)])
    elif sub[i]=='locality':
        a=unicodedata.normalize('NFKD',en)[0].lower();vil[a if a.isalpha() and a.isascii() else '_'].append((en,s,int(round(X[i]*1e3)),int(round(Y[i]*1e3))))
    elif sub[i] in('neighborhood','macrohood'): areas.append((en,float(X[i]),float(Y[i]),2 if sub[i]=='macrohood' else 1))
towns.sort(key=lambda t:-t[5]);log(len(towns),[(t[0],t[2],t[5],t[6]) for t in towns[:70]])
open(OUT+'towns.json','w').write('[\n'+',\n'.join(json.dumps(t,ensure_ascii=False,separators=(',',':')) for t in towns)+'\n]')
import os;os.makedirs(OUT+'villages',exist_ok=True);tot=0
for a,l in vil.items():
    l=sorted(set(l));s='[\n'+',\n'.join(json.dumps(';'.join(map(str,(t[0].replace(';',','),)+t[1:])),ensure_ascii=False) for t in l)+'\n]';open(OUT+f'villages/{"other" if a=="_" else a}.json','w').write(s);tot+=len(s)
log('villages',sum(map(len,vil.values())),tot/1e6,{a:len(l) for a,l in vil.items()})
# POIs
t=pq.read_table('ex/place.parquet');cat=t['basic_category'].to_pylist();tx=[(x or {}).get('primary') for x in t['taxonomy'].to_pylist()];cf_=t['confidence'].to_numpy();P=shapely.from_wkb(t['geometry'].to_numpy());PX=shapely.get_x(P);PY=shapely.get_y(P);N=pc.struct_field(t['names'],'primary').to_pylist();A=t['addresses'].to_pylist();os_=t['operating_status'].to_pylist()
log(C.Counter(x for x in tx if x and any(k in x for k in('charg','metro','train','rail','airport','museum','monument','temple','sikh','bus','market','hospital'))).most_common(50))
M={'gas_station':'fuel','restaurant':'food','casual_eatery':'food','fast_food_restaurant':'food','cafe':'cafe','coffee_shop':'cafe','hotel':'hotel','hospital':'hospital','pharmacy_and_drug_store':'pharmacy','atm':'atm','bank_or_credit_union':'atm','police_station':'police','train_station':'transit','airport':'transit','hindu_place_of_worship':'worship','muslim_place_of_worship':'worship','christian_place_of_worship':'worship','historic_site':'sight','museum':'sight','park':'park','shopping_mall':'mall','movie_theater':'cinema','college_university':'college'}
CAP={'fuel':350,'food':900,'cafe':300,'hotel':350,'hospital':350,'pharmacy':300,'atm':500,'police':150,'transit':300,'worship':300,'sight':250,'park':200,'mall':120,'cinema':80,'college':150,'ev':200}
for cn,b in CITY.items():
    m=np.flatnonzero((PX>=b[0])&(PX<=b[2])&(PY>=b[1])&(PY<=b[3])&(cf_>.75));B=C.defaultdict(list)
    for i in m[np.argsort(-cf_[m])].tolist():
        k='ev' if tx[i] and 'charging' in tx[i] else M.get(cat[i])
        if not k or not N[i] or os_[i] in('permanently_closed','temporarily_closed') or len(B[k])>=CAP[k]: continue
        a=((A[i] or [{}])[0].get('freeform') or '').strip()
        B[k].append([N[i].strip()[:60],round(float(PX[i]),5),round(float(PY[i]),5),a[:70]])
    ar=[[n,x,y,k] for n,x,y,k in areas if b[0]<=x<=b[2] and b[1]<=y<=b[3]]
    s='{"areas":'+json.dumps(ar,ensure_ascii=False,separators=(',',':')).replace('],[','],\n[')+',\n"pois":'+json.dumps(B,ensure_ascii=False,separators=(',',':')).replace('],[','],\n[')+'}'
    open(OUT+f'pois-{cn}.json','w').write(s);log(cn,{k:len(v) for k,v in B.items()},len(ar),round(len(s.encode())/1e6,2))
