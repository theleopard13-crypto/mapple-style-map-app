import sys,time
from ov import *
w=sys.argv[1];th={'building':'theme=buildings/type=building'}.get(w,'theme=base/type='+w);C=list(CITY.values());t0=time.time()
L=rgs(th,C);print(w,len(L),flush=True)
def one(a):
    k,z,g=a;pf=pq.ParquetFile(RF(k,z),pre_buffer=True)
    cols=[c for c in ['bbox','names.primary','names.common','subtype','class','wikidata'] if c.split('.')[0] in pf.schema_arrow.names]
    x=pf.read_row_group(g,columns=cols,use_threads=False);n=x['names'].combine_chunks();p=pc.struct_field(n,'primary')
    x=x.filter(pa.array(inbox(x,C))).filter(pc.is_valid(p.filter(pa.array(inbox(x,C)))))
    return x
with cf.ThreadPoolExecutor(8) as ex: r=[x for x in ex.map(one,L) if x.num_rows]
T=pa.concat_tables(r,promote_options='default');pq.write_table(T,f'ex/named-{w}.parquet');print(w,T.num_rows,T.schema.names,round(time.time()-t0),flush=True)
