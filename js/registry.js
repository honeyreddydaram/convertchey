// The list of every converter. Menus, search and pages are all built from this file.
// load() returns a module whose default export is (root, tool, params) => optional cleanup function.
import { UNITS } from './lib/units.js';

export const CATEGORIES = [
  { id: 'units', title: 'Units', desc: 'Length, weight, temperature, volume and other measurements.' },
  { id: 'images', title: 'Images', desc: 'Photos and pictures, including iPhone HEIC photos.' },
  { id: 'documents', title: 'Documents', desc: 'PDF, Word, PowerPoint, AutoCAD drawings and ZIP folders.' },
  { id: 'media', title: 'Audio and video', desc: 'Music, recordings and clips.' },
  { id: 'data', title: 'Data files', desc: 'JSON, YAML, XML, CSV and spreadsheets.' },
  { id: 'text', title: 'Text and codes', desc: 'Letter case, Base64, Morse, QR codes and more.' },
  { id: 'numbers', title: 'Numbers and money', desc: 'Currency, number systems and Roman numerals.' },
  { id: 'time', title: 'Date and time', desc: 'Time zones, timestamps and days between dates.' },
];

const units = () => import('./tools/units.js');
const files = (name) => () => import('./tools/files.js').then((m) => ({ default: m[name] }));
const media = (name) => () => import('./tools/media.js').then((m) => ({ default: m[name] }));
const cad = (name) => () => import('./tools/cad.js').then((m) => ({ default: m[name] }));
const slides = (name) => () => import('./tools/slides.js').then((m) => ({ default: m[name] }));
const text = (name) => () => import('./tools/text.js').then((m) => ({ default: m[name] }));

const IMG = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'heic', 'heif', 'avif', 'ico'];
const AUD = ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'opus', 'flac', 'weba'];
const VID = ['mp4', 'mov', 'webm', 'mkv', 'm4v', 'ts'];

