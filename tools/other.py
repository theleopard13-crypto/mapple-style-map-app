import sys,time
from ov import *
w=sys.argv[1];t0=time.time();C=list(CITY.values())
def run(t,cols,filt,boxes):
    L=rgs(t,boxes);print(w,len(L),flush=True)
    def one(a):
        k,z,g=a;pf=pq.ParquetFile(RF(k,z),pre_buffer=True);n=set(pf.schema_arrow.names)
        x=pf.read_row_group(g,columns=[c for c in cols if c.split('.')[0] in n],use_threads=False)
        return x.filter(pa.array(inbox(x,boxes)&filt(x)))
    with cf.ThreadPoolExecutor(8) as ex: r=[x for x in ex.map(one,L) if x.num_rows]
    T=pa.concat_tables(r,promote_options='default');pq.write_table(T,f'ex/{w}.parquet');print(w,T.num_rows,T.schema.names,round(time.time()-t0),flush=True)
one=lambda x:np.ones(x.num_rows,bool)
if w=='div': run('theme=divisions/type=division',['bbox','geometry','subtype','class','country','region','names','population','wikidata'],lambda x:pc.equal(x['country'],'IN').to_numpy(),[(68,6,97.5,37.2)])
if w=='place': run('theme=places/type=place',['bbox','geometry','names.primary','categories.primary','basic_category','taxonomy','confidence','addresses','operating_status'],lambda x:pc.greater(x['confidence'],0.6).to_numpy(zero_copy_only=False),C)
if w=='water': run('theme=base/type=water',['bbox','geometry','subtype','class','names.primary'],one,C)
if w=='green': run('theme=base/type=land_use',['bbox','geometry','subtype','class','names.primary'],lambda x:pc.is_in(x['class'],pa.array(['park','garden','golf_course','zoo','nature_reserve','national_park','cemetery','recreation_ground','stadium','airfield','protected'])).to_numpy(),C)
