import test from 'node:test';
import assert from 'node:assert/strict';
import { UNITS, convertUnit, findPair } from '../js/lib/units.js';
import { parseNumber, plain, pretty, convertBase, toRoman, fromRoman, toWords } from '../js/lib/numbers.js';
import { CASES, ENCODINGS, recode, toMorse, fromMorse, countText } from '../js/lib/text.js';
import { parseCSV, toCSV, rowsToObjects, dataToRows, toXML } from '../js/lib/data.js';
import { parseColor, allFormats, contrast, toHex } from '../js/lib/color.js';
import { zonedToUtc, offsetMinutes, dateDiff, addToDate, parseTimestamp } from '../js/lib/time.js';

const near = (a, b, tol = 1e-5) => assert.ok(Math.abs(a - b) <= Math.abs(b) * tol + 1e-12, `${a} is not ${b}`);

test('known unit conversions', () => {
  for (const [cat, x, from, to, want] of [
    ['length', 1, 'in', 'cm', 2.54], ['length', 26.2188, 'mi', 'km', 42.195], ['weight', 1, 'kg', 'lb', 2.2046226],
    ['weight', 1, 'st', 'lb', 14], ['temperature', -40, '°C', '°F', -40], ['temperature', 100, '°C', '°F', 212], ['temperature', 0, 'K', '°C', -273.15],
    ['temperature', 32, '°F', '°R', 491.67], ['area', 1, 'ac', 'ft²', 43560], ['area', 1, 'mi²', 'ac', 640], ['volume', 1, 'gal', 'L', 3.785411784],
    ['volume', 1, 'cup', 'tbsp', 16], ['volume', 1, 'UK pt', 'mL', 568.26125], ['volume', 1, 'ft³', 'in³', 1728], ['speed', 60, 'mph', 'km/h', 96.56064],
    ['duration', 1, 'wk', 'h', 168], ['data', 1, 'GiB', 'MiB', 1024], ['datarate', 100, 'Mbps', 'MB/s', 12.5], ['pressure', 1, 'atm', 'psi', 14.695949],
    ['pressure', 760, 'mmHg', 'atm', 1], ['energy', 1, 'kWh', 'kJ', 3600], ['energy', 1, 'BTU', 'ft·lb', 778.16926], ['power', 1, 'hp', 'W', 745.69987], ['power', 1, 'PS', 'W', 735.49875],
    ['fuel', 30, 'mpg', 'L/100 km', 7.8404861], ['fuel', 5, 'L/100 km', 'km/L', 20], ['force', 1, 'lbf', 'N', 4.4482216], ['torque', 1, 'lb·ft', 'N·m', 1.3558179],
    ['torque', 1, 'lb·ft', 'lb·in', 12], ['angle', 180, '°', 'rad', Math.PI], ['frequency', 50, 'Hz', 'rpm', 3000], ['density', 1, 'g/cm³', 'lb/ft³', 62.427961], ['density', 1, 'g/cm³', 'lb/gal', 8.3454045],
  ]) near(convertUnit(cat, x, from, to), want);
});

test('every unit converts there and back, and default pairs exist', () => {
  for (const [cat, c] of Object.entries(UNITS)) {
    assert.ok(c.pair.every((p) => c.units.some((u) => u.id === p)), cat);
    assert.equal(new Set(c.units.map((u) => u.id)).size, c.units.length);
    for (const a of c.units) for (const b of c.units) near(convertUnit(cat, convertUnit(cat, 7, a.id, b.id), b.id, a.id), 7, 1e-6);
  }
});

test('typed unit names', () => {
  const p = (a, b) => { const r = findPair(a, b); return r && `${r.cat}:${r.from}:${r.to}`; };
  assert.equal(p('km', 'miles'), 'length:km:mi');
  assert.equal(p('oz', 'ml'), 'volume:fl oz:mL');
  assert.equal(p('oz', 'grams'), 'weight:oz:g');
  assert.equal(p('f', 'c'), 'temperature:°F:°C');
  assert.equal(p('MB', 'GB'), 'data:MB:GB');
  assert.equal(p('Mbps', 'MB/s'), 'datarate:Mbps:MB/s');
  assert.equal(p('feet', 'm'), 'length:ft:m');
  assert.equal(p('pounds', 'kgs'), 'weight:lb:kg');
  assert.equal(p('jpg', 'png'), null);
  assert.equal(p('km', 'kg'), null);
});

