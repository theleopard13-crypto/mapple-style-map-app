import roads;from ov import *
roads.CITY=dict(jaipur=CITY['jaipur']);roads.IN=CITY['jaipur']
L=rgs('theme=transportation/type=segment',[CITY['jaipur']])
with cf.ThreadPoolExecutor(8) as ex: o=[t for t in ex.map(roads.one,L) if t.num_rows]
import os;os.makedirs('ex/j',exist_ok=True);T=pa.concat_tables(o,promote_options='default');pq.write_table(T,'ex/j/roads0.parquet');print(T.num_rows)
