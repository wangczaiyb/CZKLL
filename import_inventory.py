"""Import the final inventory and rebuild maps from existing boundary/evidence files.

Run with --source workbook.xlsx for a new source, or without arguments to rebuild
from inventory-source.json. No geocoding or network access is performed.
"""
import argparse
import collections
import copy
import hashlib
import json
import re
import subprocess
import sys
import uuid
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

from govern_data import contains, script_data

ROOT = Path(__file__).resolve().parent
DIST = ROOT / 'dist'
SLUGS = ['heilongjiang', 'jilin', 'liaoning', 'neimenggu']
FIELDS = ['serial', 'name', 'region', 'address', 'level', 'kind', 'background', 'status']
CATEGORIES = ['遗址遗迹', '烈士陵园', '展馆场馆', '纪念设施', '其它']
NS = {'x': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
NAMESPACE = uuid.UUID('73fe15dc-c3a7-4e12-a627-3bb042c2b1aa')


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')


def write_script(name, global_name, value):
    (DIST / name).write_text('window.' + global_name + '=' + json.dumps(value, ensure_ascii=False, separators=(',', ':')) + ';', encoding='utf-8', newline='\n')


def normalize(value):
    return re.sub(r'[\s·“”"、]', '', value or '')


def category(kind):
    if any(word in kind for word in ['遗址', '密营', '根据地']):
        return '遗址遗迹'
    if any(word in kind for word in ['陵园', '烈士墓', '合葬墓']):
        return '烈士陵园'
    if '馆' in kind:
        return '展馆场馆'
    if any(word in kind for word in ['纪念', '碑', '塔']):
        return '纪念设施'
    return '其它'


def read_source(path):
    with zipfile.ZipFile(path) as archive:
        strings = []
        if 'xl/sharedStrings.xml' in archive.namelist():
            strings = [''.join(n.itertext()) for n in ET.fromstring(archive.read('xl/sharedStrings.xml')).findall('x:si', NS)]
        book = ET.fromstring(archive.read('xl/workbook.xml'))
        relations = {r.attrib['Id']: r.attrib['Target'] for r in ET.fromstring(archive.read('xl/_rels/workbook.xml.rels'))}
        sheets = []
        for sheet in book.find('x:sheets', NS):
            target = relations[sheet.attrib['{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id']]
            target = target.lstrip('/') if target.startswith('/') else 'xl/' + target
            rows = []
            for row in ET.fromstring(archive.read(target)).findall('x:sheetData/x:row', NS):
                values = [''] * 20
                for cell in row:
                    letters = re.match('[A-Z]+', cell.attrib['r'])[0]
                    column = 0
                    for letter in letters:
                        column = column * 26 + ord(letter) - 64
                    value = cell.findtext('x:v', '', NS)
                    if cell.attrib.get('t') == 's':
                        value = strings[int(value)]
                    elif cell.attrib.get('t') == 'inlineStr':
                        value = ''.join(cell.find('x:is', NS).itertext())
                    values[column - 1] = value.strip()
                rows.append((int(row.attrib['r']), values))
            sheets.append((sheet.attrib['name'], rows))
    records = []
    for index, values in sheets[0][1]:
        if values[0].isdigit() and values[1]:
            record = dict(zip(FIELDS, values[:8]))
            record.update(source=0, row=index, sheet=sheets[0][0], province=record['region'].split('·')[0], sourceLabel='终稿台账')
            records.append(record)
    provinces = sorted({record['province'] for record in records})
    province_stats = {v[0]: {**dict(zip(CATEGORIES, map(int, v[1:6]))), '合计': int(v[6])}
                      for _, v in sheets[1][1] if v[0] in provinces}
    city_stats = [{'province': v[0], 'city': v[1], 'categories': dict(zip(CATEGORIES, map(int, v[2:7]))), 'total': int(v[7])}
                  for _, v in sheets[2][1] if v[0] in provinces and v[1] not in ['', '小计']]
    return {'filename': path.name, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'records': records,
            'provinceStatistics': province_stats, 'cityStatistics': city_stats, 'classification': CATEGORIES}


def validate_source(source):
    rows = source['records']
    assert len({(r['province'], r['name']) for r in rows}) == len(rows), 'Source has ambiguous repeated names'
    for province, expected in source['provinceStatistics'].items():
        records = [r for r in rows if r['province'] == province]
        counts = collections.Counter(category(r['kind']) for r in records)
        assert len(records) == expected['合计']
        assert all(counts[k] == expected[k] for k in CATEGORIES), (province, counts, expected)
    for expected in source['cityStatistics']:
        records = [r for r in rows if r['province'] == expected['province'] and r['region'].split('·')[-1] == expected['city']]
        counts = collections.Counter(category(r['kind']) for r in records)
        assert len(records) == expected['total']
        assert all(counts[k] == expected['categories'][k] for k in CATEGORIES), expected
    assert sum(v['合计'] for v in source['provinceStatistics'].values()) == len(rows)
    assert sum(v['total'] for v in source['cityStatistics']) == len(rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path)
    args = parser.parse_args()
    source_path = ROOT / 'inventory-source.json'
    source = read_source(args.source) if args.source else json.loads(source_path.read_text(encoding='utf-8'))
    validate_source(source)
    atlas = script_data(DIST / 'data.js', 'window.ATLAS=')
    previous_sha = atlas.get('metadata', {}).get('sourceSha256')
    databases = [script_data(DIST / (slug + '-data.js'), 'window.EXHIBIT_DB=') for slug in SLUGS]
    old_rows = {r['id']: r for db in databases for r in db['records']}
    by_name = collections.defaultdict(list)
    for record in atlas['records']:
        by_name[(record['province'], normalize(record['name']))].append(record)
    images = json.loads((ROOT / 'image-associations.json').read_text(encoding='utf-8'))
    old_entities = script_data(DIST / 'entity-registry.js', 'window.HERITAGE_ENTITIES=')
    old_candidates = script_data(DIST / 'geography-candidates.js', 'window.GEOGRAPHY_CANDIDATES=')
    old_reviews = script_data(DIST / 'coordinate-reviews.js', 'window.COORDINATE_REVIEWS=')
    museum = script_data(DIST / 'museum-catalog.js', 'window.MUSEUM=')
    aliases = dict(atlas.get('recordAliases', {}))
    bindings, entities, candidates, reviews, image_bindings = {}, {}, {}, {}, {}
    enriched, raw_rows, matches, new_names, cleared_coordinates = [], [], [], [], []
    for original in source['records']:
        raw = dict(original)
        previous = by_name.get((raw['province'], normalize(raw['name'])), [])
        previous.sort(key=lambda r: (r['region'] != raw['region'], r['source'] != 0, r['row']))
        identifier = previous[0]['id'] if previous else 'final-' + str(uuid.uuid5(NAMESPACE, raw['province'] + ':' + normalize(raw['name'])))
        raw.update(id=identifier, category=category(raw['kind']))
        raw_rows.append(raw)
        for old in previous:
            aliases[old['id']] = identifier
        database = next(db for db in databases if db['metadata']['name'] == raw['province'])
        city_name = {'延边州': '延边朝鲜族自治州'}.get(raw['region'].split('·')[-1], raw['region'].split('·')[-1])
        city = next((f for f in database['cities']['features'] if f['properties']['name'] == city_name), None)
        county = next((f for f in database['counties']['features'] if f['properties']['name'] in raw['address'] and len(f['properties']['name']) >= 3
                       and city and str(f['properties']['adcode'])[:4] == str(city['properties']['adcode'])[:4]), None)
        compatible = [old_rows[r['id']] for r in previous if r['id'] in old_rows and
                      normalize(raw['address']) in {normalize(r['address']), normalize(old_rows[r['id']]['address'])} and
                      old_rows[r['id']]['city'] == city_name]
        compatible.sort(key=lambda r: (r['longitude'] is None, r['id'] != identifier))
        baseline = compatible[0] if compatible else None
        record = {**raw, 'originalAddress': raw['address'], 'originalCity': raw['region'].split('·')[-1], 'city': city_name,
                  'county': county['properties']['name'] if county else None, 'longitude': None, 'latitude': None,
                  'coordinateStatus': '缺少遗址级坐标', 'coordinateSystem': 'WGS84', 'coordinateSource': None,
                  'image': None, 'imageSource': None, 'vrUrl': None, 'events': [], 'routeIds': [], 'digitizationStatus': None,
                  'constructionYear': None, 'openingStatus': None, 'verificationLevel': '未确认', 'verificationEvidence': None,
                  'scopeAdcode': (county or city or database['province']['features'][0])['properties']['adcode'],
                  'scopeName': county['properties']['name'] if county else city_name,
                  'scopeLevel': '县区' if county else '地市', 'dataConflicts': [],
                  'people': [p for p in ['杨靖宇', '赵一曼', '赵尚志', '李兆麟', '周保中', '冷云', '魏拯民', '陈翰章', '冯仲云', '李延禄'] if p in raw['name'] + raw['background']]}
        coordinate_fields = ['longitude', 'latitude', 'coordinateStatus', 'coordinateSystem', 'coordinateSource', 'sourceCoordinates',
                             'sourceCoordinateSystem', 'coordinateMethod', 'coordinatePrecision', 'verificationLevel',
                             'verificationEvidence', 'verificationEvidenceSources', 'verifiedAt']
        safe_point = baseline and baseline['longitude'] is not None and city and contains([baseline['longitude'], baseline['latitude']], city['geometry'])
        if safe_point:
            record.update({k: baseline[k] for k in coordinate_fields if k in baseline})
            review = copy.deepcopy(old_reviews.get(baseline['id'], {}))
            if review:
                review.pop('address', None)
                review.pop('address_basis', None)
                review.pop('conflicts', None)
                reviews[identifier] = review
        elif previous and any(old_rows.get(r['id'], {}).get('longitude') is not None for r in previous):
            cleared_coordinates.append(raw['name'])
            record['coordinateStatus'] = '终稿地址或行政归属已更新，遗址级坐标待复核'
        if baseline:
            old_raw = next(r for r in previous if r['id'] == baseline['id'])
            record['dataConflicts'] = [c for c in baseline.get('dataConflicts', []) if
                                       c.get('conflictingFields') and all(raw.get(k) == old_raw.get(k) for k in c['conflictingFields'])]
        linked_image = next((copy.deepcopy(images['bindings'][r['id']]) for r in previous
                             if images['bindings'].get(r['id'], {}).get('status') == 'associated'), None)
        if linked_image:
            linked_image.update(province=raw['province'], name=raw['name'])
            image_bindings[identifier] = linked_image
            asset = images['assets'][linked_image['asset_id']]
            record.update(image=linked_image['asset_id'], imageSource=asset['source'], imageCaption=asset['caption'], imageStatus='associated')
        else:
            record['imageStatus'] = 'not_recorded'
        entity_id = old_entities['bindings'].get(identifier, 'site-' + str(uuid.uuid5(NAMESPACE, identifier)))
        bindings[identifier] = entity_id
        entities[entity_id] = {'id': entity_id, 'source_record_ids': [identifier], 'identity_status': 'final_inventory_record'}
        if not safe_point:
            candidate = copy.deepcopy(old_candidates['records'].get(baseline['id'], {})) if baseline else {}
            candidate.update(source_record_id=identifier, entity_id=entity_id, name=raw['name'], province=raw['province'],
                             city=city_name, county=record['county'], original_address=raw['address'],
                             grade=candidate.get('grade', 'C' if county or city else 'D'), accepted=False,
                             scope_adcode=record['scopeAdcode'], position=candidate.get('position') if baseline else None)
            candidates[identifier] = candidate
        if previous:
            matches.append({'id': identifier, 'name': raw['name'], 'previousIds': [r['id'] for r in previous],
                            'changedFields': [k for k in FIELDS[1:] if raw[k] != previous[0][k]]})
        else:
            new_names.append(raw['name'])
        enriched.append(record)
    current_ids = {r['id'] for r in raw_rows}
    aliases = {old: new for old, new in aliases.items() if old != new and new in current_ids}
    assert len(current_ids) == len(raw_rows)
    atlas = {'records': raw_rows, 'sources': [source['filename']], 'recordAliases': aliases,
             'metadata': {'sourceSha256': source['sha256'], 'recordCount': len(raw_rows), 'categories': CATEGORIES,
                          'provinceStatistics': source['provinceStatistics'], 'cityStatistics': source['cityStatistics']}}
    write_script('data.js', 'ATLAS', atlas)
    all_summaries = []
    for slug, database in zip(SLUGS, databases):
        records = [r for r in enriched if r['province'] == database['metadata']['name']]
        meta = database['metadata']
        located = [r for r in records if r['longitude'] is not None]
        meta.update(recordCount=len(records), locatedCount=len(located), uniqueLocatedCount=len({(r['longitude'], r['latitude']) for r in located}),
                    pendingCount=len(records)-len(located), conflictCount=sum(bool(r['dataConflicts']) for r in records),
                    sourceNames=atlas['sources'], sourceSha256=source['sha256'], recordAliases=aliases,
                    recordCityCount=len({r['city'] for r in records}),
                    categoryCounts=dict(collections.Counter(r['category'] for r in records)))
        database['records'] = records
        all_summaries.append(meta)
    registry_fields = coordinate_fields + ['originalAddress', 'originalCity', 'address', 'city', 'scopeName', 'scopeAdcode', 'scopeBasis', 'dataConflicts', 'vrUrl', 'image', 'imageSource']
    for place in museum['featured']:
        record = next(r for r in enriched if r['id'] == aliases.get(place['id'], place['id']))
        place.update({k: record[k] for k in FIELDS + ['id', 'source', 'row', 'sheet', 'province']})
        record['vrUrl'] = museum['vr'][0]['url'] if place['vr'] else None
        record['routeIds'] = [route['id'] for route in museum['routes'] if place['key'] in route['stops']]
        if record['longitude'] is not None:
            place.update(coordinates=[record['longitude'], record['latitude']], coordinateSource=record['coordinateSource'])
    # Featured VR/route relations are also included in every public record copy.
    for slug, database in zip(SLUGS, databases):
        write_script(slug + '-data.js', 'EXHIBIT_DB', database)
        write_json(DIST / (slug + '-records.json'), {'metadata': database['metadata'], 'records': database['records']})
    (DIST / 'exhibit-data.js').write_text((DIST / 'heilongjiang-data.js').read_text(encoding='utf-8') + 'window.HLJ_DB=window.EXHIBIT_DB;', encoding='utf-8', newline='\n')
    write_json(DIST / 'coordinate-audit.json', {'regions': all_summaries, 'records': enriched})
    write_script('coordinate-registry.js', 'COORDINATE_REGISTRY', {r['id']: {k: r.get(k) for k in registry_fields} for r in enriched})
    museum['stats'] = {'total': len(raw_rows), 'regions': dict(collections.Counter(r['province'] for r in raw_rows)), 'sources': {'0': len(raw_rows)}}
    museum['sourceNames'] = atlas['sources']
    museum['recordAliases'] = aliases
    for hero in museum['heroes']:
        hero['records'] = [r['id'] for r in raw_rows if hero['term'] in r['name']]
    write_script('museum-catalog.js', 'MUSEUM', museum)
    # Keep the legacy catalog consistent without changing its embedded images.
    legacy = script_data(DIST / 'museum-data.js', 'window.MUSEUM=')
    legacy.update({k: museum[k] for k in ['stats', 'sourceNames', 'featured', 'heroes', 'recordAliases']})
    write_script('museum-data.js', 'MUSEUM', legacy)
    images['bindings'] = image_bindings
    write_json(ROOT / 'image-associations.json', images)
    write_script('image-associations.js', 'HERITAGE_IMAGE_REGISTRY', images)
    write_script('entity-registry.js', 'HERITAGE_ENTITIES', {'version': 2, 'source_record_count': len(raw_rows), 'entity_count': len(entities), 'bindings': bindings, 'entities': entities, 'record_aliases': aliases})
    write_script('coordinate-reviews.js', 'COORDINATE_REVIEWS', reviews)
    summary = {'total': len(candidates), 'grades': dict(collections.Counter(r['grade'] for r in candidates.values())),
               'official_online_search_enabled': False, 'formal_records_modified': 0}
    write_script('geography-candidates.js', 'GEOGRAPHY_CANDIDATES', {'summary': summary, 'records': candidates})
    write_json(source_path, source)
    result = {'source': source['filename'], 'total': len(raw_rows), 'regions': museum['stats']['regions'], 'categories': dict(collections.Counter(r['category'] for r in raw_rows)),
              'matched': len(matches), 'newNames': new_names, 'changed': [m for m in matches if m['changedFields']],
              'coordinateRechecks': cleared_coordinates, 'retainedPublicCoordinates': len(reviews), 'legacyAliases': len(aliases)}
    report = ROOT / 'inventory-update-report.json'
    if previous_sha != source['sha256'] or not report.exists():
        write_json(report, result)
    for script in ['build_study_data.py', 'build_pages.py']:
        subprocess.run([sys.executable, '-B', str(ROOT / script)], cwd=ROOT, check=True)
    print(json.dumps({k: v for k, v in result.items() if k not in ['newNames', 'changed']}, ensure_ascii=False))


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
