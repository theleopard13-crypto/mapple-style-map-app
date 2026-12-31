import os
import json,re,collections as C,glob
from ov import *
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','data','')
S='''delhi:Red Fort 77.2410 28.6562;India Gate 77.2295 28.6129;Qutub Minar 77.1855 28.5245;Lotus Temple 77.2588 28.5535;Humayun's Tomb 77.2507 28.5933;Jama Masjid 77.2334 28.6507;Akshardham Temple 77.2773 28.6127;Jantar Mantar 77.2166 28.6271;Connaught Place 77.2197 28.6315;Rashtrapati Bhavan 77.1995 28.6143;Chandni Chowk 77.2303 28.6506;Lodhi Garden 77.2197 28.5931;Indira Gandhi International Airport 77.0860 28.5550
mumbai:Gateway of India 72.8347 18.9220;Chhatrapati Shivaji Maharaj Terminus 72.8355 18.9398;Marine Drive 72.8235 18.9440;Siddhivinayak Temple 72.8305 19.0169;Haji Ali Dargah 72.8089 18.9827;Juhu Beach 72.8265 19.0988;Bandra-Worli Sea Link 72.8165 19.0300;Mumbai Airport Terminal 2 72.8745 19.0974
bengaluru:Vidhana Soudha 77.5907 12.9797;Bangalore Palace 77.5921 12.9988;Lalbagh Botanical Garden 77.5848 12.9507;Cubbon Park 77.5952 12.9763;ISKCON Temple 77.5510 13.0098;Tipu Sultan's Summer Palace 77.5737 12.9594;Kempegowda International Airport 77.7066 13.1986
hyderabad:Charminar 78.4747 17.3616;Golconda Fort 78.4011 17.3833;Hussain Sagar 78.4738 17.4239;Birla Mandir 78.4691 17.4062;Salar Jung Museum 78.4804 17.3713;Qutb Shahi Tombs 78.3966 17.3950;HITEC City 78.3816 17.4435;Chowmahalla Palace 78.4717 17.3578;Rajiv Gandhi International Airport 78.4298 17.2403
chennai:Marina Beach 80.2824 13.0500;Kapaleeshwarar Temple 80.2699 13.0337;San Thome Basilica 80.2777 13.0336;Fort St. George 80.2872 13.0797;Government Museum 80.2567 13.0705;Valluvar Kottam 80.2418 13.0545;Chennai International Airport 80.1636 12.9941
kolkata:Victoria Memorial 88.3426 22.5448;Howrah Bridge 88.3470 22.5851;Dakshineswar Kali Temple 88.3577 22.6550;Kalighat Temple 88.3420 22.5202;Indian Museum 88.3510 22.5579;Eden Gardens 88.3433 22.5646;Belur Math 88.3565 22.6323;Science City 88.3964 22.5400;Kolkata Airport 88.4467 22.6547
pune:Shaniwar Wada 73.8553 18.5195;Aga Khan Palace 73.9015 18.5523;Dagdusheth Ganpati Temple 73.8561 18.5164;Pataleshwar Cave Temple 73.8499 18.5268;Pune Airport 73.9197 18.5793
ahmedabad:Sabarmati Ashram 72.5808 23.0607;Kankaria Lake 72.6012 23.0063;Sidi Saiyyed Mosque 72.5810 23.0270;Narendra Modi Stadium 72.5972 23.0919;Law Garden 72.5605 23.0263;Ahmedabad Airport 72.6266 23.0734
jaipur:Hawa Mahal 75.8267 26.9239;City Palace 75.8236 26.9258;Jantar Mantar 75.8245 26.9248;Albert Hall Museum 75.8195 26.9117;Amber Fort 75.8513 26.9855;Nahargarh Fort 75.8155 26.9373;Jal Mahal 75.8462 26.9535;Birla Mandir 75.8155 26.8922;Jaigarh Fort 75.8455 26.9851;Jaipur Airport 75.8122 26.8289
lucknow:Bara Imambara 80.9127 26.8690;Rumi Darwaza 80.9122 26.8712;Chota Imambara 80.9043 26.8737;The Residency 80.9265 26.8607;Ambedkar Memorial Park 80.9711 26.8480;Hazratganj 80.9460 26.8500'''
NAT='''Taj Mahal|Agra 78.0421 27.1751;Golden Temple|Amritsar 74.8765 31.6200;Kashi Vishwanath Temple|Varanasi 83.0107 25.3109;Mysore Palace|Mysuru 76.6552 12.3052;Hampi|Karnataka 76.4600 15.3350;Ajanta Caves|Maharashtra 75.7033 20.5519;Ellora Caves|Maharashtra 75.1790 20.0268;Konark Sun Temple|Odisha 86.0945 19.8876;Khajuraho Temples|Madhya Pradesh 79.9199 24.8530;Meenakshi Temple|Madurai 78.1193 9.9195;Statue of Unity|Gujarat 73.7191 21.8380;Ram Mandir|Ayodhya 82.1943 26.7956;Tirumala Venkateswara Temple|Tirupati 79.3474 13.6833;Sanchi Stupa|Madhya Pradesh 77.7396 23.4794;Mehrangarh Fort|Jodhpur 73.0188 26.2980;Gwalior Fort|Gwalior 78.1695 26.2307;Fatehpur Sikri|Uttar Pradesh 77.6610 27.0945;City Palace|Udaipur 73.6835 24.5764;Jaisalmer Fort|Jaisalmer 70.9126 26.9127;Jagannath Temple|Puri 85.8180 19.8049;Somnath Temple|Gujarat 70.4012 20.8880;Dwarkadhish Temple|Dwarka 68.9674 22.2376;Kedarnath Temple|Uttarakhand 79.0669 30.7352;Badrinath Temple|Uttarakhand 79.4938 30.7447;Vivekananda Rock Memorial|Kanyakumari 77.5551 8.0781;Kaziranga National Park|Assam 93.3711 26.5775;Attari-Wagah Border|Punjab 74.5730 31.6046;Ramanathaswamy Temple|Rameswaram 79.3174 9.2881;Ranthambore Fort|Rajasthan 76.4550 26.0200;Ajmer Sharif Dargah|Ajmer 74.6281 26.4562;Pushkar Lake|Rajasthan 74.5511 26.4897;Chittorgarh Fort|Rajasthan 74.6450 24.8877;Goa Dabolim Airport|Goa 73.8314 15.3808;Kochi Airport|Kochi 76.3919 10.1518'''
def items(s): return [(m[1],float(m[2]),float(m[3])) for m in (re.match(r'(.+) ([\d.]+) ([\d.]+)$',x) for x in s.split(';'))]
CUR={l.split(':',1)[0]:items(l.split(':',1)[1]) for l in S.split('\n')}
R=[]
for f in glob.glob('ex/named-*.parquet'):
    t=pq.read_table(f);w=f[9:-8];b=t['bbox'].to_pylist();n=t['names'].to_pylist();c=t['class'].to_pylist();wd=t['wikidata'].to_pylist() if 'wikidata' in t.schema.names else [None]*len(b)
    for i in range(len(b)):
        nm=(dict(n[i]['common'] or []).get('en') or n[i]['primary']).strip()
        if re.search('[A-Za-z]',nm): R.append((nm,w,c[i],(b[i]['xmin']+b[i]['xmax'])/2,(b[i]['ymin']+b[i]['ymax'])/2,wd[i]))