test('numbers are read the way people type them', () => {
  for (const [s, n] of [['1,500', 1500], ['1,00,000', 100000], ['3,5', 3.5], ['1.500,75', 1500.75], ['5 1/2', 5.5], ['-1/4', -0.25], ['1e3', 1000], ['0,125', 0.125], ['.5', 0.5], ['1 000', 1000], ['12.', 12]]) assert.equal(parseNumber(s), n, s);
  for (const s of ['', 'abc', '1/0', '1.2.3', '--1', '1,2,3']) assert.ok(Number.isNaN(parseNumber(s)), s);
  assert.equal(plain(0.1 + 0.2), '0.3'); assert.equal(plain(100), '100'); assert.equal(plain(1234567.891), '1234567.891');
  assert.equal(pretty(1234567.891), '1,234,568'); assert.equal(pretty(1e-9), '1 × 10⁻⁹'); assert.equal(plain(1e20), '1e20'); assert.equal(pretty(9.4607e15), '9.4607 × 10¹⁵');
});

test('number systems', () => {
  assert.equal(convertBase('0xFF', 16, 2), '11111111');
  assert.equal(convertBase('123456789012345678901234567890', 10, 16), '18EE90FF6C373E0EE4E3F0AD2');
  assert.throws(() => convertBase('12', 2, 10));
  for (let i = 1; i < 4000; i++) assert.equal(fromRoman(toRoman(i)), i);
  assert.throws(() => fromRoman('IIII')); assert.throws(() => toRoman(4000));
  assert.equal(toWords('1250.75'), 'one thousand two hundred and fifty point seven five');
  assert.equal(toWords('1000001'), 'one million and one');
  assert.equal(toWords('12345678', 'indian'), 'one crore twenty-three lakh forty-five thousand six hundred and seventy-eight');
  assert.equal(toWords('0'), 'zero');
});

test('text round trips', () => {
  const s = 'Héllo & <wörld> “🚀” 100% \n it\'s';
  for (const k of Object.keys(ENCODINGS)) assert.equal(recode(recode(s, 'text', k), k, 'text'), s, k);
  assert.equal(recode('SGk=', 'base64', 'hex'), '48 69');
  assert.equal(recode('4869', 'hex', 'text'), 'Hi');
  assert.throws(() => recode('a*b', 'base64', 'text'));
  assert.equal(fromMorse(toMorse('SOS help me')), 'SOS HELP ME'); assert.equal(toMorse('SOS'), '... --- ...');
  assert.equal(CASES.snake[1]('Hello worldWide XMLFile'), 'hello_world_wide_xml_file');
  assert.equal(CASES.title[1]('the lord of the rings'), 'The Lord of the Rings');
  assert.equal(CASES.sentence[1]('HELLO THERE. HOW ARE YOU? i am ok'), 'Hello there. How are you? I am ok');
  assert.deepEqual(countText("don't stop\nnow"), { words: 3, characters: 14, lines: 2 });
});

test('tables', () => {
  const rows = [['name', 'note'], ['Ann', 'says "hi", ok'], ['Bo', 'two\nlines'], ['', ' pad ']];
  assert.deepEqual(parseCSV(toCSV(rows)), rows);
  assert.deepEqual(parseCSV('a;b\n1;2'), [['a', 'b'], ['1', '2']]);
  assert.throws(() => parseCSV('a,"b'));
  assert.deepEqual(rowsToObjects([['id', 'n', 'n'], ['007', '1.5', 'true']]), [{ id: '007', n: 1.5, n_2: true }]);
  assert.deepEqual(dataToRows({ people: [{ a: 1, b: { c: 2 } }, { a: 3 }] }), [['a', 'b.c'], [1, 2], [3, '']]);
  assert.match(toXML([{ 'full name': 'A&B' }]), /<root>\n {2}<item>\n {4}<full_name>A&amp;B<\/full_name>/);
});

test('colours', () => {
  const f = Object.fromEntries(allFormats(parseColor('#1e90ff')));
  assert.deepEqual([f.RGB, f.HSL, f.CMYK], ['rgb(30, 144, 255)', 'hsl(210, 100%, 56%)', 'cmyk(88%, 44%, 0%, 0%)']);
  assert.equal(f.OKLCH, 'oklch(65.2% 0.19 253.2)');
  for (const s of ['rgb(30, 144, 255)', 'rgb(30 144 255)', '1e90ff', 'hsv(209.6, 88.24%, 100%)', 'oklch(65.2% 0.1896 253.3)']) {
    const [a, b] = [parseColor(s), parseColor('#1e90ff')]; for (const k of 'rgb') assert.ok(Math.abs(a[k] - b[k]) < 0.01, s);
  }
  assert.equal(toHex(parseColor('#f00a')), '#ff0000aa');
  assert.throws(() => parseColor('blurple'));
  assert.equal(contrast(parseColor('#000'), parseColor('#fff')), 21);
});

