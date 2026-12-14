"""Converte relevo, água, limite e registros em grades sem atributos cadastrais.

Entradas TIFF em EPSG:3857, malha do IBGE em WGS84 e tabela de coordenadas
(em graus, longitude primeiro). O aplicativo consome somente as grades agregadas.
"""
import argparse
import gzip
import hashlib
import heapq
import json
from pathlib import Path

import numpy as np
import rasterio
from numba import njit
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.warp import transform_geom
from scipy.ndimage import gaussian_filter, distance_transform_edt

REGIONS = {
    'mantiqueira': ('Serra da Mantiqueira', 8),
    'cantareira': ('Sistema Cantareira', 8),
    'saocarlos': ('São Carlos e entorno', 6),
    'serra': ('Serra do Mar', 5),
    'sp': ('Estado de São Paulo', 2),
}


@njit(cache=True)
def accumulated(terrain, sinks):
    """Priority-Flood + D8. Desempate de planícies pela ordem de inundação."""
    h, w = terrain.shape
    z = terrain.ravel().copy()
    lakes = sinks.ravel()
    n = len(z)
    pending = np.zeros(n, np.uint8)
    parent = np.full(n, -2, np.int32)
    heap = [(np.float32(0), np.int64(0))]
    heap.pop()
    moves = (-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1)
    for k in range(n):
        if lakes[k] or k < w or k >= n - w or k % w == 0 or k % w == w - 1:
            parent[k] = -1
            heapq.heappush(heap, (z[k], k))
    while len(heap):
        top, k = heapq.heappop(heap)
        for d in moves:
            j = k + d
            if j < 0 or j >= n or abs(j % w - k % w) > 1 or parent[j] != -2:
                continue
            parent[j] = k
            z[j] = max(top, z[j])
            heapq.heappush(heap, (z[j], j))
    for k in range(n):
        if parent[k] < 0:
            continue
        best = 0.
        for d in moves:
            j = k + d
            fall = (z[k] - z[j]) * (1 if abs(d) in (1, w) else 0.70710678118)
            if fall > best:
                best = fall
                parent[k] = j
        pending[parent[k]] += 1
    stack = np.empty(n, np.int32)
    tail = 0
    for k in range(n):
        if pending[k] == 0:
            stack[tail] = k
            tail += 1
    totals = np.ones(n, np.int32)
    for i in range(n):
        if i >= tail:
            raise ValueError("ciclo na drenagem")
        k = stack[i]
        j = parent[k]
        if j >= 0:
            totals[j] += totals[k]
            pending[j] -= 1
            if pending[j] == 0:
                stack[tail] = j
                tail += 1
    assert totals[parent < 0].sum() == n
    return totals.reshape((h, w))


def pack(name, src, out, xy):
    title, block = REGIONS[name]
    with rasterio.open(src / (name + '.tif')) as ds:
        assert ds.crs.to_epsg() == 3857 and ds.res[0] == ds.res[1]
        z = ds.read(1).astype(np.float32)
        h, w = z.shape
        x0, y0, step = ds.bounds.left, ds.bounds.top, ds.res[0]
        transform = ds.transform
    with rasterio.open(src / (name + '-agua.tif')) as ds:
        assert ds.transform == transform and ds.shape == z.shape
        wet = ds.read(1) >= 65
    state = name == 'sp'
    if name == 'serra':
        wet |= z <= 0
    if state:
        geo = json.loads((src / 'sp.geojson').read_bytes())
        mask = rasterize(((transform_geom(4326, 3857, f['geometry']), 1)
                          for f in geo['features']), out_shape=(h, w), transform=transform).astype(bool)
        edge = distance_transform_edt(mask) - distance_transform_edt(~mask)
        alpha = np.uint8(np.clip(128 + edge * 26, 0, 255))
    else:
        mask = np.ones((h, w), bool)
        alpha = np.full((h, w), 255, np.uint8)
    # O perímetro e as células de água são saídas, não nascentes inferidas.
    z = np.maximum(z, 0)
    acc = accumulated(gaussian_filter(z, .65), wet)
    # Escala logarítmica para exibição. Não representa vazão nem ordem de Strahler.
    low = 55 if state else 130
    lines = np.clip(np.log2(np.maximum(acc, 1) / low) * 19 + 38, 0, 207)
    lines[acc < low] = 0
    halo = gaussian_filter(lines, .93)
    hydro = np.uint8(np.clip(lines * .94 + halo * .87, 0, 224))
    hydro[wet] = 255
    # Uma célula de contagem é mais larga do que um pixel do relevo.
    px, py = (xy[0] - x0) / step, (y0 - xy[1]) / step
    inside = (px >= 0) & (py >= 0) & (px < w) & (py < h)
    columns, rows = (w + block - 1) // block, (h + block - 1) // block
    cell = (py[inside] // block).astype(int) * columns + (px[inside] // block).astype(int)
    counts = np.bincount(cell, minlength=rows * columns)
    assert counts.sum() == inside.sum() and counts.max() < 65536
    # Ordem de bytes explícita, deltas horizontais módulo 2^16.
    delta = np.diff(z.astype('<u2'), axis=1, prepend=np.zeros((h, 1), '<u2')).astype('<u2')
    body = b''.join([delta.tobytes(), hydro.tobytes(), alpha.tobytes(), counts.astype('<u2').tobytes()])
    blob = gzip.compress(body, compresslevel=8, mtime=0)
    (out / (name + '.grid.gz')).write_bytes(blob)
    lon, lat = Transformer.from_crs(3857, 4326, always_xy=True).transform(
        x0 + w * step / 2, y0 - h * step / 2)
    meta = dict(key=name, name=title, x0=x0, y0=y0, w=w, h=h, step=step,
                meters=round(step * np.cos(np.radians(lat)), 4),
                block=block, rows=rows, cols=columns, total=int(counts.sum()),
                cells=int((counts > 0).sum()), low=int(z[mask].min()), high=int(z[mask].max()),
                median=int(np.median(z[mask])), sha256=hashlib.sha256(blob).hexdigest())
    print(name, len(blob), meta['total'], meta['cells'], meta['low'], meta['median'], meta['high'], flush=True)
    return meta


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument('--rasters', type=Path, required=True)
    cli.add_argument('--points', type=Path, required=True)
    cli.add_argument('--out', type=Path, default=Path('data'))
    args = cli.parse_args()
    pts = (np.load(args.points, allow_pickle=False) if args.points.suffix == '.npy'
           else np.loadtxt(args.points, delimiter=',', skiprows=1, usecols=(0, 1)))
    if pts.ndim != 2 or pts.shape[1] != 2 or not np.isfinite(pts).all():
        raise ValueError('esperava duas colunas numéricas lon,lat')
    xy = Transformer.from_crs(4326, 3857, always_xy=True).transform(pts[:, 0], pts[:, 1])
    args.out.mkdir(exist_ok=True, parents=True)
    regions = {k: pack(k, args.rasters, args.out, xy) for k in REGIONS}
    if regions['sp']['total'] != len(pts):
        raise ValueError('há registros fora da extensão da grade estadual')
    doc = dict(version=1, year=2021, records=len(pts), unique=len(np.unique(pts, axis=0)),
               regions=regions)
    (args.out / 'atlas.json').write_text(json.dumps(doc, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
