const assert = require('assert'); const L = require('../web/logic.js'); let n = 0;
const ok = (c, m) => { n++; assert.ok(c, m); }, eq = (a, b, m) => { n++; assert.deepStrictEqual(a, b, m); };
// links that should be hidden
for (const t of ['https://evil.example/x', 'go to www.free-subs.net now', 'cheap viewers at streamboo.com', 'discord.gg/abc123', 'bit.ly/3xyz', 'best viewers streamrise.ru', 't.me/somebody', 'bigfollows dot com', 'bigfollows (dot) com', 'Visit YOUTU.BE/abc', 'check mysite.xyz!'])
  ok(L.hasLink(t), 'should be a link: ' + t);
// normal chat that must not be
for (const t of ['gg wp', 'wp.gg', 'i died.to a bot', 'wait...what', 'nice shot.', '3.5 kd lol', 'e.g. this one', 'yes.me too', 'lol.ok', 'a.k.a. the goat', 'u.s. servers', '...', 'no way!!!', 'the dot commands are cool', 'polka dot tv', 'what time is it.no idea', 'hi @LynxsTv_', '10.0.0', 'lets go.live now', 'mr.robot'])
  ok(!L.hasLink(t), 'should not be a link: ' + t);
// repeats
const M = (text, o) => Object.assign({ p: 'twitch', uid: '1', name: 'a', text, parts: [text] }, o);
let f = new L.SpamFilter();
eq(f.check(M('hello'), 0), ''); eq(f.check(M('hello'), 5000), 'repeat'); eq(f.check(M('HELLO!!'), 9000), 'repeat');
eq(f.check(M('hello', { uid: '2' }), 9500), '', 'someone else can say hello'); eq(f.check(M('hello'), 200000), '', 'fine again later');
eq(f.check(M('W', { uid: '3' }), 1), ''); eq(f.check(M('W', { uid: '4' }), 2), '', 'hype from different people stays');
eq(f.check(M('buy the best cheap viewers here', { uid: '5' }), 3), ''); eq(f.check(M('buy the best cheap viewers here', { uid: '6' }), 4), 'copy');
eq(f.check(M('https://x.com/a', { role: 'mod' }), 5), '', 'mods can post links'); eq(f.check(M('https://x.com/a', { paid: '$5' }), 6), '', 'paid messages always show');
eq(f.check(M('😂😂😂', { uid: '7' }), 7), ''); eq(f.check(M('🔥', { uid: '7' }), 8), '', 'different emoji are different messages'); eq(f.check(M('🔥', { uid: '7' }), 9), 'repeat');
f = new L.SpamFilter(); for (let i = 0; i < 5000; i++) f.check(M('m' + i, { uid: 'u' + i }), i * 1000); ok(true, 'keeps going');
// Twitch
let r = L.fromTwitch('@badges=moderator/1;color=#FF0000;display-name=Bob;emotes=25:0-4,12-16/1902:6-10;id=abc;mod=1;user-id=77;bits=100 :bob!bob@bob.tmi.twitch.tv PRIVMSG #lynxstv_ :Kappa Keepo Kappa');
eq(r[0].name, 'Bob'); eq(r[0].role, 'mod'); eq(r[0].paid, '100 bits'); eq(r[0].parts.map(x => x.a || x), ['Kappa', ' ', 'Keepo', ' ', 'Kappa']);
r = L.fromTwitch('@display-name=E;emotes=25:3-7;id=1;user-id=2 :e!e@e PRIVMSG #x :😀😀 Kappa'); eq(r[0].parts.map(x => x.a || x), ['😀😀 ', 'Kappa'], 'emote places count emoji as one');
r = L.fromTwitch('@id=1;user-id=2 :e!e@e PRIVMSG #x :\u0001ACTION waves\u0001'); eq([r[0].text, r[0].name], ['waves', 'e']);
r = L.fromTwitch('@id=1;user-id=2 :e!e@e PRIVMSG #x :a :b: c'); eq(r[0].text, 'a :b: c');
r = L.fromTwitch('@msg-id=resub;display-name=Sue;login=sue;msg-param-cumulative-months=6;id=9;user-id=3 :tmi.twitch.tv USERNOTICE #x :love the stream'); eq(r.map(x => x.t), ['alert', 'msg']); eq(L.alertWords(r[0]), 'subbed for 6 months on Twitch');
r = L.fromTwitch('@msg-id=raid;msg-param-displayName=Big\\sGuy;msg-param-viewerCount=42;display-name=x :tmi.twitch.tv USERNOTICE #x'); eq([r[0].name, L.alertWords(r[0])], ['Big Guy', 'is raiding you with 42 viewers on Twitch']);
eq(L.fromTwitch('PING :tmi.twitch.tv'), [{ t: 'pong', v: 'tmi.twitch.tv' }]);
eq(L.fromTwitch('@target-user-id=5 :tmi.twitch.tv CLEARCHAT #x :bad'), [{ t: 'delUser', uid: '5', name: 'bad' }]); eq(L.fromTwitch(':tmi.twitch.tv CLEARCHAT #x'), [{ t: 'clear' }]);
eq(L.fromTwitch('@target-msg-id=zz;login=bad :tmi.twitch.tv CLEARMSG #x :text')[0].id, 'zz'); eq(L.fromTwitch(':x 001 y :Welcome'), []);
// one big gift: the pop-up shows once, not once per person
let g = new L.AlertGate(); const gift = L.fromTwitch('@msg-id=submysterygift;display-name=Rich;msg-param-mass-gift-count=5;msg-param-community-gift-id=G1 :t USERNOTICE #x')[0];
ok(g.allow(gift, 0)); for (let i = 0; i < 5; i++) ok(!g.allow(L.fromTwitch('@msg-id=subgift;display-name=Rich;msg-param-community-gift-id=G1;msg-param-recipient-display-name=P' + i + ' :t USERNOTICE #x')[0], 10)); eq(L.alertWords(gift), 'gifted 5 subs on Twitch');
ok(g.allow(L.fromTwitch('@msg-id=subgift;display-name=Rich;msg-param-origin-id=Z;msg-param-recipient-display-name=Pat :t USERNOTICE #x')[0], 20));
// Kick
r = L.fromKick('App\\Events\\ChatMessageEvent', { id: 'k1', content: 'yo [emote:37226:KEKW] nice', type: 'message', sender: { id: 5, username: 'Kev', identity: { badges: [{ type: 'moderator' }] } } });
eq([r[0].text, r[0].role, r[0].parts.length, r[0].parts[1].a], ['yo KEKW nice', 'mod', 3, 'KEKW']);
eq(L.alertWords(L.fromKick('App\\Events\\GiftedSubscriptionsEvent', { gifter_username: 'G', gifted_usernames: ['a', 'b'] })[0]), 'gifted 2 subs on Kick');
g = new L.AlertGate(); ok(g.allow(L.fromKick('App\\Events\\StreamHostEvent', { host_username: 'Zed', number_viewers: 1 })[0], 0)); ok(!g.allow(L.fromKick('App\\Events\\StreamHostedEvent', { user: { username: 'zed' }, message: { numberOfViewers: 1 } })[0], 1000), 'Kick sends each raid twice');
eq(L.fromKick('App\\Events\\Whatever', null), []); eq(L.alertWords(L.fromKick('SubscriptionEvent', { username: 'n', months: 1 })[0]), 'just subbed on Kick');
// follower numbers
let c = new L.FollowCounter(); eq([292, 292, 293, 292, 293, 296].map(x => c.see(x)), [0, 0, 1, 0, 0, 3]); eq([295, 295, 296].map(x => c.see(x)), [0, 0, 1]); eq(c.see(NaN), 0);
eq(L.followWords('kick', 1), 'New follower on Kick'); eq(L.followWords('youtube', 2), '2 new subscribers on YouTube');
// viewers
let v = L.viewerLine(['twitch', 'kick', 'youtube', 'tiktok'], { twitch: { n: 12, at: 0 }, kick: { n: 0, at: 0 }, youtube: { n: null, at: 0 } }, 1000);
eq([v.items.map(i => i.text), v.total, v.words], [['\u201c12\u201d', '\u201c0\u201d', '\u201c\u2013\u201d', '\u201c\u2013\u201d'], '12', 'live viewers']);
eq(L.viewerLine(['kick'], { kick: { n: 1, at: 0 } }, 1).words, 'live viewer'); eq(L.viewerLine(['kick'], { kick: { n: 9, at: 0 } }, 500000).items[0].text, '\u201c\u2013\u201d', 'an old number is not shown as current');
eq([0, 9999, 10000, 12345, 123456, 999949, 999950, 2500000].map(L.short), ['0', '9,999', '10K', '12.3K', '123K', '999K', '1M', '2.5M']);
console.log(n + ' checks passed');
