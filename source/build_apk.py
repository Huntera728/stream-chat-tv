"""Builds and signs the TV app. Needs a JDK, aapt2, dx, apksigner and android.jar (see TOOLS)."""
import os, pathlib, shutil, subprocess, sys, zipfile
root = pathlib.Path(__file__).parent.resolve()
TOOLS = pathlib.Path(os.environ.get('ANDROID_TOOLS', '/home/claude/tools'))
JAR = TOOLS / 'platforms/android-33/android.jar'
screen = int((root / 'WEB_VERSION').read_text()); app = int((root / 'APP_VERSION').read_text())
address = (root / 'UPDATE_ADDRESS').read_text().strip()
assert address == '' or (address.startswith('https://') and address.endswith('/')), address
env = {k: v for k, v in os.environ.items() if k not in ('JAVA_TOOL_OPTIONS', '_JAVA_OPTIONS')}
def run(*a):
    r = subprocess.run([str(x) for x in a], env=env, capture_output=True, text=True)
    if r.returncode or 'error:' in r.stderr: sys.exit(f'{a[0]} failed\n{r.stdout}\n{r.stderr}')
    return r.stdout
subprocess.run([sys.executable, str(root / 'build_web.py')], check=True)
b = root / 'build'; shutil.rmtree(b, ignore_errors=True); (b / 'gen').mkdir(parents=True); (b / 'cls').mkdir(); (b / 'assets').mkdir()
(root / 'res/values').mkdir(parents=True, exist_ok=True)
(root / 'res/values/values.xml').write_text(f'''<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">Stream Chat</string>
    <string name="update_address" translatable="false">{address}</string>
    <integer name="app_version">{app}</integer>
    <integer name="screen_version">{screen}</integer>
    <style name="App" parent="@android:style/Theme.Material.NoActionBar.Fullscreen">
        <item name="android:windowBackground">#07070d</item>
        <item name="android:colorAccent">#ffb21e</item>
    </style>
</resources>
''')
shutil.copy(root / f'dist/app-{screen}.html', b / 'assets/app.html')
run(TOOLS / 'aapt2', 'compile', '--dir', root / 'res', '-o', b / 'res.zip')
run(TOOLS / 'aapt2', 'link', '-o', b / 'base.apk', '-I', JAR, '--manifest', root / 'AndroidManifest.xml', '--java', b / 'gen', '-A', b / 'assets',
    '--min-sdk-version', '24', '--target-sdk-version', '33', '--version-code', app, '--version-name', f'{app}.0', b / 'res.zip')
src = list((root / 'java').rglob('*.java')) + list((b / 'gen').rglob('*.java'))
run('javac', '-Xlint:-options', '--release', '8', '-encoding', 'UTF-8', '-classpath', JAR, '-d', b / 'cls', *src) if False else \
run('javac', '-Xlint:-options', '-source', '8', '-target', '8', '-encoding', 'UTF-8', '-bootclasspath', JAR, '-d', b / 'cls', *src)
run('java', '-jar', TOOLS / 'dx.jar', '--dex', '--min-sdk-version=24', f'--output={b / "classes.dex"}', b / 'cls')
# Put it together. Files Android reads straight from the package are stored as they are, on a 4-byte line.
with zipfile.ZipFile(b / 'base.apk') as z, zipfile.ZipFile(b / 'plain.apk', 'w') as o:
    items = [(i.filename, z.read(i), i.compress_type) for i in z.infolist()] + [('classes.dex', (b / 'classes.dex').read_bytes(), zipfile.ZIP_DEFLATED)]
    for name, data, how in items:
        i = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0)); i.compress_type = zipfile.ZIP_STORED if name.endswith(('.arsc', '.png')) else how; i.external_attr = 0o644 << 16
        if i.compress_type == zipfile.ZIP_STORED:
            at = o.fp.tell() + 30 + len(name.encode()); i.extra = b'\0' * (-at % 4)
        o.writestr(i, data)
key = root / 'signing/stream-chat-tv.p12'; pw = root / 'signing/password.txt'
if not key.exists():
    import secrets
    key.parent.mkdir(exist_ok=True); pw.write_text(secrets.token_urlsafe(24))
    run('keytool', '-genkeypair', '-keystore', key, '-storetype', 'PKCS12', '-storepass', pw.read_text(), '-alias', 'app', '-keyalg', 'RSA', '-keysize', '3072',
        '-validity', '20000', '-dname', 'CN=Stream Chat TV')
out = root / 'dist/stream-chat-tv.apk'
run('java', '-jar', TOOLS / 'apksigner.jar', 'sign', '--ks', key, '--ks-pass', f'file:{pw}', '--ks-key-alias', 'app', '--min-sdk-version', '24', '--out', out, b / 'plain.apk')
print(run('java', '-jar', TOOLS / 'apksigner.jar', 'verify', '--verbose', '--print-certs', out))
print(out, out.stat().st_size)
