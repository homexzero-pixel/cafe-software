// Builds dist/: index.html (one page, CSS and JS inlined), the dish photos (dishes/) and the installable-app files
// (manifest, service worker, icons). No dependencies.
// Usage: node build.mjs   (same output as: python3 build.py)
import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
// Order matters: later files use globals defined by earlier ones.
const order = ['engine.js', 'models.js', 'qr.js', 'data.js', 'ui.js', 'viewer.js', 'vr.js', 'customer.js', 'staff.js', 'app.js'];
let js = order.map((f) => readFileSync(join(root, 'src', f), 'utf8')).join('\n');
js = js.replace("if (typeof module !== 'undefined') module.exports = QR;", '');
if (/<\/script/i.test(js)) throw new Error('A closing script tag inside the JS would break the page');
const css = readFileSync(join(root, 'src', 'styles.css'), 'utf8');
// replacer functions, so "$&"-style sequences in the code are not treated as patterns
const out = readFileSync(join(root, 'src', 'template.html'), 'utf8').replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
const dist = join(root, 'dist');
mkdirSync(dist, { recursive: true });
writeFileSync(join(dist, 'index.html'), out);
// dish photos: dishes/{photo}.webp for the dish page and dishes/s/{photo}.webp for thumbnails
const photos = join(root, 'src', 'dishes');
const ph = createHash('sha1');
if (existsSync(photos)) {
  rmSync(join(dist, 'dishes'), { recursive: true, force: true });
  cpSync(photos, join(dist, 'dishes'), { recursive: true });
  for (const sub of ['', 's']) for (const f of readdirSync(join(photos, sub)).filter((n) => n.endsWith('.webp')).sort()) ph.update(sub + '/' + f).update(readFileSync(join(photos, sub, f)));
}
// installable app: copy src/pwa/ and give the service worker a cache name that changes with the page
const pwa = join(root, 'src', 'pwa');
if (existsSync(pwa)) {
  cpSync(pwa, dist, { recursive: true });
  const ver = createHash('sha1').update(out).digest('hex').slice(0, 10);
  writeFileSync(join(dist, 'sw.js'), readFileSync(join(pwa, 'sw.js'), 'utf8').replace('__BUILD__', ver).replace('__PHOTOS__', ph.digest('hex').slice(0, 10)));
}
console.log('built dist/index.html', Math.round(out.length / 1024), 'KB');
