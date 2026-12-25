// The web address and the search-engine title of every page.
// After changing this file or pages.js, run: node tools/build-pages.mjs
export const PATHS = {
  all: ['all-converters', 'All free converters in one list'],
  'c/units': ['unit-converters', 'Free unit converters'],
  'c/images': ['image-converters', 'Free image converters'],
  'c/documents': ['document-converters', 'Free PDF, Word and CAD converters'],
  'c/media': ['audio-video-converters', 'Free audio and video converters'],
  'c/data': ['data-converters', 'Free JSON, CSV and Excel converters'],
  'c/text': ['text-tools', 'Free text and code converters'],
  'c/numbers': ['number-converters', 'Free number and currency converters'],
  'c/time': ['date-time-converters', 'Free date and time converters'],
  size: ['size-comparison', 'Size comparison: see any size next to a person'],
  length: ['length-converter', 'Length converter: cm to inches, feet to metres'],
  weight: ['weight-converter', 'Weight converter: kg to lbs, grams to ounces'],
  temperature: ['temperature-converter', 'Temperature converter: Celsius to Fahrenheit'],
  area: ['area-converter', 'Area converter: square metres to square feet'],
  volume: ['volume-converter', 'Volume converter: litres to gallons, ml to cups'],
  speed: ['speed-converter', 'Speed converter: km/h to mph, knots to km/h'],
  duration: ['time-unit-converter', 'Time converter: hours to minutes, days to seconds'],
  data: ['data-size-converter', 'Data size converter: MB to GB, GB to GiB'],
  datarate: ['internet-speed-converter', 'Internet speed converter: Mbps to MB/s'],
  pressure: ['pressure-converter', 'Pressure converter: bar to psi, kPa to psi'],
  energy: ['energy-converter', 'Energy converter: kcal to kJ, kWh to BTU'],
  power: ['power-converter', 'Power converter: kW to hp, tons to kW'],
  fuel: ['fuel-economy-converter', 'Fuel economy converter: L/100 km to mpg, km/L'],
  force: ['force-converter', 'Force converter: newtons to pounds-force, kgf'],
  torque: ['torque-converter', 'Torque converter: Nm to lb-ft, kgf·m to Nm'],
  angle: ['angle-converter', 'Angle converter: degrees to radians'],
  frequency: ['frequency-converter', 'Frequency converter: Hz to rpm, MHz to GHz'],
  density: ['density-converter', 'Density converter: kg/m³ to lb/ft³, g/cm³'],
  cooking: ['cups-to-grams', 'Cups to grams converter for flour, sugar, butter'],
  image: ['image-converter', 'Image converter: HEIC to JPG, PNG, WebP, ICO'],
  'images-to-pdf': ['images-to-pdf', 'Images to PDF: join JPG and PNG into one PDF'],
  'image-to-base64': ['image-to-base64', 'Image to Base64 and data URI converter'],
  colour: ['color-converter', 'Color converter: HEX to RGB, HSL, CMYK, OKLCH'],
  compare: ['compare-two-files', 'Compare two files: DWG, PDF, Word, Excel changes'],
  'pdf-to-images': ['pdf-to-jpg', 'PDF to JPG, PNG or WebP, page by page'],
  'pdf-to-word': ['pdf-to-word', 'PDF to Word or text, with no upload'],
  word: ['word-to-pdf', 'Word to PDF, HTML, Markdown or text'],
  markdown: ['markdown-to-word', 'Markdown to Word, HTML or PDF'],
  'merge-pdf': ['merge-pdf', 'Merge PDF files into one, with no upload'],
  'split-pdf': ['split-pdf', 'Split PDF, remove pages or rotate a PDF'],
  'unlock-pdf': ['remove-pdf-password', 'Remove a password from a PDF you can open'],
  'pdf-watermark': ['remove-pdf-watermark', 'Remove a watermark from your own PDF'],
  'ppt-to-pdf': ['powerpoint-to-pdf', 'PowerPoint to PDF, PNG or JPG'],
  'pdf-to-ppt': ['pdf-to-powerpoint', 'PDF to PowerPoint with text you can edit'],
  cad: ['dwg-to-pdf', 'DWG to PDF, DXF, SVG or PNG without AutoCAD'],
  sketch: ['hand-sketch-to-dwg', 'Hand sketch to DWG or DXF from a photo'],
  'pdf-to-dwg': ['pdf-to-dwg', 'PDF to DWG or DXF for AutoCAD'],
  zip: ['zip-files', 'Make a ZIP or open one in your browser'],
  audio: ['audio-converter', 'Audio converter: MP4 to MP3, WAV, M4A, FLAC'],
  video: ['video-converter', 'Video converter: MOV to MP4, WebM, MKV'],
  'video-to-gif': ['video-to-gif', 'Video to GIF maker, with no watermark'],
  'data-format': ['json-yaml-xml-csv', 'JSON to CSV, YAML and XML converter'],
  excel: ['excel-to-csv', 'Excel to CSV or JSON, and CSV to Excel'],
  case: ['letter-case-converter', 'Letter case converter: UPPER, lower, Title'],
  encode: ['base64-encode-decode', 'Base64, URL, hex and binary encoder and decoder'],
  morse: ['morse-code-translator', 'Morse code translator with sound'],
  qr: ['qr-code-generator', 'QR code generator: free, never expires'],
  hash: ['sha256-hash-generator', 'SHA-256 hash and file checksum generator'],
  currency: ['currency-converter', 'Currency converter with daily ECB rates'],
  'number-base': ['binary-decimal-hex-converter', 'Binary, decimal, octal and hex converter'],
  roman: ['roman-numeral-converter', 'Roman numeral converter'],
  'number-words': ['numbers-to-words', 'Numbers to words, with lakhs and crores'],
  'time-zones': ['time-zone-converter', 'Time zone converter for several cities'],
  timestamp: ['unix-timestamp-converter', 'Unix timestamp to date converter'],
  dates: ['days-between-dates', 'Days between two dates calculator'],
};
const BY_SLUG = new Map(Object.entries(PATHS).map(([id, [slug]]) => [slug, id]));

export const BASE = new URL('../', import.meta.url).pathname; // the folder the site lives in, such as / or /convertchey/
export const href = (id = '', params = {}) => { const q = new URLSearchParams(params).toString(); return `${BASE}${id ? `${PATHS[id][0]}/` : ''}${q ? `?${q}` : ''}`; };
// '' is the front page, null is an address that does not exist
export function pageOf(path) {
  if (!path.startsWith(BASE)) return null;
  const s = path.slice(BASE.length).replace(/(^|\/)index\.html$/, '').replace(/\/$/, ''); return s ? BY_SLUG.get(s) ?? null : '';
}
// Links from before each page had its own address looked like #/length?v=5
export function oldLink(hash) {
  if (!hash.startsWith('#/')) return null;
  const [p, q = ''] = hash.slice(2).split('?'), id = PATHS[p] ? p : BY_SLUG.get(p.replace(/\/$/, '')); return p && !id ? null : href(id || '', new URLSearchParams(q));
}
