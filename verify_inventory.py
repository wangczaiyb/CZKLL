"""Check every published inventory copy against the final source and totals."""
import collections
import json
import re
import sys
from pathlib import Path

from import_inventory import CATEGORIES, FIELDS, SLUGS, category, validate_source
from govern_data import contains, script_data

ROOT = Path(__file__).resolve().parent
DIST = ROOT / 'dist'


def main():
    source = json.loads((ROOT / 'inventory-source.json').read_text(encoding='utf-8'))
    validate_source(source)
    atlas = script_data(DIST / 'data.js', 'window.ATLAS=')
    expected = {(r['sheet'], r['row']): r for r in source['records']}
    assert len(atlas['records']) == len(expected)
    by_id = {r['id']: r for r in atlas['records']}
    assert len(by_id) == len(expected)
    for record in atlas['records']:
        original = expected[(record['sheet'], record['row'])]
        assert all(record[k] == original[k] for k in FIELDS + ['province', 'row', 'sheet', 'source'])
        assert record['category'] == category(original['kind'])
    assert all(target in by_id for target in atlas['recordAliases'].values())
    published = []
    for slug in SLUGS:
        database = script_data(DIST / (slug + '-data.js'), 'window.EXHIBIT_DB=')
        records = database['records']
        assert records == json.loads((DIST / (slug + '-records.json')).read_text(encoding='utf-8'))['records']
        assert len(records) == database['metadata']['recordCount']
        province = database['metadata']['name']
        assert len(records) == source['provinceStatistics'][province]['合计']
        assert database['metadata']['recordCityCount'] == len({r['city'] for r in records})
        for name in CATEGORIES:
            assert sum(r['category'] == name for r in records) == source['provinceStatistics'][province][name]
        for record in records:
            assert all(record[k] == by_id[record['id']][k] for k in FIELDS)
            assert record['originalAddress'] == record['address']
            city = next(f for f in database['cities']['features'] if f['properties']['name'] == record['city'])
            if record['longitude'] is not None:
                assert record['coordinateSource'] and contains([record['longitude'], record['latitude']], city['geometry'])
        published.extend(records)
    assert len(published) == len(expected) and {r['id'] for r in published} == set(by_id)
    registry = script_data(DIST / 'coordinate-registry.js', 'window.COORDINATE_REGISTRY=')
    entities = script_data(DIST / 'entity-registry.js', 'window.HERITAGE_ENTITIES=')
    reviews = script_data(DIST / 'coordinate-reviews.js', 'window.COORDINATE_REVIEWS=')
    candidates = script_data(DIST / 'geography-candidates.js', 'window.GEOGRAPHY_CANDIDATES=')
    assert set(registry) == set(by_id) == set(entities['bindings'])
    assert set(reviews) <= set(by_id) and set(candidates['records']) <= set(by_id)
    images = json.loads((ROOT / 'image-associations.json').read_text(encoding='utf-8'))
    assert set(images['bindings']) <= set(by_id)
    for binding in images['bindings'].values():
        assert binding['asset_id'] in images['assets']
        assert (DIST / images['assets'][binding['asset_id']]['file']).is_file()
    museum = script_data(DIST / 'museum-catalog.js', 'window.MUSEUM=')
    assert museum['stats']['total'] == len(expected)
    assert museum['sourceNames'] == [source['filename']]
    for place in museum['featured']:
        assert place['id'] in by_id and all(place[k] == by_id[place['id']][k] for k in FIELDS)
    for hero in museum['heroes']:
        assert set(hero['records']) <= set(by_id)
    study = script_data(DIST / 'study-route-data.js', 'window.STUDY_ROUTE_CATALOG=')
    assert {r['id'] for r in study['records']} == set(by_id)
    assert study['metadata']['sourceRecordCount'] == len(expected)
    assert study['metadata']['availableCount'] == sum(bool(r['routeLocation']['coordinates']) for r in study['records'])
    for record in study['records']:
        assert all(record[k] == by_id[record['id']][k] for k in ['name', 'region', 'kind', 'background', 'status'])
    for page in DIST.glob('*.html'):
        text = page.read_text(encoding='utf-8')
        assert '{{' not in text
        assert not re.search(r'991\s*条|592\s*条|399\s*条|两份来源|市县级以上台账', text), page.name
        for ref in re.findall(r'(?:src|href)="([^"?#]+\.(?:js|css))', text):
            if not ref.startswith(('http:', 'https:', '//')):
                assert (DIST / ref).is_file(), (page.name, ref)
    result = {'status': 'passed', 'sourceRecords': len(expected), 'cities': len(source['cityStatistics']),
              'regions': museum['stats']['regions'], 'categories': dict(collections.Counter(r['category'] for r in published)),
              'studyRoute': study['metadata'], 'legacyAliases': len(atlas['recordAliases'])}
    print(json.dumps(result, ensure_ascii=False))


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
