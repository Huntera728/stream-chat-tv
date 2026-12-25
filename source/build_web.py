"""Puts web/ together into one file, dist/app-<version>.html, that the TV app loads or downloads."""
import base64, hashlib, pathlib, re, subprocess, sys
root = pathlib.Path(__file__).parent
version = int((root / 'WEB_VERSION').read_text())
web = root / 'web'
font = root / 'art' / 'russo.woff2'
if not font.exists():
    subprocess.run(['pyftsubset', str(root / 'art/RussoOne-Regular.ttf'), '--unicodes=U+0020-007E,U+00A0-017F,U+0400-045F,U+2019,U+2026',
                    '--flavor=woff2', f'--output-file={font}'], check=True)
face = "@font-face{font-family:'Russo One';font-display:block;src:url(data:font/woff2;base64,%s) format('woff2')}" % base64.b64encode(font.read_bytes()).decode()
html = (web / 'index.html').read_text()
def put(m):
    name = m.group(1)
    if name == 'font': return face
    text = (web / name).read_text()
    assert '</script' not in text, name
    return text
html = html.replace('/*{{version}}*/0', str(version))
html = re.sub(r'/\*\{\{([\w.-]+)\}\}\*/', put, html)
out = root / 'dist'; out.mkdir(exist_ok=True)
f = out / f'app-{version}.html'
f.write_text(html)
print(f.name, len(html), hashlib.sha256(f.read_bytes()).hexdigest())
