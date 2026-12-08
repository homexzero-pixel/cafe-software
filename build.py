# Builds dist/: index.html (one self-contained page) plus the installable-app files. Same output as: node build.mjs
import hashlib, pathlib, shutil
root = pathlib.Path(__file__).parent
order = ['engine.js', 'models.js', 'qr.js', 'data.js', 'ui.js', 'viewer.js', 'vr.js', 'customer.js', 'staff.js', 'app.js']
js = '\n'.join((root / 'src' / f).read_text(encoding='utf-8') for f in order)
js = js.replace("if (typeof module !== 'undefined') module.exports = QR;", '')
css = (root / 'src' / 'styles.css').read_text(encoding='utf-8')
assert '</script' not in js.lower(), 'closing script tag inside JS'
tpl = (root / 'src' / 'template.html').read_text(encoding='utf-8')
out = tpl.replace('/*CSS*/', css).replace('/*JS*/', js)
dist = root / 'dist'
dist.mkdir(exist_ok=True)
(dist / 'index.html').write_text(out, encoding='utf-8')
pwa = root / 'src' / 'pwa'
if pwa.exists():
    shutil.copytree(pwa, dist, dirs_exist_ok=True)
    ver = hashlib.sha1(out.encode('utf-8')).hexdigest()[:10]
    (dist / 'sw.js').write_text((pwa / 'sw.js').read_text(encoding='utf-8').replace('__BUILD__', ver), encoding='utf-8')
print('built dist/index.html', len(out) // 1024, 'KB')
