#!/usr/bin/env python3
"""Reviewed points and rows that count once, on top of the released data/hotels.json (Hotel 0.8.16).

  python3 -I scripts/apply-points.py --transit <data/transit.json> --shopping <data/venues.json> [--check]

scripts/point-review.json names every row the review touches:
  points      a row of the register that had no point takes the one of the same place on OpenStreetMap (rule name: one
              place of that name in the district; rule read: checked one by one) or the one the stay publishes itself
              (rule page: read on its page; rule register: as the research register holds it). The row says whose point it is (vocab.coord), and its nearest station and shopping place are
              measured as in scripts/build-data.py, from the same two pinned files (meta.context: sha256 is checked).
  moved       a row whose pin stood outside the building the map draws under its name takes a point well inside that building.
  notCounted  a row the accommodation register itself marks as a duplicate or closed, or a second row of a place that
              another row already counts. It leaves the rows and is named in meta.aliases with the reason.
Rows keep their order; the dictionaries that name rows by position follow. A second run changes nothing; --check writes
nothing and fails when the file lacks the review.
"""
import argparse, hashlib, importlib.util, json, re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('build', ROOT / 'scripts/build-data.py')
B = importlib.util.module_from_spec(spec)
spec.loader.exec_module(B)
MAP_ROLE, PAGE_ROLE = 'จุดจากแผนที่ OpenStreetMap ไม่ใช่การสำรวจ', 'จุดจากหน้าทางการของที่พัก ไม่ใช่การสำรวจ'
BY_ROW = ('inBuilding', 'collections', 'currentNames', 'siteGroups')
WHY = {'register_duplicate': 'the accommodation register marks the row as a duplicate', 'register_closed': 'the accommodation register marks the stay as closed',
       'same_place': 'another row already counts this place', 'closed': 'a dated report says that the stay has closed'}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--transit', required=True)
    ap.add_argument('--shopping', required=True)
    ap.add_argument('--check', action='store_true')
    a = ap.parse_args()
    review = json.loads((ROOT / 'scripts/point-review.json').read_text(encoding='utf-8'))
    before = (ROOT / 'data/hotels.json').read_text(encoding='utf-8')
    data = json.loads(before)
    cols, meta = data['cols'], data['meta']
    for path, what in ((a.transit, 'rail'), (a.shopping, 'retail')):
        if hashlib.sha256(Path(path).read_bytes()).hexdigest() != meta['context'][what]['sha256']:
            raise SystemExit(f'STOP: {path} is not the file the other rows were measured from (meta.context.{what})')
    ctx = meta['context']
    transit, shopping = json.loads(Path(a.transit).read_text(encoding='utf-8')), json.loads(Path(a.shopping).read_text(encoding='utf-8'))
    stations, retail = B.rail_stations(transit), B.retail_places(shopping)
    st = {s['id']: i for i, s in enumerate(data['stations'])}
    rt = {v['id']: i for i, v in enumerate(data['retail'])}

    def at(table, index, item, keys):
        if item['id'] not in index:
            index[item['id']] = len(table)
            table.append({k: item[k] for k in keys})
        return index[item['id']]

    # ---- rows that count once
    out = {x['key']: x for x in review['notCounted']}
    keep = [i for i, k in enumerate(cols['key']) if k not in out]
    if len(keep) < len(cols['key']):
        for k in cols:
            cols[k] = [cols[k][i] for i in keep]
        where = {old: new for new, old in enumerate(keep)}
        for name in BY_ROW:
            data[name] = {str(where[int(i)]): v for i, v in data[name].items() if int(i) in where}
        for x in review['notCounted']:
            if not any(y['venue'] == x['key'] for y in meta['aliases']):
                meta['aliases'].append({'venue': x['key'], 'canonical': x.get('sameAs', ''), 'status': x['why']})
    # ---- points
    for r in (MAP_ROLE, PAGE_ROLE):
        if r not in data['vocab']['coord']:
            data['vocab']['coord'].append(r)
    row = {k: i for i, k in enumerate(cols['key'])}
    op, cx, sh = B.Grid([s for s in stations if s['status'] == 'operating']), B.Grid([s for s in stations if s['status'] == 'construction']), B.Grid(retail)
    station_keys, retail_keys = ('id', 'name', 'nameEn', 'lat', 'lon', 'status', 'lines', 'lineIds'), ('id', 'scId', 'name', 'nameEn', 'group', 'lat', 'lon')
    moved = {m['key']: m['to'] for m in review['moved']['rows']}
    for p in [*review['points'], *({**m, 'rule': 'building'} for m in review['moved']['rows'])]:
        i = row[p['key']]
        if [cols['lat'][i], cols['lon'][i]] not in (p.get('from', [None, None]), p['to'], moved.get(p['key'])):
            raise SystemExit(f"STOP: {p['key']} already has another point")
        lat, lon = p['to']
        cols['lat'][i], cols['lon'][i] = lat, lon
        cols['coord'][i] = data['vocab']['coord'].index(PAGE_ROLE if p['rule'] in ('page', 'register') else MAP_ROLE)
        for grid, c1, c2, reach, table, index, keys in ((op, 'rail', 'railM', B.RAIL_MAX_M, data['stations'], st, station_keys),
                                                        (cx, 'rail2', 'rail2M', B.RAIL_MAX_M, data['stations'], st, station_keys),
                                                        (sh, 'shop', 'shopM', B.RETAIL_MAX_M, data['retail'], rt, retail_keys)):
            hit, d = grid.nearest(lat, lon, reach)
            cols[c1][i], cols[c2][i] = (at(table, index, hit, keys), int(round(d))) if hit else (-1, -1)
    # ---- figures of the file
    n, admin = len(cols['key']), data['vocab']['admin']
    counts = meta['counts']
    counts.update({'rows': n, 'alias.excluded': len(meta['aliases']), 'points': sum(1 for v in cols['lat'] if v is not None),
                   'rooms.known': sum(1 for v in cols['rooms'] if (v or 0) > 0), 'rooms.sum': sum(v for v in cols['rooms'] if (v or 0) > 0),
                   'brand': sum(1 for v in cols['brand'] if v >= 0), 'name.current': len(data['currentNames']), 'site.groups': len(data['siteGroups']),
                   'site.buildings': sum(len(v['pts']) for v in data['siteGroups'].values()), 'price.recorded': sum(1 for v in cols['pavg'] if (v or 0) > 0)})
    for k, name in enumerate(admin):
        if f'admin.{name}' in counts:
            counts[f'admin.{name}'] = sum(1 for v in cols['admin'] if v == k)
    meta['rows'] = n
    by = lambda key, rows: {v: sum(1 for x in rows if x[key] == v) for v in sorted({x[key] for x in rows})}
    meta['pointReview'] = {'readOn': review['readOn'], 'map': review['map'], 'points': {'total': len(review['points']), **by('rule', review['points'])},
                           'moved': {'total': len(review['moved']['rows']), 'readOn': review['moved']['readOn'], 'rule': review['moved']['rule']},
                           'notCounted': {'total': len(review['notCounted']), **by('why', review['notCounted'])}, 'why': WHY, 'file': 'scripts/point-review.json'}
    after = json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ('\n' if before.endswith('\n') else '')
    if a.check:
        raise SystemExit(0 if after == before else 'data/hotels.json lacks the review: run scripts/apply-points.py')
    (ROOT / 'data/hotels.json').write_text(after, encoding='utf-8')
    print(json.dumps({'rows': n, 'points': counts['points'], 'rooms': counts['rooms.sum'], 'withoutPoint': n - counts['points']}, ensure_ascii=False))


if __name__ == '__main__':
    main()
