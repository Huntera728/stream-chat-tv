/* Runs the real built page in Chrome with a stand-in for the Android part, then checks what a viewer would see. */
import { chromium } from '/home/claude/.npm-global/lib/node_modules/playwright/index.mjs';
import { createRequire } from 'module'; import fs from 'fs'; import assert from 'assert';
const S = createRequire(import.meta.url)('./sites.js');
const PORT = 8443, shots = 'out/'; let n = 0;
const ok = (c, m) => { n++; assert.ok(c, m); console.log('  ok  ' + m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
await S.start(PORT);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--no-proxy-server', `--host-resolver-rules=MAP * 127.0.0.1:${PORT}`] });
const ctx = await b.newContext({ ignoreHTTPSErrors: true, viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
const version = fs.readFileSync('WEB_VERSION', 'utf8').trim(), html = fs.readFileSync(`dist/app-${version}.html`, 'utf8');
let line_ = Promise.resolve();      // Android does these one at a time, in order, so this does too
let page, sides = {}, saved = {}, asked = null, booted = 0, skipped = [];

async function sideOpen(name, url, code, skip) {
  if (sides[name]) await sides[name].close().catch(() => {});
  const p = sides[name] = await ctx.newPage();
  p.on('pageerror', e => console.log('  !! ' + name + ' page error: ' + e.message));
  await p.exposeFunction('__post', json => { if (sides[name] === p) return page.evaluate(([a, j]) => window.App.side(a, j), [name, json]).catch(() => {}); });
  await p.addInitScript(() => { window.StreamChatSide = { post: j => { window.__post(j); } }; });
  if (skip) await p.route(u => new RegExp(skip).test(u.href), r => { skipped.push(r.request().url()); r.abort(); });
  p.on('load', () => p.evaluate(code).catch(e => console.log('  !! ' + name + ': ' + e.message)));
  try {
    const r = await p.goto(url);
    if (!r.ok()) await page.evaluate(([a, c]) => window.App.sideError(a, c), [name, r.status()]);
  } catch (e) { await page.evaluate(a => window.App.sideError(a, -2), name).catch(() => {}); }
}
async function open(info = {}) {
  page = await ctx.newPage(); page.on('pageerror', e => { console.log('  !! PAGE ERROR ' + e.message); process.exitCode = 1; });
  await page.exposeFunction('__side', (...a) => { line_ = line_.then(() => sideOpen(...a)).catch(() => {}); return line_; });
  await page.exposeFunction('__close', x => { line_ = line_.then(async () => { if (sides[x]) { const p = sides[x]; delete sides[x]; await p.close().catch(() => {}); } }).catch(() => {}); return line_; });
  await page.exposeFunction('__save', (k, v) => { saved[k] = v; }); await page.exposeFunction('__ask', (...a) => { asked = a; }); await page.exposeFunction('__boot', v => { booted = v; });
  await page.addInitScript(([cfg, info]) => { window.Native = { info: () => JSON.stringify(info), booted: v => __boot(v), load: () => cfg, save: (k, v) => __save(k, v),
    sideOpen: (...a) => { __side(...a); }, sideClose: a => { __close(a); }, askText: (...a) => __ask(...a), checkUpdate: () => {}, installShell: () => {} }; }, [saved.cfg || '', info]);
  S.home = html;
  await page.goto('https://streamchat.invalid/');
}
const text = () => page.$$eval('.m', r => r.map(x => x.querySelector('.tag').textContent + ' | ' + x.querySelector('.say').innerText.replace(/\s+/g, ' ').trim()));
const has = async t => (await text()).some(x => x.includes(t));
const until = async (f, m, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return ok(true, m); await sleep(80); } console.log(await text(), await page.$eval('#sources', e => e.innerText), S.log.slice(-12)); ok(false, m); };
const key = k => page.evaluate(k => window.App.key(k), k);
const shot = f => page.screenshot({ path: shots + f });
const tw = (name, t, o = '') => S.twitch(`@badges=;color=;display-name=${name};emotes=;id=${Math.random()};user-id=${name}${o ? ';' + o : ''} :${name.toLowerCase()}!x@x PRIVMSG #lynxstv_ :${t}`);
const kick = (name, t, id = Math.random() + '', badges = []) => S.kickEvent('chatrooms.1765757.v2', 'App\\Events\\ChatMessageEvent', { id, chatroom_id: 1765757, content: t, type: 'message', sender: { id: name, username: name, slug: name, identity: { color: '#fff', badges } } });
const tt = (name, t) => sides.tiktok.evaluate(([n, t]) => { const d = document.createElement('div'); d.dataset.e2e = 'chat-message'; d.innerHTML = '<div class="x-DivUserInfo"><span data-e2e="message-owner-name"></span><img class="x-ImgBadgeChatMessage" src="https://p16.tiktokcdn.com/badge.png"></div><div class="x-DivComment"></div>'; d.querySelector('span').textContent = n; d.querySelector('.x-DivComment').textContent = t; document.getElementById('list').append(d); }, [name, t]);

console.log('starting up');
const t0 = Date.now(); await open();
ok(booted === +version, 'the page says it started'); await shot('1-start.png');
await until(async () => (await page.$$('.src.ok')).length === 4, 'all four connect', 15000);
console.log('      took ' + (Date.now() - t0) + ' ms');
ok(S.log.includes('twitch join #lynxstv_ as justinfanN +tags'), 'Twitch: joins your channel without signing in');
ok(['chatrooms.1765757.v2', 'chatroom_1765757', 'chatrooms.1765757', 'channel_1773157'].every(c => S.log.includes('kick sub ' + c)), 'Kick: listens to all four of its feeds, from kick.com itself');
await until(() => S.ytCont && S.ytCont.startsWith('ALL'), 'YouTube: reads every message, not just "Top chat"');
await until(() => has('YouTube | earlier message from before'), 'YouTube: shows the last few messages from before');
ok(skipped.length > 0, 'TikTok: the video itself is never downloaded');

console.log('viewers');
const line = () => page.$eval('#views', e => [...e.querySelectorAll('.one')].map(x => x.querySelector('.num').textContent + ' ' + x.querySelector('.tag').textContent).join('  ') + ' | ' + e.querySelector('.all').textContent);
await until(async () => await line() === '\u201c12\u201d Twitch  \u201c5\u201d Kick  \u201c1,234\u201d YouTube  \u201c1,200\u201d TikTok | 2,451 live viewers', "each app's number is in quotes on its left, with everyone added up in the corner", 15000);
ok(await page.evaluate(() => { const r = [...document.querySelectorAll('#views > *')].map(e => e.getBoundingClientRect()), all = r[r.length - 1]; return r.every((x, i) => !i || x.left >= r[i - 1].right) && r[0].left > innerWidth * .04 && Math.abs(all.right - innerWidth * .96) < 2 && r.every(x => x.top > innerHeight * .025 && x.bottom < innerHeight * .12); }), 'the total sits in the top right corner and nothing overlaps');
await page.bringToFront(); await shot('0-views.png');
console.log('messages');
tw('Jake', 'yo that shot was insane'); kick('kickfan22', 'W stream [emote:37226:KEKW]'); S.yt.push(S.ytText('y1', 'MiaPlays', ['nice one ', { emoji: { emojiId: '🔥' } }, { emoji: { emojiId: 'x', isCustomEmoji: true, shortcuts: [':lynx:'], image: { thumbnails: [{ url: 'https://yt3.ggpht.com/a' }] } } }])); await tt('tok_sam', 'hello from tiktok');
for (const [t, m] of [['Twitch | Jake yo that shot was insane', 'Twitch message'], ['Kick | kickfan22 W stream', 'Kick message'], ['YouTube | MiaPlays nice one 🔥', 'YouTube message'], ['TikTok | tok_sam hello from tiktok', 'TikTok message']]) await until(() => has(t), m);
ok(await page.$$eval('.e', e => e.length) === 2, 'emotes show as pictures');
kick('x', '[emote:1:broken/../broken]'); S.kickEvent('chatrooms.1765757.v2', 'App\\Events\\ChatMessageEvent', { id: 'h', content: '<img src=x onerror=document.body.remove()><b>hi</b>', type: 'message', sender: { id: 9, username: '<script>1</script>', identity: {} } });
await until(() => has('<script>1</script> <img src=x'), 'code typed into chat is shown as plain words, never run');

console.log('spam filter');
tw('Spammy', 'cheap viewers at streamboo.com'); tw('Jake', 'yo that shot was insane'); kick('bot1', 'Best viewers and followers on the market today'); kick('bot2', 'Best viewers and followers on the market today'); tw('ModMary', 'rules are at https://example.com/rules', 'mod=1'); tw('Last', 'marker one');
await until(() => has('marker one'), 'chat keeps moving'); const now = await text();
ok(!now.some(x => x.includes('streamboo')), 'links are hidden'); ok(now.filter(x => x.includes('insane')).length === 1, 'the same person repeating is hidden');
ok(now.filter(x => x.includes('on the market')).length === 1, 'the same line from a second account is hidden'); ok(now.some(x => x.includes('rules are at')), "your mods' links still show");

console.log('taking messages down');
kick('Rude', 'delete me', 'del1'); tw('BadGuy', 'something nasty'); tw('BadGuy', 'more nasty'); await until(async () => await has('delete me') && await has('more nasty'), 'they show first');
S.kickEvent('chatrooms.1765757.v2', 'App\\Events\\MessageDeletedEvent', { id: 'z', message: { id: 'del1' } }); S.twitch('@ban-duration=600;target-user-id=BadGuy :tmi.twitch.tv CLEARCHAT #lynxstv_ :badguy');
await until(async () => !(await has('delete me')) && !(await has('nasty')), 'deleted and timed-out messages leave the TV too');

console.log('pop-ups');
S.twitch('@msg-id=resub;display-name=NightOwl_Gaming;login=nightowl;msg-param-cumulative-months=6;id=s1;user-id=9 :tmi.twitch.tv USERNOTICE #lynxstv_ :been here since day one');
await until(() => page.$eval('#big', e => e.classList.contains('on') && e.innerText.includes('NightOwl_Gaming')), 'a Twitch sub pops up big'); await sleep(700); await shot('2-sub.png');
ok(await has('been here since day one'), 'and their message shows in chat'); ok(await has('Twitch | NightOwl_Gaming subbed for 6 months'), 'and stays in the feed in case you miss it');
S.kickEvent('chatroom_1765757', 'App\\Events\\GiftedSubscriptionsEvent', { chatroom_id: 1765757, gifter_username: 'BigSpender', gifted_usernames: ['a', 'b', 'c', 'd', 'e'] });
S.yt.push({ addChatItemAction: { item: { liveChatMembershipItemRenderer: { id: 'm1', authorName: { simpleText: '@Zoe' }, authorExternalChannelId: 'UCz', headerSubtext: { runs: [{ text: 'Welcome to ' }, { text: 'Pack' }] } } } } });
S.kickEvent('chatrooms.1765757.v2', 'App\\Events\\StreamHostEvent', { chatroom_id: 1, host_username: 'RaidLord', number_viewers: 42 }); S.kickEvent('chatrooms.1765757', 'App\\Events\\StreamHostedEvent', { user: { username: 'RaidLord' }, message: { numberOfViewers: 42 } });
await until(() => page.$eval('#big', e => e.className === 'kick on' && e.innerText.includes('BigSpender') && e.innerText.includes('gifted 5 subs on Kick')), 'Kick gifted subs come next', 14000); await sleep(600); await shot('3-gift.png');
await until(async () => await has('YouTube | Zoe just became a YouTube member') && (await text()).filter(x => x.includes('RaidLord')).length === 1, 'YouTube member and a Kick raid, each once');
await sides.tiktok.evaluate(() => { const d = document.createElement('div'); d.dataset.e2e = 'social-message'; d.innerHTML = '<span data-e2e="message-owner-name">tokfan</span> <span>followed the LIVE creator</span>'; document.getElementById('foot').replaceChildren(d); });
await until(() => page.$eval('#follow', e => e.classList.contains('on') && e.textContent === 'tokfan followed on TikTok'), 'a TikTok follow waits its turn, then shows small with the name', 45000); await sleep(500); await shot('4-follow.png');
const sz = await page.evaluate(() => { const f = document.getElementById('follow').getBoundingClientRect(), g = document.getElementById('big').getBoundingClientRect(); return [f.width * f.height, g.width * g.height]; });
ok(sz[1] > sz[0] * 12, 'subs take over ' + Math.round(sz[1] / sz[0]) + ' times the space follows do');

console.log('the remote');
await key('ok'); await sleep(100); await shot('5-settings.png'); ok(await page.$eval('#menu', e => !e.hidden), 'OK opens settings');
await key('right'); ok(await page.evaluate(() => document.body.dataset.size) === '3' && JSON.parse(saved.cfg).size === 3, 'text size changes and is saved');
await key('left'); for (let i = 0; i < 4; i++) await key('down'); await key('ok'); ok(asked && asked[0] === 'twitch' && asked[2] === 'LynxsTv_', 'names can be changed');
ok(await key('back') === true && await page.$eval('#menu', e => e.hidden), 'Back closes settings'); ok(await key('back') === false, 'Back again leaves the app');
for (let i = 0; i < 40; i++) tw('Filler' + i, 'message number ' + i); await until(() => has('message number 39'), 'a busy minute');
ok(await page.evaluate(() => { const f = document.getElementById('feed'), l = f.lastElementChild.getBoundingClientRect(); return l.bottom <= innerHeight * .96 && l.top > 0; }), 'the newest message is always in view'); await shot('6-busy.png');
await key('ok'); await key('up'); ok(await page.$eval('.row.at', e => e.textContent) === 'UpdatesSet up', 'updates can be set up from the TV'); await key('ok'); ok(asked[0] === 'updates', 'it asks for the GitHub name'); await page.evaluate(() => App.text('updates', ' @LynxsTv ')); await sleep(50); ok(saved.address === 'https://raw.githubusercontent.com/LynxsTv/stream-chat-tv/main/', 'and points updates there'); await key('back');
await key('up'); const top = await page.$eval('#feed', e => e.scrollTop); tw('Late', 'while you read back'); await until(() => has('while you read back'), 'new message while scrolled up'); ok(Math.abs(await page.$eval('#feed', e => e.scrollTop) - top) < 2, "reading back isn't interrupted"); ok(await key('back') === true, 'Back jumps to the newest');

console.log('when things go wrong');
await until(() => page.$eval('#follow', e => !e.classList.contains('on')), 'the follow pop-up goes away by itself'); await sleep(600);
S.kick.forEach(w => w.close(3000, 'shutdown')); await until(() => page.$eval('#status', e => e.innerText.includes('Kick: reconnecting')), 'it says when Kick drops'); await until(() => S.kick.size === 1 && page.$eval('#status', e => e.innerText === ''), 'and Kick comes back by itself'); kick('back', 'kick is back'); await until(() => has('kick is back'), 'with chat working');
const joins = () => S.log.filter(x => x.startsWith('twitch join #lynxstv_')).length, had = joins(); S.tw.forEach(w => w.close()); await until(() => joins() > had && S.tw.size === 1, 'Twitch comes back by itself', 12000); S.twitch('PING :tmi.twitch.tv'); await until(() => S.log.includes('twitch pong'), 'and answers when Twitch checks on it');
S.live.youtube = false; await until(() => page.$eval('#sources', e => e.textContent.includes('YouTubewaiting for your stream to start')), 'YouTube: notices when the stream ends');
await page.evaluate(() => App.text('twitch', 'nobody_here')); await until(() => page.$eval('#status', e => e.innerText.includes('no channel called nobody_here')), 'a wrong name is explained', 20000); await page.evaluate(() => App.text('twitch', 'LynxsTv_'));
await page.evaluate(() => App.sleep()); await sleep(1500); ok(S.tw.size === 0 && S.kick.size === 0 && Object.keys(sides).length === 0, 'leaving the app closes every connection'); S.live.youtube = true; await page.evaluate(() => App.wake()); await until(() => S.tw.size === 1 && S.kick.size === 1, 'coming back reopens them');
// Kick's light page gets blocked: it should switch to the normal chat page
await page.close(); for (const k in sides) { await sides[k].close(); delete sides[k]; } S.block['kick.com/api/v2/channels/lynxstv'] = 429; S.kick.clear();
S.watch = { twitch: 'lynxstv_ is offline', kick: 0, youtube: 1, tiktok: '' }; S.metaOk = false; await open({ updated: true, note: 'Bigger text' }); ok(await page.$eval('#toast', e => e.textContent === 'Updated to version ' + VERSION + ': Bigger text'), 'it says when it has updated');
await until(() => S.kick.size === 1, 'if one Kick page is blocked, it uses another', 30000);
await until(async () => await line() === '\u201c0\u201d Twitch  \u201c0\u201d Kick  \u201c1\u201d YouTube  \u201c\u2013\u201d TikTok | 1 live viewer' || await line() === '\u201c0\u201d Twitch  \u201c\u2013\u201d Kick  \u201c1\u201d YouTube  \u201c\u2013\u201d TikTok | 1 live viewer', "offline counts as 0, a number that can't be read is a dash, and YouTube has a backup way", 20000); ok(S.log.includes('yt watch'), 'YouTube used its video page as the backup');
await page.evaluate(() => { ORDER.forEach(p => setViews(p, 123456)); }); ok(await page.evaluate(() => { const r = [...document.querySelectorAll('#views > *')].map(e => e.getBoundingClientRect()); return r[0].left >= innerWidth * .035 && r[r.length - 1].right <= innerWidth * .965 && r.every((x, i) => !i || x.left >= r[i - 1].right); }), 'even huge numbers fit');
console.log(n + ' checks passed'); await b.close(); S.srv.close(); process.exit(process.exitCode || 0);
