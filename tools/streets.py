import os
import json,math
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','data','');AB='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';V={c:i for i,c in enumerate(AB)}
import re;o=[]
for c in 'delhi mumbai bengaluru hyderabad chennai kolkata pune ahmedabad jaipur lucknow'.split():
    j=json.load(open(D+f'city-{c}.json'));s=j['edges'];i=0
    def v():
        global i
        r=sh=0
        while True:
            b=V[s[i]];i+=1;r|=(b&31)<<sh;sh+=5
            if not b&32: break
        return -((r+1)>>1) if r&1 else r>>1
    x=y=0;B={}
    for _ in range(j['n']):
        f=v();nm=v();n=v();L=v();P=[]
        for k in range(n): x+=v();y+=v();P.append((x,y))
        name=j['names'][nm]
        if (f&7)<=4 and not f&8 and re.search('[A-Za-z]',name):
            t=B.setdefault(name,[0,0,None]);t[0]+=L
            if L>t[1]: t[1]=L;t[2]=P[n//2]
    r=[[k,round(a[2][0]/1e5,4),round(a[2][1]/1e5,4),c,a[0]] for k,a in B.items() if a[0]>250];o+=r;print(c,len(r))
open(D+'streets.json','w').write('[\n'+',\n'.join(json.dumps(r,ensure_ascii=False,separators=(',',':')) for r in o)+'\n]')
