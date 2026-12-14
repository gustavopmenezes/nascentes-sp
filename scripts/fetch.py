"""Obtém somente os insumos físicos públicos. O CSV do CAR fica com o usuário."""
import argparse
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from time import sleep

import ee
import numpy as np
import rasterio
import requests
from rasterio.io import MemoryFile
from rasterio.transform import from_origin

ROOT = Path(__file__).resolve().parent.parent
MALHA = ('https://servicodados.ibge.gov.br/api/v3/malhas/estados/35'
         '?formato=application/vnd.geo+json&qualidade=intermediaria')


def boundary(out):
    response = requests.get(MALHA, timeout=45)
    response.raise_for_status()
    if not response.json().get('features'):
        raise ValueError('Malha estadual vazia')
    (out / 'sp.geojson').write_bytes(response.content)


def raster(meta, out, water):
    scale, x0, y0 = meta['step'], meta['x0'], meta['y0']
    w, h = meta['w'], meta['h']
    key = meta['key']
    tile_w, tile_h = w, h
    if water:
        layer = ee.Image('JRC/GSW1_4/GlobalSurfaceWater').select('occurrence').unmask(0).toUint8()
        if key == 'sp':
            layer = layer.reduceResolution(reducer=ee.Reducer.max(), maxPixels=2048)
            tile_w, tile_h = 240, 192
    else:
        layer = ee.Image('USGS/SRTMGL1_003').select('elevation').resample('bilinear').unmask(-1).toInt16()
    cells = np.empty((h, w), np.uint8 if water else np.int16)
    dest = out / (key + ('-agua' if water else '') + '.tif')

    def tile(ij):
        i, j = ij
        dx, dy = min(tile_w, w - i), min(tile_h, h - j)
        grid = {
            'dimensions': {'width': dx, 'height': dy},
            'affineTransform': {'scaleX': scale, 'shearX': 0, 'translateX': x0 + scale * i,
                                'scaleY': -scale, 'shearY': 0, 'translateY': y0 - scale * j},
            'crsCode': 'EPSG:3857',
        }
        for attempt in range(3):
            try:
                blob = ee.data.computePixels({'expression': layer, 'fileFormat': 'GEO_TIFF', 'grid': grid})
                with MemoryFile(blob) as mem, mem.open() as src:
                    cells[j:j + dy, i:i + dx] = src.read(1)
                return
            except (ee.EEException, OSError):
                if attempt == 2:
                    raise
                sleep(2 ** attempt)

    tiles = [(i, j) for j in range(0, h, tile_h) for i in range(0, w, tile_w)]
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(tile, tiles))
    with rasterio.open(dest, 'w', driver='GTiff', width=w, height=h, count=1, dtype=cells.dtype,
                       crs='EPSG:3857', transform=from_origin(x0, y0, scale, scale),
                       compress='deflate') as dst:
        dst.write(cells, 1)
    print(dest.name, w, h, flush=True)


def main():
    regions = json.loads((ROOT / 'data/atlas.json').read_text(encoding='utf-8'))['regions']
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--project', help='Projeto do Earth Engine. Por padrão, usa a configuração local.')
    cli.add_argument('--out', type=Path, default=ROOT / 'raw')
    cli.add_argument('--region', action='append', choices=list(regions), help='Opcional, pode repetir.')
    args = cli.parse_args()
    if args.project:
        ee.Initialize(project=args.project)
    else:
        ee.Initialize()
    args.out.mkdir(exist_ok=True, parents=True)
    chosen = args.region or list(regions)
    if 'sp' in chosen:
        boundary(args.out)
    for key in chosen:
        for water in (False, True):
            raster(regions[key], args.out, water)


if __name__ == '__main__':
    main()
