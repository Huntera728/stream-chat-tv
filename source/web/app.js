/* The app itself: the feed, the pop-ups, the settings and the connections.
   Native (the small Android part) gives it hidden pages, a keyboard, saved settings and updates. */
var N = window.Native || null;
var $ = function (id) { return document.getElementById(id); };
var ORDER = ['twitch', 'kick', 'youtube', 'tiktok'];
var DEFAULTS = { twitch: 'LynxsTv_', kick: 'LynxsTv', youtube: 'LynxsTv', tiktok: 'LynxsTv', size: 2, filter: true, pops: 2 };
// Kick's room numbers never change, so yours are kept here to connect faster.
var KICK_ROOMS = { lynxstv: { room: 1765757, chan: 1773157 } };

var cfg = Object.assign({}, DEFAULTS);
try { Object.assign(cfg, JSON.parse((N ? N.load('cfg') : localStorage.getItem('cfg')) || '{}')); } catch (e) {}
function saveCfg() { var s = JSON.stringify(cfg); try { N ? N.save('cfg', s) : localStorage.setItem('cfg', s); } catch (e) {} }

/* ---------- feed ---------- */
var feed = $('feed'), MAX = 90, rows = new Map(), filter = new SpamFilter();
var IMG = /^https:\/\/(static-cdn\.jtvnw\.net|files\.kick\.com|[a-z0-9-]+\.ggpht\.com|[a-z0-9-]+\.googleusercontent\.com|www\.youtube\.com|www\.gstatic\.com|[a-z0-9.-]+\.tiktokcdn(?:-[a-z]+)?\.com)\//;

function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }

function row(p, who, fill, extra) {
  var r = el('div', 'm ' + p + (extra ? ' ' + extra : ''));
  r.appendChild(el('b', 'tag', PLATFORM[p]));
  var s = el('div', 'say'); s.appendChild(el('span', 'who', who)); s.appendChild(document.createTextNode(' ')); fill(s); r.appendChild(s);
  var stuck = atEnd();
  feed.appendChild(r);
  while (feed.children.length > MAX) { var o = feed.firstElementChild; if (o.dataset.id) rows.delete(o.dataset.id); o.remove(); }
  if (stuck) feed.scrollTop = feed.scrollHeight;
  $('empty').hidden = true; drawStatus();
  return r;
}
function atEnd() { return feed.scrollHeight - feed.scrollTop - feed.clientHeight < 8; }

function showMsg(m) {
  if (m.id && rows.has(m.p + m.id)) return;
  if (cfg.filter && filter.check(m, Date.now())) return;
  if (!(m.parts || []).length && !m.paid) return;
  var r = row(m.p, m.name, function (s) {
    if (m.role) s.appendChild(el('span', 'role', m.role === 'host' ? 'you' : 'mod'));
    if (m.paid) s.appendChild(el('span', 'paid', m.paid));
    m.parts.forEach(function (x) {
      if (typeof x === 'string') { s.appendChild(document.createTextNode(x)); return; }
      if (!IMG.test(x.u)) { s.appendChild(document.createTextNode(x.a)); return; }
      var i = el('img', 'e'); i.alt = x.a; i.src = x.u;
      i.onload = function () { if (feed.lastElementChild && !scrolled) feed.scrollTop = feed.scrollHeight; };
      i.onerror = function () { i.replaceWith(document.createTextNode(x.a)); };
      s.appendChild(i);
    });
  });
  r.dataset.uid = m.p + ':' + (m.uid || ''); r.dataset.name = m.p + ':' + String(m.name).toLowerCase();
  if (m.id) { r.dataset.id = m.p + m.id; rows.set(m.p + m.id, r); }
}
function drop(test) { Array.from(feed.children).forEach(function (r) { if (test(r)) { if (r.dataset.id) rows.delete(r.dataset.id); r.remove(); } }); }

/** Every source ends up here, already in one shape. */
function take(p, o) {
  if (o.t === 'msg') { o.p = p; showMsg(o); }
  else if (o.t === 'alert') { o.p = p; popBig(o); }
  else if (o.t === 'follow') popFollow(p, 1, o.name);
  else if (o.t === 'del') { var r = rows.get(p + o.id); if (r) { rows.delete(p + o.id); r.remove(); } }
  else if (o.t === 'delUser') drop(function (r) { return (o.uid && r.dataset.uid === p + ':' + o.uid) || (o.name && r.dataset.name === p + ':' + String(o.name).toLowerCase()); });
  else if (o.t === 'clear') drop(function (r) { return r.classList.contains(p); });
}

