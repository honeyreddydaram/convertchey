// Unit tables. Every unit is [id, name, factor to the base unit, other spellings].
// Temperature and fuel economy are not simple multiples, so they carry functions instead.

const table = (rows) => rows.map(([id, name, f, alias = '']) => ({
  id, name,
  toBase: typeof f === 'number' ? (x) => x * f : f[0],
  fromBase: typeof f === 'number' ? (x) => x / f : f[1],
  factor: typeof f === 'number' ? f : null,
  alias: alias.split(',').map((s) => s.trim()).filter(Boolean),
}));

const inv = (k) => [(x) => k / x, (x) => k / x];
const FT = 0.3048, LB = 0.45359237, GAL = 3.785411784, UKGAL = 4.54609, G = 9.80665;

export const UNITS = {
  length: {
    title: 'Length and distance', pair: ['cm', 'in'], value: 10,
    units: table([
      ['nm', 'Nanometres', 1e-9, 'nanometer,nanometre'],
      ['µm', 'Micrometres', 1e-6, 'um,micron,micrometer,micrometre'],
      ['mm', 'Millimetres', 1e-3, 'millimeter,millimetre'],
      ['cm', 'Centimetres', 0.01, 'centimeter,centimetre'],
      ['m', 'Metres', 1, 'meter,metre'],
      ['km', 'Kilometres', 1000, 'kilometer,kilometre,kms'],
      ['in', 'Inches', 0.0254, 'inch,inches,"'],
      ['ft', 'Feet', FT, "foot,feet,'"],
      ['yd', 'Yards', 0.9144, 'yard'],
      ['mi', 'Miles', 1609.344, 'mile'],
      ['nmi', 'Nautical miles', 1852, 'nautical mile'],
      ['ly', 'Light years', 9460730472580800, 'light year,lightyear'],
    ]),
  },
  weight: {
    title: 'Weight and mass', pair: ['kg', 'lb'], value: 1,
    units: table([
      ['mg', 'Milligrams', 1e-6, 'milligram'],
      ['g', 'Grams', 1e-3, 'gram,gm,gms'],
      ['kg', 'Kilograms', 1, 'kilogram,kilo,kgs'],
      ['t', 'Tonnes (metric)', 1000, 'tonne,metric ton'],
      ['oz', 'Ounces', LB / 16, 'ounce'],
      ['lb', 'Pounds', LB, 'pound,lbs'],
      ['st', 'Stone', LB * 14, 'stone'],
      ['ton', 'US tons (short)', LB * 2000, 'short ton,us ton'],
      ['lton', 'UK tons (long)', LB * 2240, 'long ton,uk ton'],
      ['ct', 'Carats', 0.0002, 'carat'],
      ['tola', 'Tolas', 0.0116638038, 'tola'],
    ]),
  },
  temperature: {
    title: 'Temperature', pair: ['°C', '°F'], value: 20, negative: true,
    units: table([
      ['°C', 'Celsius', [(x) => x, (x) => x], 'c,celsius,centigrade,degc'],
      ['°F', 'Fahrenheit', [(x) => (x - 32) * 5 / 9, (x) => x * 9 / 5 + 32], 'f,fahrenheit,degf'],
      ['K', 'Kelvin', [(x) => x - 273.15, (x) => x + 273.15], 'kelvin'],
      ['°R', 'Rankine', [(x) => x * 5 / 9 - 273.15, (x) => (x + 273.15) * 9 / 5], 'rankine'],
    ]),
  },
  area: {
    title: 'Area', pair: ['m²', 'ft²'], value: 100,
    units: table([
      ['mm²', 'Square millimetres', 1e-6, 'mm2,sq mm'],
      ['cm²', 'Square centimetres', 1e-4, 'cm2,sq cm'],
      ['m²', 'Square metres', 1, 'm2,sq m,sqm,square meter,square metre'],
      ['ha', 'Hectares', 1e4, 'hectare'],
      ['km²', 'Square kilometres', 1e6, 'km2,sq km,square kilometer,square kilometre'],
      ['in²', 'Square inches', 0.0254 ** 2, 'in2,sq in,square inch,square inches'],
      ['ft²', 'Square feet', FT ** 2, 'ft2,sq ft,sqft,square foot,square feet'],
      ['yd²', 'Square yards', 0.9144 ** 2, 'yd2,sq yd,square yard'],
      ['ac', 'Acres', 4046.8564224, 'acre'],
      ['mi²', 'Square miles', 1609.344 ** 2, 'mi2,sq mi,square mile'],
    ]),
  },
  volume: {
    title: 'Volume', pair: ['L', 'gal'], value: 1,
    units: table([
      ['mL', 'Millilitres', 1e-3, 'ml,milliliter,millilitre,cc'],
      ['cL', 'Centilitres', 1e-2, 'cl,centiliter,centilitre'],
      ['L', 'Litres', 1, 'l,liter,litre,ltr'],
      ['m³', 'Cubic metres', 1000, 'm3,cubic meter,cubic metre'],
      ['tsp', 'Teaspoons (US)', GAL / 768, 'teaspoon'],
      ['tbsp', 'Tablespoons (US)', GAL / 256, 'tablespoon'],
      ['fl oz', 'Fluid ounces (US)', GAL / 128, 'floz,fluid ounce'],
      ['cup', 'Cups (US)', GAL / 16, 'cup'],
      ['pt', 'Pints (US)', GAL / 8, 'pint'],
      ['qt', 'Quarts (US)', GAL / 4, 'quart'],
      ['gal', 'Gallons (US)', GAL, 'gallon,us gallon'],
      ['UK fl oz', 'Fluid ounces (UK)', UKGAL / 160, 'imperial fluid ounce'],
      ['UK pt', 'Pints (UK)', UKGAL / 8, 'uk pint,imperial pint'],
      ['UK gal', 'Gallons (UK)', UKGAL, 'uk gallon,imperial gallon'],
      ['in³', 'Cubic inches', 0.016387064, 'in3,cubic inch,cubic inches'],
      ['ft³', 'Cubic feet', 28.316846592, 'ft3,cubic foot,cubic feet'],
    ]),
  },
  speed: {
    title: 'Speed', pair: ['km/h', 'mph'], value: 100,
    units: table([
      ['m/s', 'Metres per second', 1, 'mps,meters per second,metres per second'],
      ['km/h', 'Kilometres per hour', 1 / 3.6, 'kmh,kph,kmph,kilometers per hour,kilometres per hour'],
      ['mph', 'Miles per hour', 0.44704, 'mi/h,miles per hour'],
      ['kn', 'Knots', 1852 / 3600, 'knot,kt,kts'],
      ['ft/s', 'Feet per second', FT, 'fps,feet per second'],
      ['Mach', 'Mach (sea level, 15 °C)', 340.294, 'mach'],
    ]),
  },
  duration: {
    title: 'Time', pair: ['h', 'min'], value: 1,
    units: table([
      ['ns', 'Nanoseconds', 1e-9, 'nanosecond'],
      ['µs', 'Microseconds', 1e-6, 'us,microsecond'],
      ['ms', 'Milliseconds', 1e-3, 'millisecond'],
      ['s', 'Seconds', 1, 'sec,secs,second'],
      ['min', 'Minutes', 60, 'mins,minute'],
      ['h', 'Hours', 3600, 'hr,hrs,hour'],
      ['d', 'Days', 86400, 'day'],
      ['wk', 'Weeks', 604800, 'week'],
      ['mo', 'Months (average)', 2629746, 'month'],
      ['yr', 'Years (average)', 31556952, 'year,y'],
      ['decade', 'Decades', 315569520, 'decade'],
      ['century', 'Centuries', 3155695200, 'century,centuries'],
    ]),
  },
  data: {
    title: 'Data size', pair: ['GB', 'MB'], value: 1,
    units: table([
      ['bit', 'Bits', 0.125, 'bits'],
      ['B', 'Bytes', 1, 'byte'],
      ['kB', 'Kilobytes (1000)', 1e3, 'KB,kb,kilobyte'],
      ['MB', 'Megabytes (1000²)', 1e6, 'mb,megabyte'],
      ['GB', 'Gigabytes (1000³)', 1e9, 'gb,gigabyte'],
      ['TB', 'Terabytes (1000⁴)', 1e12, 'tb,terabyte'],
      ['PB', 'Petabytes (1000⁵)', 1e15, 'pb,petabyte'],
      ['KiB', 'Kibibytes (1024)', 1024, 'kib,kibibyte'],
      ['MiB', 'Mebibytes (1024²)', 1024 ** 2, 'mib,mebibyte'],
      ['GiB', 'Gibibytes (1024³)', 1024 ** 3, 'gib,gibibyte'],
      ['TiB', 'Tebibytes (1024⁴)', 1024 ** 4, 'tib,tebibyte'],
    ]),
  },
  datarate: {
    title: 'Internet speed', pair: ['Mbps', 'MB/s'], value: 100,
    units: table([
      ['kbps', 'Kilobits per second', 1e3, 'kbit/s,kb/s'],
      ['Mbps', 'Megabits per second', 1e6, 'mbps,mbit/s,Mb/s'],
      ['Gbps', 'Gigabits per second', 1e9, 'gbps,gbit/s,Gb/s'],
      ['kB/s', 'Kilobytes per second', 8e3, 'KB/s'],
      ['MB/s', 'Megabytes per second', 8e6, 'megabytes per second'],
      ['GB/s', 'Gigabytes per second', 8e9, 'gigabytes per second'],
    ]),
  },
  pressure: {
    title: 'Pressure', pair: ['bar', 'psi'], value: 1,
    units: table([
      ['Pa', 'Pascals', 1, 'pa,pascal'],
      ['hPa', 'Hectopascals / millibars', 100, 'hpa,mbar,millibar'],
      ['kPa', 'Kilopascals', 1000, 'kpa,kilopascal'],
      ['MPa', 'Megapascals', 1e6, 'mpa,megapascal'],
      ['bar', 'Bar', 1e5, 'bars'],
      ['psi', 'Pounds per square inch', LB * G / 0.0254 ** 2, 'pounds per square inch'],
      ['atm', 'Atmospheres', 101325, 'atmosphere'],
      ['mmHg', 'Millimetres of mercury', 133.322387415, 'mmhg'],
      ['inHg', 'Inches of mercury', 3386.388640341, 'inhg'],
    ]),
  },
  energy: {
    title: 'Energy', pair: ['kcal', 'kJ'], value: 100,
    units: table([
      ['J', 'Joules', 1, 'j,joule'],
      ['kJ', 'Kilojoules', 1000, 'kj,kilojoule'],
      ['cal', 'Calories (small)', 4.184, 'gram calorie'],
      ['kcal', 'Food calories (kcal)', 4184, 'calorie,kilocalorie,food calorie'],
      ['Wh', 'Watt-hours', 3600, 'wh,watt hour'],
      ['kWh', 'Kilowatt-hours', 3.6e6, 'kwh,kilowatt hour,unit of electricity'],
      ['BTU', 'British thermal units', 1055.05585262, 'btu'],
      ['ft·lb', 'Foot-pounds', FT * LB * G, 'ft-lb,foot pound'],
      ['eV', 'Electronvolts', 1.602176634e-19, 'ev,electronvolt'],
    ]),
  },
  power: {
    title: 'Power', pair: ['kW', 'hp'], value: 100,
    units: table([
      ['W', 'Watts', 1, 'w,watt'],
      ['kW', 'Kilowatts', 1000, 'kw,kilowatt'],
      ['MW', 'Megawatts', 1e6, 'megawatt'],
      ['hp', 'Horsepower (mechanical)', 550 * FT * LB * G, 'horsepower,bhp'],
      ['PS', 'Horsepower (metric)', 75 * G, 'ps,metric horsepower,cv'],
      ['BTU/h', 'BTU per hour', 1055.05585262 / 3600, 'btu/h,btu per hour'],
      ['TR', 'Tons of refrigeration', 12000 * 1055.05585262 / 3600, 'ton of refrigeration'],
    ]),
  },
  fuel: {
    title: 'Fuel economy', pair: ['L/100 km', 'mpg'], value: 7,
    units: table([
      ['km/L', 'Kilometres per litre', 1, 'kmpl,km/l,kilometers per liter'],
      ['L/100 km', 'Litres per 100 km', inv(100), 'l/100km,l/100 km'],
      ['mpg', 'Miles per gallon (US)', 1.609344 / GAL, 'us mpg,miles per gallon'],
      ['UK mpg', 'Miles per gallon (UK)', 1.609344 / UKGAL, 'imperial mpg'],
    ]),
  },
  force: {
    title: 'Force', pair: ['N', 'lbf'], value: 10,
    units: table([
      ['N', 'Newtons', 1, 'newton'],
      ['kN', 'Kilonewtons', 1000, 'kn force,kilonewton'],
      ['kgf', 'Kilograms-force', G, 'kilogram force,kp'],
      ['lbf', 'Pounds-force', LB * G, 'pound force'],
      ['dyn', 'Dynes', 1e-5, 'dyne'],
    ]),
  },
  torque: {
    title: 'Torque', pair: ['N·m', 'lb·ft'], value: 100,
    units: table([
      ['N·m', 'Newton-metres', 1, 'nm torque,n-m,newton meter,newton metre'],
      ['kgf·m', 'Kilogram-force metres', G, 'kgm,kg-m'],
      ['lb·ft', 'Pound-feet', LB * G * FT, 'lb-ft,lbft,pound feet'],
      ['lb·in', 'Pound-inches', LB * G * 0.0254, 'lb-in,pound inch,pound inches'],
    ]),
  },
  angle: {
    title: 'Angle', pair: ['°', 'rad'], value: 180, negative: true,
    units: table([
      ['°', 'Degrees', Math.PI / 180, 'deg,degree'],
      ['rad', 'Radians', 1, 'radian'],
      ['grad', 'Gradians', Math.PI / 200, 'gon,gradian'],
      ['′', 'Arcminutes', Math.PI / 10800, 'arcmin,arcminute'],
      ['″', 'Arcseconds', Math.PI / 648000, 'arcsec,arcsecond'],
      ['turn', 'Full turns', 2 * Math.PI, 'revolution,rev'],
    ]),
  },
  frequency: {
    title: 'Frequency', pair: ['Hz', 'rpm'], value: 50,
    units: table([
      ['Hz', 'Hertz', 1, 'hz,hertz'],
      ['kHz', 'Kilohertz', 1e3, 'khz,kilohertz'],
      ['MHz', 'Megahertz', 1e6, 'mhz,megahertz'],
      ['GHz', 'Gigahertz', 1e9, 'ghz,gigahertz'],
      ['rpm', 'Revolutions per minute', 1 / 60, 'revolutions per minute,bpm'],
    ]),
  },
  density: {
    title: 'Density', pair: ['kg/m³', 'lb/ft³'], value: 1000,
    units: table([
      ['kg/m³', 'Kilograms per cubic metre', 1, 'kg/m3'],
      ['g/cm³', 'Grams per cubic centimetre', 1000, 'g/cm3,g/ml'],
      ['lb/ft³', 'Pounds per cubic foot', LB / FT ** 3, 'lb/ft3'],
      ['lb/gal', 'Pounds per US gallon', LB / GAL * 1000, 'ppg'],
    ]),
  },
};

