import sys,pickle,multiprocessing as mp,time
from ov import *
IN=(68,6,97.5,37.2);NAT=['motorway','trunk','primary','secondary'];RAIL=['standard_gauge','broad_gauge','narrow_gauge','subway','light_rail','monorail']
ALL=NAT+['tertiary','residential','unclassified','living_street','pedestrian','service','footway','path','steps','track','unknown']
def one(a):
    k,z,g=a;pf=pq.ParquetFile(RF(k,z),pre_buffer=True)
    names=set(pf.schema_arrow.names)
    cols=[c for c in ['class','subclass','subtype','bbox','geometry','names.primary','access_restrictions','routes'] if c.split('.')[0] in names]
    t=pf.read_row_group(g,columns=cols,use_threads=False)
    cl=t['class'];st=t['subtype']
    nat=inbox(t,[IN])&(pc.is_in(cl,pa.array(NAT)).to_numpy()|((st.to_numpy()=='rail')&~pc.is_in(t['subclass'],pa.array(['yard','siding','spur','crossover'])).to_numpy()))
    cty=inbox(t,CITY.values())&pc.is_in(cl,pa.array(ALL[:9]+['service','footway','path','steps'])).to_numpy()&~pc.is_in(t['subclass'],pa.array(['parking_aisle','driveway','sidewalk','crosswalk'])).to_numpy()
    t=t.append_column('nat',pa.array(nat)).append_column('cty',pa.array(cty)).filter(pa.array(nat|cty))
    return t.drop_columns(['bbox'])
if __name__=='__main__':
    t0=time.time();L=rgs('theme=transportation/type=segment',[IN]);print(len(L),time.time()-t0,flush=True)
    sh,n=int(sys.argv[1]),int(sys.argv[2]);L=L[sh::n];out=[]
    with cf.ThreadPoolExecutor(8) as ex:
        for i,t in enumerate(ex.map(one,L)):
            if t.num_rows: out.append(t)
            if i%60==0: print(sh,i,len(L),round(time.time()-t0),flush=True)
    T=pa.concat_tables(out,promote_options='default');pq.write_table(T,f'ex/roads{sh}.parquet',compression='zstd');print('done',sh,T.num_rows,time.time()-t0,flush=True)