/* ---------- pop-ups: follows small, subs and raids big ---------- */
var gate = new AlertGate(), bigQ = [], bigOn = false, folQ = [], folOn = false;

function popBig(a) {
  if (!gate.allow(a, Date.now())) return;
  row(a.p, a.name, function (s) { s.appendChild(document.createTextNode(alertWords(a))); }, 'note');
  if (cfg.pops < 1) return;
  bigQ.push(a); nextBig();
}
function nextBig() {
  if (bigOn || !bigQ.length) return;
  bigOn = true;
  var a = bigQ.shift(), b = $('big');
  b.className = a.p; b.textContent = '';
  var n = el('div', 'n', a.name), len = Array.from(a.name).length;
  n.style.fontSize = Math.max(4.4, Math.min(8, 128 / Math.max(len, 1))) + 'vw';
  b.appendChild(n); b.appendChild(el('div', 'd', alertWords(a)));
  void b.offsetWidth; b.classList.add('on');
  setTimeout(function () { b.classList.remove('on'); setTimeout(function () { bigOn = false; nextBig(); nextFollow(); }, 550); }, bigQ.length > 2 ? 4000 : 8000);
}
function popFollow(p, n, name) {
  if (!(n > 0)) return;
  if (name) row(p, name, function (s) { s.appendChild(document.createTextNode('followed on ' + PLATFORM[p])); }, 'note');
  if (cfg.pops < 2) return;
  var last = folQ[folQ.length - 1];
  if (last && last.p === p) { last.n += n; last.name = ''; } else folQ.push({ p: p, n: n, name: name || '' });
  nextFollow();
}
function nextFollow() {
  if (folOn || bigOn || !folQ.length) return;
  folOn = true; drawStatus();
  var f = folQ.shift(), b = $('follow');
  b.className = f.p; b.textContent = f.name ? f.name + ' followed on ' + PLATFORM[f.p] : followWords(f.p, f.n);
  void b.offsetWidth; b.classList.add('on');
  setTimeout(function () { b.classList.remove('on'); setTimeout(function () { folOn = false; drawStatus(); nextFollow(); }, 400); }, 4500);
}

/* ---------- connection status ---------- */
var st = {}, started = Date.now();
ORDER.forEach(function (p) { st[p] = { s: 'wait', note: 'connecting' }; });
function setState(p, s, note) { st[p] = { s: s, note: note || '' }; if (s === 'off') setViews(p, 0); drawStatus(); }
function stateWords(p) {
  var x = st[p], n = PLATFORM[p];
  if (!cfg[p]) return 'no name set';
  if (x.s === 'on') return 'connected';
  if (x.s === 'off') return 'waiting for your stream to start';
  if (x.s === 'bad') return x.note || 'no channel called ' + cfg[p];
  return x.note || 'connecting';
}
function drawStatus() {
  var box = $('sources'); box.textContent = '';
  ORDER.forEach(function (p) {
    var d = el('div', 'src ' + p + (st[p].s === 'on' ? ' ok' : '')); d.appendChild(el('b', '', PLATFORM[p])); d.appendChild(el('span', '', stateWords(p))); box.appendChild(d);
  });
  var small = $('status'); small.textContent = '';
  if (!$('empty').hidden || folOn) return;
  ORDER.forEach(function (p) {
    if (!cfg[p] || st[p].s === 'on' || st[p].s === 'off') return;
    small.appendChild(el('div', p, PLATFORM[p] + ': ' + stateWords(p)));
  });
}

/* ---------- viewers, top right: each app's number in quotes, then everyone together ---------- */
var seen = {};
function setViews(p, n) { seen[p] = { n: typeof n === 'number' && n >= 0 ? n : null, at: Date.now() }; drawViews(); }
function drawViews() {
  var v = viewerLine(ORDER.filter(function (p) { return cfg[p]; }), seen, Date.now()), box = $('views'); box.textContent = '';
  v.items.forEach(function (i) {
    var s = el('span', 'one ' + i.p + (i.on ? '' : ' none')); s.appendChild(el('b', 'num', i.text)); s.appendChild(el('b', 'tag', PLATFORM[i.p])); box.appendChild(s);
  });
  var all = el('span', 'all'); all.appendChild(el('b', '', v.total)); all.appendChild(document.createTextNode(' ' + v.words)); box.appendChild(all);
  // If the numbers get so big that the line won't fit, shrink the whole line until it does.
  box.style.fontSize = '';
  var wide = all.getBoundingClientRect().right - box.firstElementChild.getBoundingClientRect().left, room = innerWidth * .92;
  if (wide > room) box.style.fontSize = 2.2 * room / wide * .99 + 'vw';
}
setInterval(drawViews, 30000);