norm=lambda s:re.sub(r'[^a-z0-9]','',s.lower())
near=lambda a,b,m:abs(a[0]-b[0])*102000<m and abs(a[1]-b[1])*111000<m
bad=[]
for k,l in CUR.items():
    for nm,x,y in l:
        w=norm(nm)[:7];h=[r for r in R if w in norm(r[0]) and near((r[3],r[4]),(x,y),900)]
        if not h: bad.append((k,nm))
print('no surveyed name within 900 m:',bad)
OSM={('infrastructure','subway_station'):'metro',('infrastructure','railway_station'):'rail',('infrastructure','bus_station'):'bus',('land_use','park'):'park',('land_use','garden'):'park',('land_use','hospital'):'hospital',('building','hospital'):'hospital',('land_use','college'):'college',('land_use','university'):'college',('land_use','stadium'):'sight',('building','temple'):'worship',('building','mosque'):'worship',('building','church'):'worship',('land_use','religious'):'worship'}
t=pq.read_table('ex/place.parquet');cat=t['basic_category'].to_pylist();tx=[(x or {}).get('primary') for x in t['taxonomy'].to_pylist()];cf_=t['confidence'].to_numpy();P=shapely.from_wkb(t['geometry'].to_numpy());PX=shapely.get_x(P);PY=shapely.get_y(P);N=pc.struct_field(t['names'],'primary').to_pylist();A=t['addresses'].to_pylist();os_=t['operating_status'].to_pylist()
M={'gas_station':'fuel','restaurant':'food','casual_eatery':'food','fast_food_restaurant':'food','cafe':'cafe','coffee_shop':'cafe','hotel':'hotel','hospital':'hospital','pharmacy_and_drug_store':'pharmacy','atm':'atm','bank_or_credit_union':'atm','police_station':'police','hindu_place_of_worship':'worship','muslim_place_of_worship':'worship','christian_place_of_worship':'worship','shopping_mall':'mall','movie_theater':'cinema','museum':'sight'}
CAP={'fuel':350,'food':900,'cafe':300,'hotel':350,'hospital':450,'pharmacy':300,'atm':500,'police':150,'transit':500,'worship':350,'sight':90,'park':350,'mall':120,'cinema':80,'college':250,'ev':200}
FOREIGN=re.compile(r'switzerland|dubai|london|new york|usa\b|pakistan|bangladesh|nepal|thailand|singapore|malaysia|paris\b|canada|australia|zurich',re.I)
land=[]
for cn,b in CITY.items():
    B=C.defaultdict(list);seen=C.defaultdict(list)
    def add(k,nm,x,y,a=''):
        q=norm(nm)
        if not q or len(B[k])>=CAP[k] or any(q==s[0] and near((x,y),s[1:],600) for s in seen[k]): return
        seen[k].append((q,x,y));B[k].append([nm[:60],round(float(x),5),round(float(y),5),a[:70]])
    for nm,x,y in CUR[cn]: add('transit' if 'Airport' in nm else 'sight',nm,x,y)
    inb=[r for r in R if b[0]<=r[3]<=b[2] and b[1]<=r[4]<=b[3]]
    for want in('rail','metro','bus','park','hospital','college','sight','worship'):
        for nm,w,c,x,y,wd in sorted(inb,key=lambda r:r[5] is None):
            k=OSM.get((w,c))
            if k!=want or re.search(r'\(u/c\)|under construction|proposed|^\W*$',nm,re.I): continue
            if k=='metro': add('transit',nm if re.search('metro',nm,re.I) else nm+' metro station',x,y)
            elif k=='rail': add('transit',nm if re.search('station|junction|terminus|central',nm,re.I) else nm+' railway station',x,y)
            elif k=='bus': add('transit',nm if re.search('bus|isbt',nm,re.I) else nm+' bus station',x,y)
            else: add(k,nm,x,y)
    m=np.flatnonzero((PX>=b[0])&(PX<=b[2])&(PY>=b[1])&(PY<=b[3])&(cf_>.75))
    for i in m[np.argsort(-cf_[m])].tolist():
        k='ev' if tx[i] and 'charging' in tx[i] else M.get(cat[i])
        if not k or not N[i] or os_[i] in('permanently_closed','temporarily_closed') or FOREIGN.search(N[i]): continue
        add(k,re.sub(r'\s+',' ',N[i]).strip(),PX[i],PY[i],((A[i] or [{}])[0].get('freeform') or '').strip())
    old=json.load(open(D+f'pois-{cn}.json'));ar=old['areas']
    if cn=='jaipur':
        pass
    s='{"areas":'+json.dumps(ar,ensure_ascii=False,separators=(',',':')).replace('],[','],\n[')+',\n"pois":'+json.dumps(B,ensure_ascii=False,separators=(',',':')).replace('],[','],\n[')+'}'
    open(D+f'pois-{cn}.json','w').write(s);print(cn,{k:len(v) for k,v in B.items()},round(len(s.encode())/1e6,2))
    for nm,x,y in CUR[cn]: land.append([nm,x,y,'transit' if 'Airport' in nm else 'sight',cn])
    for k,n in(('transit',150),('mall',50),('college',60),('park',40),('hospital',50),('sight',60),('hotel',40)):
        for r in B[k][:n]:
            if not any(r[0]==c[0] for c in CUR[cn]): land.append([r[0],r[1],r[2],k,cn])
for nm,x,y in items(NAT): a,c=nm.split('|');land.insert(0,[a,x,y,'transit' if 'Airport' in a else 'sight',c])
open(D+'landmarks.json','w').write('[\n'+',\n'.join(json.dumps(r,ensure_ascii=False,separators=(',',':')) for r in land)+'\n]');print(len(land))
j=json.load(open(D+'india.json'));j.pop('land',None);open(D+'india.json','w').write(json.dumps(j,ensure_ascii=False,separators=(',',':')).replace('},{','},\n{'))
