# Stream Chat for TV

Twitch, Kick, YouTube and TikTok chat in one feed on an Android TV.

Install [tv.apk](https://github.com/Huntera728/stream-chat-tv/raw/main/tv.apk) once. After that the app updates itself from here.

## Changing the app

The TV reads `update.txt`, and downloads the page it names when `screen.version` goes up. That takes up to about ten minutes.

1. Edit the files in `source/web`.
2. Add 1 to `source/WEB_VERSION` and run `python3 source/build_web.py`.
3. Copy `source/dist/app-<version>.html` here, delete the older one, and put its version, name, SHA-256 and a short note in `update.txt`.
4. Push to `main`.

Only changes under `source/java`, `source/res` or `AndroidManifest.xml` need a new `tv.apk`. Those must be signed with the original key, which is private and kept on the owner's PC in Documents, Stream Chat TV, inside `source.zip`.