/* ---------- Twitch: a direct connection ---------- */
var tw = { ws: null, run: 0, fails: 0, quiet: null };
function startTwitch() {
  var run = ++tw.run, name = cfg.twitch.toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (tw.ws) { tw.ws.onclose = null; tw.ws.close(); tw.ws = null; }
  clearTimeout(tw.quiet);
  if (!name || asleep) { setState('twitch', 'bad', 'no name set'); return; }
  setState('twitch', 'wait', tw.fails ? 'reconnecting' : 'connecting');
  var s, joined = false;
  function again() {
    if (run !== tw.run) return;
    tw.fails++; setState('twitch', 'wait', 'reconnecting');
    setTimeout(function () { if (run === tw.run) startTwitch(); }, Math.min(30000, 1000 * Math.pow(2, Math.min(tw.fails, 5))));
  }
  function alive() {
    clearTimeout(tw.quiet);
    tw.quiet = setTimeout(function () { try { s.send('PING :tv'); } catch (e) {} tw.quiet = setTimeout(function () { s.close(); }, 15000); }, 300000);
  }
  try { s = tw.ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443'); } catch (e) { again(); return; }
  s.onopen = function () {
    s.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
    s.send('PASS SCHMOOPIIE'); s.send('NICK justinfan' + (10000 + Math.floor(Math.random() * 80000)));
    s.send('JOIN #' + name); alive();
    setTimeout(function () { if (run === tw.run && !joined) setState('twitch', 'bad', 'no channel called ' + cfg.twitch); }, 15000);
  };
  s.onmessage = function (ev) {
    alive();
    String(ev.data).split('\r\n').forEach(function (line) {
      if (!line) return;
      fromTwitch(line).forEach(function (o) {
        if (o.t === 'pong') s.send('PONG :' + o.v);
        else if (o.t === 'joined') { joined = true; tw.fails = 0; setState('twitch', 'on'); }
        else if (o.t === 'reconnect') s.close();
        else if (o.t === 'bad') setState('twitch', 'bad', o.note);
        else take('twitch', o);
      });
    });
  };
  s.onclose = again;
}

/* ---------- Kick, YouTube, TikTok: each one runs in its own small hidden page ---------- */
var counts = {}, side = {}, SIDES = ['kick', 'youtube', 'tiktok', 'twviews'];
// TikTok's page also wants to download the video. Chat doesn't need it, so those requests are skipped.
var SKIP = { tiktok: '\\.(flv|m3u8|mp4|ts)(\\?|$)|/stage/stream-|//pull-' };
function openSide(p, url, extra) {
  var run = p + Date.now().toString(36) + Math.floor(Math.random() * 1e4);
  side[p] = { run: run, seen: Date.now(), url: url, extra: extra };
  if (!N) return;
  N.sideOpen(p, url, 'window.__scCfg=' + JSON.stringify(Object.assign({ run: run }, extra)) + ';' + $('side-' + p).textContent, SKIP[p] || '');
}
function closeSide(p) { delete side[p]; if (N) N.sideClose(p); }
var OPEN = {
  kick: function (page) {
    var slug = cfg.kick.toLowerCase().replace(/^@/, '').replace(/[^a-z0-9_-]/g, '');
    if (!slug) return setState('kick', 'bad', 'no name set');
    var known = KICK_ROOMS[slug] || {};
    openSide('kick', 'https://kick.com' + (page === 2 ? '/popout/' + slug + '/chat' : '/api/v2/channels/' + slug), { slug: slug, room: known.room, chan: known.chan, page: page || 1 });
  },
  youtube: function (page) {
    var name = cfg.youtube.replace(/^@/, '').trim();
    if (!name) return setState('youtube', 'bad', 'no name set');
    openSide('youtube', 'https://www.youtube.com' + (page === 2 ? '/t/terms' : '/robots.txt'), { name: name, page: page || 1 });
  },
  twviews: function () {
    var name = cfg.twitch.toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (name) openSide('twviews', 'https://decapi.me/twitch/viewercount/' + name, { page: 1 });
  },
  tiktok: function () {
    var name = cfg.tiktok.replace(/^@/, '').trim().toLowerCase();
    if (!name) return setState('tiktok', 'bad', 'no name set');
    openSide('tiktok', 'https://www.tiktok.com/@' + encodeURIComponent(name) + '/live', { name: name, page: 1 });
  }
};
function startSide(p, page) {
  if (asleep) return;
  if (p === 'twviews') { closeSide(p); OPEN.twviews(); return; }
  if (!cfg[p]) { closeSide(p); setState(p, 'bad', 'no name set'); return; }
  counts[p] = new FollowCounter();
  setState(p, 'wait', 'connecting');
  OPEN[p](page);
}
function fromSide(p, json) {
  var o; try { o = JSON.parse(json); } catch (e) { return; }
  var s = side[p]; if (!s || o.run !== s.run) return;
  s.seen = Date.now();
  if (o.t === 'views') setViews(p === 'twviews' ? 'twitch' : p, o.n);
  else if (o.t === 'state') {
    setState(p, o.s, o.note);
    // If the light page can't get through after a few tries, use the site's normal page instead.
    if (o.fails === 4 && p !== 'tiktok') { var pg = s.extra.page === 1 ? 2 : 1; setTimeout(function () { if (side[p] === s) startSide(p, pg); }, 500); }
  } else if (o.t === 'info') {
    if (o.count !== undefined) popFollow(p, counts[p].see(+o.count));
  } else if (o.t === 'ev' && p === 'kick') fromKick(o.e, o.d).forEach(function (x) { take('kick', x); });
  else take(p, o);
}
/** The hidden page itself didn't load: not found, or no internet. */
function sideError(p, code) {
  var s = side[p]; if (!s) return;
  s.seen = Date.now();
  if (p === 'twviews') { setViews('twitch', null); setTimeout(function () { if (side[p] === s) startSide(p); }, 60000); return; }
  if (code === 404) { setState(p, 'bad', 'no channel called ' + cfg[p]); setTimeout(function () { if (side[p] === s) startSide(p); }, 300000); return; }
  s.errors = (s.errors || 0) + 1;
  setState(p, 'wait', code > 0 ? 'blocked for now (' + code + ')' : 'no internet');
  setTimeout(function () { if (side[p] === s) startSide(p, code > 0 && s.extra.page === 1 ? 2 : 1); }, 20000);
}
setInterval(function () {
  SIDES.forEach(function (p) { if (side[p] && Date.now() - side[p].seen > 100000) startSide(p, side[p].extra.page === 1 ? 2 : 1); });
}, 15000);

/* ---------- settings, all with the remote ---------- */
var SIZES = ['', 'Small', 'Medium', 'Large', 'Extra large'], POPS = ['Off', 'Subs only', 'Subs and follows'];
var menuAt = 0, info = {}, updateNote = '';
try { info = JSON.parse(N ? N.info() : '{}'); } catch (e) {}

function nameRow(p) {
  return { name: PLATFORM[p] + ' name', value: function () { return cfg[p] || 'Not set'; }, ok: function () {
    if (N) N.askText(p, 'Your ' + PLATFORM[p] + ' name', cfg[p]);
  } };
}
function step(key, by, lo, hi) { var v = cfg[key] + by; cfg[key] = v > hi ? lo : v < lo ? hi : v; }
var ITEMS = [
  { name: 'Text size', value: function () { return SIZES[cfg.size]; }, go: function (d) { step('size', d, 1, 4); look(); } },
  { name: 'Spam filter', value: function () { return cfg.filter ? 'On' : 'Off'; }, go: function () { cfg.filter = !cfg.filter; } },
  { name: 'Pop-ups', value: function () { return POPS[cfg.pops]; }, go: function (d) { step('pops', d, 0, 2); } },
  { name: 'Try a pop-up', value: function () { return 'Press OK'; }, ok: function () {
    closeMenu();
    bigQ.push({ kind: 'sub', p: 'twitch', name: 'Test sub', months: 3 }); nextBig();
    setTimeout(function () { folQ.push({ p: 'kick', n: 1, name: 'Test follow' }); nextFollow(); }, 9500);
  } },
  nameRow('twitch'), nameRow('kick'), nameRow('youtube'), nameRow('tiktok'),
  { name: 'Updates', value: function () { return updateNote || (hasAddress() ? 'Version ' + VERSION : 'Set up'); }, ok: function () {
    if (!N) return;
    if (!hasAddress()) { N.askText('updates', 'GitHub name to get updates from', ''); return; }
    if (shellReady) { N.installShell(); return; }
    updateNote = 'Checking'; N.checkUpdate(); drawMenu();
  } }
];
function hasAddress() { return !!(info.address || cfg.updates); }
function look() { document.body.dataset.size = cfg.size; feed.scrollTop = feed.scrollHeight; }
function drawMenu() {
  if ($('menu').hidden) return;
  var box = $('rows'); box.textContent = '';
  ITEMS.forEach(function (it, i) { var r = el('div', 'row' + (i === menuAt ? ' at' : '')); r.appendChild(el('span', '', it.name)); r.appendChild(el('i', '', it.value())); box.appendChild(r); });
}
function openMenu() { $('menu').hidden = false; menuAt = 0; updateNote = ''; drawMenu(); }
function closeMenu() { $('menu').hidden = true; }
var scrolled = false, toastT;
function toast(t) { var b = $('toast'); b.textContent = t; b.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { b.classList.remove('on'); }, 5000); }

