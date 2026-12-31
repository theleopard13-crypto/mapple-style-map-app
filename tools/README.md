# Rebuilding the map data

You only need this to refresh `data/`. The app runs without it.

Needs Python 3.13 with `pyarrow numpy shapely scipy requests pyshp`. Run everything from an empty work folder that contains `raw/` and `ex/`.

1. Download into `raw/`: `States/Admin2.shp`, `.dbf`, `.shx` and `.prj` from github.com/datameet/maps, and `ne_10m_land.geojson`, `ne_10m_rivers_lake_centerlines.geojson` and `ne_10m_lakes.geojson` from github.com/nvkelso/natural-earth-vector.
2. `roads.py 0 4` to `roads.py 3 4` (all of India's roads, about 6 GB read from Overture's public bucket), then `jaipur.py`.
3. `other.py` with each of `div`, `place`, `water`, `green`, and `named.py` with each of `land_use`, `infrastructure`, `land`, `building`.
4. `build.py nat`, then `build.py` with each city key in `ov.py`.
5. `base.py`, then `pois.py`, then `clean_pois.py`, then `streets.py`.

The Overture release is set at the top of `ov.py`.