test('time zones and dates', () => {
  assert.equal(new Date(zonedToUtc('2026-07-01T09:00', 'America/New_York')).toISOString(), '2026-07-01T13:00:00.000Z');
  assert.equal(new Date(zonedToUtc('2026-01-01T09:00', 'Asia/Kolkata')).toISOString(), '2026-01-01T03:30:00.000Z');
  assert.equal(new Date(zonedToUtc('2026-03-08T02:30', 'America/New_York')).toISOString(), '2026-03-08T07:30:00.000Z');
  assert.equal(new Date(zonedToUtc('2026-03-08T12:00', 'America/New_York')).toISOString(), '2026-03-08T16:00:00.000Z');
  assert.equal(offsetMinutes(Date.UTC(2026, 0, 1), 'Asia/Kathmandu'), 345);
  const d = dateDiff('2024-01-31', '2024-03-01');
  assert.deepEqual([d.total, d.months, d.days, d.weekdays], [30, 1, 1, 22]);
  assert.equal(dateDiff('2000-02-29', '2026-02-28').years, 25);
  assert.equal(addToDate('2024-01-31', 1, 'months'), '2024-02-29');
  assert.equal(parseTimestamp('1767225600').ms, Date.UTC(2026, 0, 1)); assert.equal(parseTimestamp('1767225600000').unit, 'milliseconds');
});

test('what changed between two texts and tables', async () => {
  const D = await import('../js/lib/diff.js');
  assert.deepEqual(D.diff(['a', 'b', 'c'], ['a', 'x', 'c', 'd']), [['=', 0, 0], ['-', 1, -1], ['+', -1, 1], ['=', 2, 2], ['+', -1, 3]]);
  assert.deepEqual(D.words('width 200 mm', 'width 250 mm'), [[['width ', false], ['200', true], [' mm', false]], [['width ', false], ['250', true], [' mm', false]]]);
  const x = Array.from({ length: 20000 }, (_, i) => `line ${i % 7 ? i : ''}`), y = x.flatMap((l, i) => (i % 900 === 5 ? [] : i % 1100 === 8 ? [l, 'new'] : [l])), o = D.diff(x, y); // long files take another way
  assert.deepEqual([o.filter((e) => e[0] === '-').length, o.filter((e) => e[0] === '+').length], [23, 19]);
  assert.equal(D.diffLines(['a  b'], ['a b'], { spaces: true })[0].same.length, 1);
  const t = D.diffTable([['id', 'name'], ['1', 'Tea'], ['2', 'Milk'], ['3', 'Rice']], [['id', 'unit', 'name'], ['1', 'g', 'Tea'], ['2', 'l', 'Milk 2%'], ['4', 'g', 'Dal']]);
  assert.deepEqual(t.cols, [[0, 0], [-1, 1], [1, 2]]); assert.deepEqual(t.blocks[1].pairs, [[2, 2], [3, -1], [-1, 3]]);
});

test('what changed between two drawings', async () => {
  const A = await import('../vendor/acad-ts/acad-ts.mjs'), { compareDrawings } = await import('../js/lib/cad-diff.js');
  const make = (list, x = 0) => { const d = new A.CadDocument(); for (const [a, b, c, e] of list) { const l = new A.Line(); l.startPoint = new A.XYZ(a + x, b, 0); l.endPoint = new A.XYZ(c + x, e, 0); d.modelSpace.entities.add(l); } return d; };
  const plan = Array.from({ length: 12 }, (_, i) => [i * 10, i * i, 200 + i * 7, i * 31]), types = (r) => r.changes.map((c) => c.type);
  assert.deepEqual(types(compareDrawings(make(plan), make(plan.map(([a, b, c, d]) => [c, d, a, b])))), []); // drawn the other way round
  assert.deepEqual(types(compareDrawings(make(plan), make(plan.slice(1)))), ['old']);
  assert.deepEqual(types(compareDrawings(make(plan), make([...plan, [500, 5, 600, 5]]))), ['new']);
  assert.match(compareDrawings(make([[0, 0, 300, 0], [0, 9, 9, 9]]), make([[0, 0, 360, 0], [0, 9, 9, 9]])).changes[0].text, /length was 300, now 360/);
  const r = compareDrawings(make(plan), make(plan.slice(1), 5000)); assert.deepEqual(types(r), ['old']); assert.match(r.notes[0], /moved by 5000, 0/);
});

test('sizes next to a person', async () => {
  const S = await import('../js/lib/scene.js'), near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
  near(S.parseSize('5\'11"'), 1.8034); near(S.parseSize('5 ft 11 in'), 1.8034); near(S.parseSize('1.8 m'), 1.8); near(S.parseSize('1,8', 'm'), 1.8); near(S.parseSize('1,200', 'mm'), 1.2); near(S.parseSize('6', 'ft'), 1.8288);
  for (const t of ['', 'abc', '5 kg', '-3']) assert.ok(Number.isNaN(S.parseSize(t)), t);
  assert.equal(S.sizeText(1.8034, 'ft'), '5 ft 11 in'); assert.equal(S.sizeText(0.3048, 'ft'), '1 ft'); assert.equal(S.sizeText(1.7, 'ft', true), '5 ft 7 in'); assert.equal(S.otherSystem(2.5, 'cm'), '8 ft 2.4 in');
  assert.match(S.describe(2.55, 0, 1.7), /1\.5 times as tall/); assert.match(S.describe(0.5, 0, 1.7), /knee/); assert.match(S.describe(0, 17, 1.7), /10 people/); assert.equal(S.nearest(11), 'bus');
});