const RARE = /^(nano|micro|milligram|square milli|square centi|centil|bits|bytes|rankine|joule|calories|pascal|kilobits|dyne|milliseconds)/i;
const common = (u) => {
  const all = [...u.pair.map((p) => u.units.find((x) => x.id === p)), ...u.units].map((x) => x.name.replace(/ \(.*/, '')).filter((n, i, a) => a.indexOf(n) === i && !RARE.test(n));
  return all.slice(0, 5).map((n) => (/^(Celsius|Fahrenheit|Kelvin|BTU|British)/.test(n) ? n : n[0].toLowerCase() + n.slice(1))).join(', ');
};

export const TOOLS = [
  { id: 'size', cat: 'units', title: 'Size comparison', desc: 'Type a size in centimetres, feet or any other unit and see it next to a person, drawn to scale.', words: 'human person height scale reference visualise visualize compare how big tall long body cm feet inches metres', load: () => import('./tools/size.js') },
  ...Object.entries(UNITS).map(([id, u]) => ({
    id, cat: 'units', title: u.title, load: units,
    desc: `Convert ${common(u)} and more.`,
    words: u.units.flatMap((x) => [x.id, x.name, ...x.alias]).join(' '),
  })),
  { id: 'cooking', cat: 'units', title: 'Cooking: cups to grams', desc: 'Turn cups and spoons into grams for flour, sugar, butter and other ingredients.', words: 'baking recipe tablespoon teaspoon ounces ingredient rice honey', load: () => import('./tools/units.js').then((m) => ({ default: m.cooking })) },

  { id: 'image', cat: 'images', title: 'Image converter', desc: 'Change pictures to PNG, JPG, WebP, GIF, BMP or ICO. You can also resize them or make the files smaller.', words: 'photo picture compress resize shrink heic iphone svg avif icon favicon', from: IMG, to: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'ico'], load: files('image') },
  { id: 'images-to-pdf', cat: 'images', title: 'Images to PDF', desc: 'Put one or more pictures into a single PDF.', words: 'photo scan picture combine', from: IMG, to: ['pdf'], load: files('imagesToPdf') },
  { id: 'image-to-base64', cat: 'images', title: 'Image to Base64', desc: 'Turn a small picture into text you can paste into code.', words: 'data uri css embed', from: IMG, to: ['base64'], load: files('imageToBase64') },
  { id: 'colour', cat: 'images', title: 'Colour codes', desc: 'Convert HEX, RGB, HSL, HSV, CMYK and OKLCH, and check contrast.', words: 'color picker hex rgb hsl cmyk contrast wcag accessibility', load: () => import('./tools/colour.js') },

  { id: 'compare', cat: 'documents', title: 'Compare two files', desc: 'See what was added, removed or changed between an old and a new drawing, PDF, Word, Excel or text file.', words: 'difference diff changes changed versions revision revisions drawings dwg dxf autocad cad pdf docx xlsx csv pptx slides image picture code github redline overlay check', load: () => import('./tools/compare.js') },
  { id: 'pdf-to-images', cat: 'documents', title: 'PDF to images', desc: 'Save each PDF page as a PNG or JPG.', words: 'picture page photo', from: ['pdf'], to: ['png', 'jpg', 'jpeg'], load: files('pdfToImages') },
  { id: 'pdf-to-word', cat: 'documents', title: 'PDF to Word or text', desc: 'Take the words out of a PDF so you can edit them. Pictures and exact layout are not kept.', words: 'extract docx doc txt', from: ['pdf'], to: ['docx', 'word', 'doc', 'txt', 'text'], load: files('pdfToText') },
  { id: 'word', cat: 'documents', title: 'Word converter', desc: 'Change a Word file to PDF, HTML, Markdown or plain text.', words: 'docx doc document', from: ['docx', 'word', 'doc'], to: ['pdf', 'html', 'md', 'markdown', 'txt', 'text'], load: files('word') },
  { id: 'markdown', cat: 'documents', title: 'Markdown, HTML and Word', desc: 'Write or paste Markdown or HTML, then change it to the other, a Word file, a PDF or plain text.', words: 'md web page docx', from: ['md', 'markdown', 'html', 'txt', 'text'], to: ['html', 'md', 'markdown', 'docx', 'word', 'pdf', 'txt', 'text'], load: files('markdown') },
  { id: 'merge-pdf', cat: 'documents', title: 'Merge PDFs', desc: 'Join several PDFs into one, in the order you choose.', words: 'combine join', load: files('mergePdf') },
  { id: 'split-pdf', cat: 'documents', title: 'Split or rotate a PDF', desc: 'Keep only some pages, save every page on its own, or turn pages round.', words: 'extract pages separate rotate remove delete', load: files('splitPdf') },
  { id: 'unlock-pdf', cat: 'documents', title: 'Remove a PDF password', desc: 'Save a copy that opens without the password you know.', words: 'passcode password remover unlock decrypt unprotect locked protected restriction', load: files('unlockPdf') },
  { id: 'pdf-watermark', cat: 'documents', title: 'Remove a PDF watermark', desc: 'Take DRAFT, CONFIDENTIAL and similar marks off your own PDF.', words: 'watermark water mark remover stamp delete erase', load: files('pdfWatermark') },
  { id: 'ppt-to-pdf', cat: 'documents', title: 'PowerPoint to PDF', desc: 'Turn slides into a PDF, or into PNG or JPG pictures.', words: 'presentation slides slideshow office deck', from: ['ppt', 'pptx', 'powerpoint'], to: ['pdf', 'png', 'jpg', 'jpeg'], load: slides('pptToPdf') },
  { id: 'pdf-to-ppt', cat: 'documents', title: 'PDF to PowerPoint', desc: 'Turn each page into a slide with text you can edit.', words: 'presentation slides slideshow office deck', from: ['pdf'], to: ['ppt', 'pptx', 'powerpoint'], load: slides('pdfToPpt') },
  { id: 'cad', cat: 'documents', title: 'DWG and DXF drawings', desc: 'Change AutoCAD drawings to PDF, SVG, DXF, DWG or PNG.', words: 'autocad cad plan blueprint floor drawing vector laser', from: ['dwg', 'dxf', 'autocad', 'cad'], to: ['pdf', 'svg', 'dxf', 'dwg', 'png'], load: cad('cad') },
  { id: 'sketch', cat: 'documents', title: 'Hand sketch to DWG or DXF', desc: 'Turn a photo of a hand sketch into a drawing: clean lines and circles for engineers, smooth curves for illusion art.', words: 'autocad cad vector vectorize trace hand drawn drawing drawn photo picture image scan pencil paper engineer engineering plan art optical illusion laser cutting cnc raster', from: ['sketch', 'jpg', 'jpeg', 'png', 'heic', 'photo', 'image', 'drawing'], to: ['dwg', 'dxf', 'autocad', 'cad', 'svg'], load: cad('sketch') },
  { id: 'pdf-to-dwg', cat: 'documents', title: 'PDF to DWG or DXF', desc: 'Turn the lines and text of a PDF plan into a drawing you can edit in AutoCAD.', words: 'autocad cad vector plan blueprint', from: ['pdf'], to: ['dwg', 'dxf', 'autocad', 'cad'], load: cad('pdfToCad') },
  { id: 'zip', cat: 'documents', title: 'Make or open a ZIP', desc: 'Pack files into one ZIP, or take the files out of one.', words: 'archive compress unzip extract', from: ['zip'], to: ['files'], load: files('zip') },

  { id: 'audio', cat: 'media', title: 'Audio converter', desc: 'Change sound files to MP3, WAV, M4A, OGG or FLAC. Also takes the sound out of a video.', words: 'music song sound recording voice extract', from: [...AUD, ...VID, 'video', 'audio'], to: ['mp3', 'wav', 'm4a', 'ogg', 'flac', 'audio'], load: media('audio') },
  { id: 'video', cat: 'media', title: 'Video converter', desc: 'Change videos to MP4, WebM, MOV or MKV. You can also make them smaller or cut them.', words: 'movie clip compress shrink trim resize', from: VID, to: ['mp4', 'webm', 'mov', 'mkv'], load: media('video') },
  { id: 'video-to-gif', cat: 'media', title: 'Video to GIF', desc: 'Make a moving GIF from part of a video.', words: 'animated animation clip', from: [...VID, 'video'], to: ['gif'], load: media('gif') },

  { id: 'data-format', cat: 'data', title: 'JSON, YAML, XML, CSV', desc: 'Change data from any of these formats to any other, or tidy up JSON.', words: 'yml tsv table format beautify pretty print minify validate', from: ['json', 'yaml', 'yml', 'xml', 'csv', 'tsv'], to: ['json', 'yaml', 'yml', 'xml', 'csv', 'tsv'], load: text('dataFormat') },
  { id: 'excel', cat: 'data', title: 'Excel converter', desc: 'Change Excel sheets to CSV or JSON, or make an Excel file from CSV or JSON.', words: 'xlsx spreadsheet xls sheet table', from: ['xlsx', 'excel', 'csv', 'json', 'tsv'], to: ['xlsx', 'excel', 'csv', 'json'], load: files('excel') },

  { id: 'case', cat: 'text', title: 'Letter case', desc: 'Change text to UPPER, lower, Title, camelCase and others. Counts words too.', words: 'uppercase lowercase capital capitalise word count snake kebab', load: text('letterCase') },
  { id: 'encode', cat: 'text', title: 'Encode and decode', desc: 'Base64, URL, hexadecimal, binary, HTML entities, Unicode and ROT13.', words: 'decoder encoder percent ascii utf8', from: ['base64', 'url', 'hex', 'binary', 'text'], to: ['base64', 'url', 'hex', 'binary', 'text'], load: text('encode') },
  { id: 'morse', cat: 'text', title: 'Morse code', desc: 'Change text to Morse code and back, and listen to it.', words: 'dots dashes sos', from: ['text', 'morse'], to: ['morse', 'text'], load: text('morse') },
  { id: 'qr', cat: 'text', title: 'Text to QR code', desc: 'Turn a link or any text into a QR code to print or share.', words: 'barcode url link wifi', from: ['text', 'link', 'url'], to: ['qr'], load: text('qr') },
  { id: 'hash', cat: 'text', title: 'Hash and checksum', desc: 'Get the SHA-256, SHA-384, SHA-512 or SHA-1 of text or a file.', words: 'sha256 sha1 sha512 verify digest', load: text('hash') },

  { id: 'currency', cat: 'numbers', title: 'Currency', desc: 'Convert money with daily European Central Bank rates, or with your own rate.', words: 'money exchange rate usd dollar eur euro gbp pound inr rupee yen forex', load: () => import('./tools/currency.js') },
  { id: 'number-base', cat: 'numbers', title: 'Number systems', desc: 'Convert between decimal, binary, octal, hexadecimal and any base up to 36.', words: 'base radix hex bin dec', from: ['decimal', 'binary', 'octal', 'hex', 'hexadecimal'], to: ['decimal', 'binary', 'octal', 'hex', 'hexadecimal'], load: text('numberBase') },
  { id: 'roman', cat: 'numbers', title: 'Roman numerals', desc: 'Convert numbers to Roman numerals and back.', words: 'mmxxvi', load: text('roman') },
  { id: 'number-words', cat: 'numbers', title: 'Numbers to words', desc: 'Write a number out in words, with millions or with lakhs and crores.', words: 'spell cheque check amount', load: text('numberWords') },

  { id: 'time-zones', cat: 'time', title: 'Time zones', desc: 'See one moment in several cities at once. Clock changes are included.', words: 'world clock gmt utc est ist pst meeting', load: () => import('./tools/time.js') },
  { id: 'timestamp', cat: 'time', title: 'Unix timestamp', desc: 'Change a timestamp to a readable date, and back.', words: 'epoch seconds milliseconds iso', load: () => import('./tools/time.js').then((m) => ({ default: m.timestamp })) },
  { id: 'dates', cat: 'time', title: 'Days between dates', desc: 'Count the days, weeks and months between two dates, or add time to a date.', words: 'age duration difference calculator countdown', load: () => import('./tools/time.js').then((m) => ({ default: m.dates })) },
];

// Every converter also needs an address in paths.js and a help text in pages.js.
export const toolById = (id) => TOOLS.find((t) => t.id === id);