function key(k) {
  if (!$('menu').hidden) {
    var it = ITEMS[menuAt];
    if (k === 'up' || k === 'down') menuAt = (menuAt + (k === 'up' ? -1 : 1) + ITEMS.length) % ITEMS.length;
    else if (k === 'left' || k === 'right') { if (it.go) { it.go(k === 'left' ? -1 : 1); saveCfg(); } }
    else if (k === 'ok') { if (it.go) { it.go(1); saveCfg(); } else it.ok(); }
    else if (k === 'back' || k === 'menu') { closeMenu(); return true; }
    drawMenu(); return true;
  }
  if (k === 'ok' || k === 'menu') { openMenu(); return true; }
  if (k === 'up' || k === 'down') {
    feed.scrollTop += (k === 'up' ? -0.55 : 0.55) * feed.clientHeight;
    scrolled = !atEnd(); return true;
  }
  if (k === 'back' && scrolled) { feed.scrollTop = feed.scrollHeight; scrolled = false; return true; }
  return false;                                   // nothing open, so Back leaves the app
}

/* ---------- what the Android part calls ---------- */
var asleep = false, shellReady = false;
function startAll() { startTwitch(); SIDES.forEach(function (p) { startSide(p); }); }
window.App = {
  key: key, side: fromSide, sideError: sideError,
  text: function (p, v) {
    if (p === 'updates') {
      v = String(v || '').trim().replace(/^@/, ''); if (!/^[a-z0-9-]{1,39}$/i.test(v)) return;
      cfg.updates = v; saveCfg(); N.save('address', 'https://raw.githubusercontent.com/' + v + '/stream-chat-tv/main/');
      updateNote = 'Checking'; drawMenu(); N.checkUpdate(); return;
    }
    if (v === null || ORDER.indexOf(p) < 0) return;
    v = String(v).trim(); if (v === cfg[p]) return;
    cfg[p] = v; saveCfg(); drawMenu();
    delete seen[p]; drawViews();
    if (p === 'twitch') { tw.fails = 0; startTwitch(); startSide('twviews'); } else startSide(p);
  },
  update: function (o) {
    if (o.s === 'shell') { shellReady = true; updateNote = 'Press OK to install'; toast('A bigger update is ready. Press OK, then choose Updates.'); }
    else updateNote = o.s === 'none' ? 'Up to date' : o.s === 'new' ? 'Installing' : o.s === 'off' ? 'Not set up yet' : "Couldn't check";
    drawMenu();
  },
  sleep: function () { asleep = true; tw.run++; if (tw.ws) { tw.ws.onclose = null; tw.ws.close(); tw.ws = null; } clearTimeout(tw.quiet); SIDES.forEach(closeSide); },
  wake: function () { if (!asleep) return; asleep = false; startAll(); }
};

look(); drawStatus(); drawViews(); startAll();
if (N) N.booted(VERSION);
if (info.updated) toast('Updated to version ' + VERSION + (info.note ? ': ' + info.note : ''));