test('hand sketches become exact drawings', async () => {
  const { trace, place } = await import('../js/lib/sketch.js'), { enginePlan, paper } = await import('./sketch-maker.mjs');
  for (const [seed, tilt, dark] of [[7, 0.05, 0.2], [99, -0.08, 0.2], [5, 0.02, 0.8]]) {
    const d = place(trace({ ...enginePlan({ seed }).photo(tilt, dark), mode: 'engineer' }).shapes, 1000), of = (k) => d.shapes.filter((s) => s[k]), near = (a, b, t, what) => assert.ok(Math.abs(a - b) < t, `${what}: ${a} is not ${b}`);
    assert.deepEqual([of('line').length, of('arc').length, of('circle').length, d.shapes.length], [9, 2, 2, 13]);
    const c = of('circle').map((s) => s.circle.r).sort((a, b) => a - b); near(c[0], 60, 2, 'small circle'); near(c[1], 120, 2, 'large circle'); near(d.h, 700, 6, 'height');
    const flat = of('line').filter(({ line: [a, b] }) => Math.abs(a[0] - b[0]) < 1e-3 || Math.abs(a[1] - b[1]) < 1e-3).length; assert.equal(flat, 8, 'level and upright lines are exact');
    const ends = [...of('line').map((s) => s.line), ...of('arc').map((s) => [s.arc[0], s.arc[2]])].flat(); assert.equal(ends.filter((p) => ends.filter((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-3).length === 2).length, 18, 'corners are closed');
  }
  const p = paper(900, 700); p.fill((x, y) => Math.hypot(x - 450, y - 350) < 250 && Math.hypot(x - 450, y - 350) > 120); const s = trace({ ...p.photo(), mode: 'solid' }).shapes; assert.equal(s.length, 1); assert.equal(s[0].solid.length, 2);
  { // a plan with thick walls: one clean outline with two rooms, and thin furniture
    const f = paper(1200, 900), at = (x, y, a, b, c, d) => x > a && x < c && y > b && y < d; f.fill((x, y) => at(x, y, 150, 150, 1050, 750) && !(at(x, y, 170, 170, 590, 730) || at(x, y, 610, 170, 1030, 730))); f.line([250, 250], [450, 250]); f.line([450, 250], [450, 400]); f.line([450, 400], [250, 400]); f.line([250, 400], [250, 250]); f.line([700, 300], [900, 300]);
    const g = trace({ ...f.photo(0.03), mode: 'engineer' }).shapes, w = g.filter((q) => q.wall); assert.equal(w.length, 1); assert.deepEqual(w[0].wall.map((l) => l.length), [4, 4, 4]); assert.equal(g.filter((q) => q.line).length, 5);
  }
  assert.throws(() => trace({ ...paper(600, 400).photo(), mode: 'engineer' }), /No drawing was found/);
});

test('every converter has its own up-to-date page', async () => {
  const { build } = await import('../tools/build-pages.mjs'), { PATHS, pageOf, oldLink, href, BASE } = await import('../js/paths.js'), { TOOLS } = await import('../js/registry.js'), { readFile } = await import('node:fs/promises');
  for (const [f, text] of Object.entries(await build())) assert.equal(await readFile(new URL(`../${f}`, import.meta.url), 'utf8').catch(() => ''), text, `${f} is old. Run: node tools/build-pages.mjs`);
  assert.deepEqual(TOOLS.filter((t) => !PATHS[t.id]), []); const all = Object.values(PATHS); for (const i of [0, 1]) assert.equal(new Set(all.map((x) => x[i])).size, all.length); for (const [slug, title] of all) { assert.match(slug, /^[a-z0-9-]+$/); assert.ok(title.length <= 52, title); }
  assert.equal(pageOf(href('length')), 'length'); assert.equal(pageOf(`${BASE}length-converter`), 'length'); assert.equal(pageOf(BASE), ''); assert.equal(pageOf(`${BASE}nope/`), null);
  assert.equal(oldLink('#/length?v=5&from=cm'), `${BASE}length-converter/?v=5&from=cm`); assert.equal(oldLink('#/c/units'), `${BASE}unit-converters/`); assert.equal(oldLink('#/'), BASE); assert.equal(oldLink('#/nope'), null); assert.equal(oldLink('#main'), null);
});
