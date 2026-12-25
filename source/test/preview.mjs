import { chromium } from '/home/claude/.npm-global/lib/node_modules/playwright/index.mjs'; import fs from 'fs';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--no-proxy-server', '--host-resolver-rules=MAP * 127.0.0.1:1'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
await p.setContent(fs.readFileSync('dist/app-1.html', 'utf8')); await p.evaluate(() => document.fonts.ready);
await p.evaluate(() => { ORDER.forEach(x => setState(x, 'on'));
  [['twitch', 'Jake', 'yo that shot was insane'], ['kick', 'kickfan22', 'W stream'], ['tiktok', 'tok_sam', 'just got here from tiktok, what rank are you?'], ['youtube', 'MiaPlays', 'nice one 🔥'], ['twitch', 'NightOwl', 'run it back'], ['kick', 'Zed', 'lets gooo'], ['youtube', 'Dee', 'gg that was so close'], ['tiktok', 'lena.w', 'do you play with viewers?'], ['twitch', 'Jake', 'one more game please']].forEach((m, i) => take(m[0], { t: 'msg', id: 'p' + i, uid: m[1], name: m[1], text: m[2], parts: [m[2]] })); });
await p.evaluate(() => popFollow('kick', 1, '')); await p.waitForTimeout(700); await p.screenshot({ path: 'out/preview-chat.png' });
await p.waitForTimeout(5000); await p.evaluate(() => take('twitch', { t: 'alert', kind: 'sub', name: 'NightOwl', months: 6 })); await p.waitForTimeout(900); await p.screenshot({ path: 'out/preview-sub.png' }); await b.close();
