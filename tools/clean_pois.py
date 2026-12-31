"""Last clean-up of the nearby places: drops car workshops from fuel and floor numbers from addresses."""
import os,json,re,glob
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','data','')
bad=re.compile(r'mechanic|workshop|service cent|car wash|garage|tyre|motors\b|vehiclecare|car care|detailing|spare',re.I);n=m=0
for f in sorted(glob.glob(D+'pois-*.json')):
    j=json.load(open(f));P=j['pois']
    if 'fuel' in P: a=len(P['fuel']);P['fuel']=[r for r in P['fuel'] if not bad.search(r[0])];n+=a-len(P['fuel'])
    for k in P:
        for r in P[k]:
            s=re.sub(r'(^|,)\s*(ground|first|second|1st|2nd|gr)\.?\s*floor\s*(?=,|$)','',r[3],flags=re.I).strip(' ,');s=re.sub(r'\s+',' ',s);s='' if len(s)<5 else s
            if s!=r[3]: m+=1;r[3]=s
    open(f,'w').write('{"areas":'+json.dumps(j['areas'],ensure_ascii=False,separators=(',',':')).replace('],[','],\n[')+',\n"pois":'+json.dumps(P,ensure_ascii=False,separators=(',',':')).replace('],[','],\n[')+'}')
print('removed',n,'cleaned',m)