export function convertUnit(cat, x, from, to) {
  const u = UNITS[cat].units;
  const a = u.find((k) => k.id === from), b = u.find((k) => k.id === to);
  return a === b ? x : b.fromBase(a.toBase(x));
}

const singular = (s) => s.replace(/(?<=[a-z]{3})s$/, '');

export function matchUnit(unit, text) {
  const t = text.trim();
  if (unit.id === t) return 3;
  if (unit.alias.includes(t)) return 2.5;
  const low = t.toLowerCase();
  const names = [unit.id, unit.name.replace(/ \(.*/, ''), ...unit.alias].map((n) => n.toLowerCase());
  return names.includes(low) || names.map(singular).includes(singular(low)) ? 2 : 0;
}

// Finds the category in which both spellings make sense: "oz to ml" is volume, "oz to g" is weight.
export function findPair(fromText, toText) {
  let best = null;
  for (const [cat, { units }] of Object.entries(UNITS)) {
    const pick = (t) => units.map((u) => [matchUnit(u, t), u.id]).sort((a, b) => b[0] - a[0])[0];
    let a = pick(fromText), b = pick(toText);
    if (cat === 'volume') {
      if (/^(oz|ounces?)$/i.test(fromText.trim())) a = [1, 'fl oz'];
      if (/^(oz|ounces?)$/i.test(toText.trim())) b = [1, 'fl oz'];
    }
    if (a[0] && b[0] && (!best || a[0] + b[0] > best.score)) best = { cat, from: a[1], to: b[1], score: a[0] + b[0] };
  }
  return best;
}
