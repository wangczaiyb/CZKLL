/* Five display categories follow the final workbook; original kinds are retained. */
const EXHIBIT_DESIGN = {
  colors: {red: '#963D3D', background: '#0F1A30', forest: '#697B69', boundary: '#39D8FF', text: '#E7EEF7', secondary: '#A7B7CB'},
  categories: [
    {id: 'site', name: '遗址遗迹', color: '#76252D', chart: '#963D3D', symbol: '⌂'},
    {id: 'cemetery', name: '烈士陵园', color: '#B99A65', chart: '#B99A65', symbol: '▰'},
    {id: 'museum', name: '展馆场馆', color: '#8B7269', chart: '#8B7269', symbol: '▤'},
    {id: 'facility', name: '纪念设施', color: '#697B69', chart: '#697B69', symbol: '▴'},
    {id: 'other', name: '其它', color: '#9C9689', chart: '#9C9689', symbol: '···'}
  ],
  classify(kind = '') {
    if (/遗址|密营|根据地/.test(kind)) return 'site';
    if (/陵园|烈士墓|合葬墓/.test(kind)) return 'cemetery';
    if (/馆/.test(kind)) return 'museum';
    if (/纪念|碑|塔/.test(kind)) return 'facility';
    return 'other';
  },
  category(kind) {
    return this.categories.find(category => category.id === this.classify(kind));
  }
};
EXHIBIT_DESIGN.kindMap = Object.fromEntries(EXHIBIT_DB.records.map(record => [record.kind, EXHIBIT_DESIGN.classify(record.kind)]));
window.EXHIBIT_DESIGN = EXHIBIT_DESIGN;
