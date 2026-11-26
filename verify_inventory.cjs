const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = __dirname;
const source = JSON.parse(fs.readFileSync(path.join(root, 'inventory-source.json'), 'utf8'));
const slugs = ['heilongjiang', 'jilin', 'liaoning', 'neimenggu'];
const run = (context, file) => vm.runInContext(fs.readFileSync(path.join(root, 'dist', file), 'utf8'), context, {filename:file});
const context = vm.createContext({window:{}, URLSearchParams, location:{search:''}, structuredClone, crypto:{randomUUID:()=> 'test-route'}});
context.window = context;
run(context, 'data.js'); run(context, 'museum-catalog.js'); run(context, 'entity-registry.js');
run(context, 'coordinate-reviews.js'); run(context, 'geography-candidates.js'); run(context, 'heritage-records.js');
run(context, 'study-route-store.js');
let checked = 0;
for (const slug of slugs) {
  run(context, slug + '-data.js');
  // The design script declares a top-level const, so isolate it per province.
  const region = vm.createContext({...context, window:undefined}); region.window = region;
  run(region, 'exhibit-design.js'); run(region, 'exhibit-store.js');
  const store = new region.ExhibitStore(region.EXHIBIT_DB);
  const expected = source.provinceStatistics[region.EXHIBIT_DB.metadata.name];
  assert.equal(store.matching().length, expected['合计']);
  for (const category of region.EXHIBIT_DESIGN.categories) {
    store.setFilter('category', category.id);
    assert.equal(store.matching().length, expected[category.name]);
    checked++;
  }
  store.reset();
  if (slug === 'heilongjiang') {
    store.setFilter('query', '抗联干部王永昌养伤地');
    assert.equal(store.matching().length, 1);
    assert.equal(store.matching()[0].address, '克东县玉岗镇福禄村西北200米处');
    store.setFilter('query', '寒葱河抗联密营遗址');
    assert.equal(store.matching()[0].city, '牡丹江市');
    store.setFilter('city', '伊春市'); assert.equal(store.matching().length, 0);
  }
}
const catalogContext = vm.createContext({window:{}}); catalogContext.window = catalogContext;
run(catalogContext, 'study-route-data.js');
const catalog = catalogContext.STUDY_ROUTE_CATALOG.records;
const byId = new Map(catalog.map(record => [record.id, record]));
const aliases = Object.entries(context.ATLAS.recordAliases);
const [legacy, current] = aliases[0];
const route = context.StudyRoutes.normalize({stop_ids:[legacy, current, 'removed-source-record'], route_segments:[]}, byId);
assert.equal(route.stop_ids.length, 2);
assert.equal(route.stop_ids[0], current);
assert.equal(route.unknown_stop_ids[0], 'removed-source-record');
context.StudyRoutes.reconcile(route, byId);
assert.equal(route.route_status, 'partial');
assert.equal(route.route_segments[0].status, 'unavailable');
console.log(JSON.stringify({status:'passed', categoryFilters:checked, legacyRouteMigration:true, removedStopsRetained:true}));
