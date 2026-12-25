"""Fills site/ with what the TV downloads. Push that folder to the main branch of the public
GitHub repository "stream-chat-tv" and every TV with the app picks it up within about five minutes.

To change how the app looks or behaves: edit web/, add 1 to WEB_VERSION, run this with a short note, push.
Only a change under java/, res/ or AndroidManifest.xml needs APP_VERSION raised too.
Usage: python3 publish.py "Bigger text" """
import hashlib, pathlib, shutil, subprocess, sys
root = pathlib.Path(__file__).parent.resolve(); note = ' '.join(sys.argv[1:]).replace('\n', ' ')
subprocess.run([sys.executable, str(root / 'build_apk.py')], check=True, stdout=subprocess.DEVNULL)
screen = (root / 'WEB_VERSION').read_text().strip(); app = (root / 'APP_VERSION').read_text().strip()
site = root / 'site'; site.mkdir(exist_ok=True)
sha = lambda f: hashlib.sha256(f.read_bytes()).hexdigest()
page = root / f'dist/app-{screen}.html'; apk = site / 'tv.apk'    # a short name, because it gets typed with a remote
for f in site.glob('app-*.html'): f.unlink()
shutil.copy(page, site); shutil.copy(root / 'dist/stream-chat-tv.apk', apk)
(site / 'update.txt').write_text(f'''screen.version={screen}
screen.file={page.name}
screen.sha256={sha(page)}
screen.needs={app}
screen.note={note}
app.version={app}
app.file={apk.name}
app.sha256={sha(apk)}
''')
(site / 'README.md').write_text('''# Stream Chat for TV

Twitch, Kick, YouTube and TikTok chat in one feed on an Android TV.

Install [tv.apk](https://github.com/Huntera728/stream-chat-tv/raw/main/tv.apk) once. After that the app updates itself from here.

## Changing the app

The TV reads `update.txt`, and downloads the page it names when `screen.version` goes up. That takes up to about ten minutes.

1. Edit the files in `source/web`.
2. Add 1 to `source/WEB_VERSION` and run `python3 source/build_web.py`.
3. Copy `source/dist/app-<version>.html` here, delete the older one, and put its version, name, SHA-256 and a short note in `update.txt`.
4. Push to `main`.

Only changes under `source/java`, `source/res` or `AndroidManifest.xml` need a new `tv.apk`. Those must be signed with the original key, which is private and kept on the owner's PC in Documents, Stream Chat TV, inside `source.zip`.
''')
(site / '.gitattributes').write_text('* -text\n')
print('ready to push:', sorted(f.name for f in site.iterdir()))
