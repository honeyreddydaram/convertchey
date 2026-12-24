// Puts the hash of the import map into the security rule in index.html. Run after changing the import map.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const f = new URL('../index.html', import.meta.url), s = readFileSync(f, 'utf8');
const map = s.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1];
writeFileSync(f, s.replace(/'sha256-[^']+'/, `'sha256-${createHash('sha256').update(map).digest('base64')}'`));
