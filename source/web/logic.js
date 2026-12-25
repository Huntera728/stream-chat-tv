/* Plain functions with no page or network in them, so they can be tested on their own. */

/* ---------- spam filter: links and repeated messages ---------- */
// Endings that are nearly always a website, and endings that are also everyday words or
// chat slang ("wp.gg", "died.to a bot"), which only count when something follows a slash.
var LINK_SURE = 'com|net|org|tv|io|xyz|ru|cc|biz|info|casino|online|website';
var LINK_WITH_PATH = 'gg|ly|to|me|be|co|us|uk|live|link|app|shop|store|site|top|fun|win|bet|pro|club|gift|gifts|click|vip|dev';
var LINK = new RegExp(
  '(?:https?:\\/\\/|www\\.)\\S+' +
  '|(?:^|[^a-z0-9@.])(?:[a-z0-9-]+\\.)+(?:' + LINK_SURE + ')(?![a-z0-9-])' +
  '|(?:^|[^a-z0-9@.])(?:[a-z0-9-]+\\.)+(?:' + LINK_WITH_PATH + ')\\/\\S' +
  '|(?:^|[^a-z0-9])[a-z0-9-]{3,}\\s*[([]?\\s*dot\\s*[)\\]]?\\s*(?:com|net|gg|xyz|ru)(?![a-z0-9])', 'i');

function hasLink(text) { return LINK.test(text); }

function plain(text) {
  var t = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').replace(/(.)\1{2,}/gu, '$1$1');
  return t || text.replace(/\s+/g, '');
}

/** Says why a message should be hidden ('link', 'repeat' or 'copy'), or '' to show it. */
function SpamFilter() {
  var WINDOW = 120000;            // a repeat counts within two minutes
  var byUser = new Map(), byText = new Map();
  this.check = function (m, now) {
    if (m.role || m.paid) return '';          // you, your mods and paid messages always show
    if (hasLink(m.text)) return 'link';
    var key = plain(m.text), user = m.p + ':' + (m.uid || m.name);
    if (!key) return '';
    if (byText.size > 600 || byUser.size > 600) prune(now);
    var mine = byUser.get(user + '|' + key), any = byText.get(key);
    byUser.set(user + '|' + key, now);
    if (mine !== undefined && now - mine < WINDOW) return 'repeat';
    if (any && any.user !== user && now - any.at < WINDOW && key.length >= 20) { any.at = now; return 'copy'; }
    byText.set(key, { at: now, user: user });
    return '';
  };
  function prune(now) {
    byUser.forEach(function (at, k) { if (now - at > WINDOW) byUser.delete(k); });
    byText.forEach(function (v, k) { if (now - v.at > WINDOW) byText.delete(k); });
  }
}

/* ---------- Twitch ---------- */
function parseIrc(line) {
  var tags = {}, i = 0, prefix = '';
  if (line[0] === '@') {
    i = line.indexOf(' ');
    line.slice(1, i).split(';').forEach(function (kv) {
      var q = kv.indexOf('=');
      tags[q < 0 ? kv : kv.slice(0, q)] = q < 0 ? '' : kv.slice(q + 1).replace(/\\(.)/g, function (_, c) {
        return c === 's' ? ' ' : c === ':' ? ';' : c === 'n' || c === 'r' ? ' ' : c;
      });
    });
    i++;
  }
  if (line[i] === ':') { var e = line.indexOf(' ', i); prefix = line.slice(i + 1, e); i = e + 1; }
  var rest = line.slice(i), t = rest.indexOf(' :'), text = null;
  if (t >= 0) { text = rest.slice(t + 2); rest = rest.slice(0, t); }
  var parts = rest.split(' ');
  return { tags: tags, nick: prefix.split('!')[0], cmd: parts[0], args: parts.slice(1), text: text };
}

function twitchParts(text, emotes) {
  if (!emotes) return [text];
  var chars = Array.from(text), cuts = [];
  emotes.split('/').forEach(function (e) {
    var c = e.indexOf(':');
    e.slice(c + 1).split(',').forEach(function (r) {
      var ab = r.split('-');
      cuts.push({ a: +ab[0], b: +ab[1], id: e.slice(0, c) });
    });
  });
  cuts.sort(function (x, y) { return x.a - y.a; });
  var out = [], at = 0;
  cuts.forEach(function (c) {
    if (!(c.a >= at) || !(c.b >= c.a)) return;
    if (c.a > at) out.push(chars.slice(at, c.a).join(''));
    out.push({ u: 'https://static-cdn.jtvnw.net/emoticons/v2/' + encodeURIComponent(c.id) + '/default/dark/2.0', a: chars.slice(c.a, c.b + 1).join('') });
    at = c.b + 1;
  });
  if (at < chars.length) out.push(chars.slice(at).join(''));
  return out;
}

/** Turns one line from Twitch into things to do: msg, alert, del, delUser, clear, pong, joined, reconnect. */
function fromTwitch(line) {
  var l = parseIrc(line), g = l.tags;
  if (l.cmd === 'PING') return [{ t: 'pong', v: l.text || 'tmi.twitch.tv' }];
  if (l.cmd === 'ROOMSTATE' || l.cmd === '366') return [{ t: 'joined' }];
  if (l.cmd === 'RECONNECT') return [{ t: 'reconnect' }];
  if (l.cmd === 'CLEARMSG') return [{ t: 'del', id: g['target-msg-id'] }];
  if (l.cmd === 'CLEARCHAT') return [l.text ? { t: 'delUser', uid: g['target-user-id'], name: l.text } : { t: 'clear' }];
  if (l.cmd === 'NOTICE' && /suspended|banned/.test(g['msg-id'] || '')) return [{ t: 'bad', note: l.text }];
  var name = g['display-name'] || l.nick;
  function msg(text) {
    var action = /^\u0001ACTION ([\s\S]*?)\u0001?$/.exec(text);
    if (action) text = action[1];
    var badges = ',' + (g.badges || '');
    return { t: 'msg', p: 'twitch', id: g.id, uid: g['user-id'], name: name, text: text,
      parts: twitchParts(text, g.emotes), paid: +g.bits > 0 ? g.bits + ' bits' : '',
      role: badges.indexOf(',broadcaster/') >= 0 ? 'host' : badges.indexOf(',moderator/') >= 0 || g.mod === '1' ? 'mod' : '' };
  }
  if (l.cmd === 'PRIVMSG') return [msg(l.text || '')];
  if (l.cmd !== 'USERNOTICE') return [];
  var out = [], months = +g['msg-param-cumulative-months'] || 0, who = name || g.login;
  switch (g['msg-id']) {
    case 'sub': case 'resub':
      out.push({ t: 'alert', kind: 'sub', p: 'twitch', name: who, months: months }); break;
    case 'giftpaidupgrade': case 'primepaidupgrade': case 'anongiftpaidupgrade':
      out.push({ t: 'alert', kind: 'sub', p: 'twitch', name: who, months: 0 }); break;
    case 'submysterygift':
      out.push({ t: 'alert', kind: 'gift', p: 'twitch', name: who, count: +g['msg-param-mass-gift-count'] || 1, group: g['msg-param-community-gift-id'] || g['msg-param-origin-id'] }); break;
    case 'subgift':
      out.push({ t: 'alert', kind: 'gift', p: 'twitch', name: who, count: 1, to: g['msg-param-recipient-display-name'], partOf: g['msg-param-community-gift-id'] || g['msg-param-origin-id'] }); break;
    case 'raid':
      out.push({ t: 'alert', kind: 'raid', p: 'twitch', name: g['msg-param-displayName'] || who, viewers: +g['msg-param-viewerCount'] || 0 }); break;
  }
  if (l.text) out.push(msg(l.text));          // the words someone sent along with their sub
  return out;
}

/* ---------- Kick ---------- */
function kickParts(text) {
  var out = [], at = 0, re = /\[emote:(\d+):([^\]]*)\]/g, x;
  while ((x = re.exec(text))) {
    if (x.index > at) out.push(text.slice(at, x.index));
    out.push({ u: 'https://files.kick.com/emotes/' + x[1] + '/fullsize', a: x[2] || 'emote' });
    at = re.lastIndex;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

function fromKick(event, d) {
  var e = String(event).split('\\').pop();
  d = d || {};
  if (e === 'ChatMessageEvent' && d.sender) {
    var raw = String(d.content || ''), badges = ((d.sender.identity || {}).badges || []).map(function (b) { return b.type; });
    var parts = kickParts(raw), to = d.type === 'reply' && d.metadata && d.metadata.original_sender;
    if (to && to.username) parts.unshift('@' + to.username + ' ');
    return [{ t: 'msg', p: 'kick', id: d.id, uid: String(d.sender.id), name: d.sender.username, text: raw.replace(/\[emote:\d+:([^\]]*)\]/g, '$1'), parts: parts, paid: '',
      role: badges.indexOf('broadcaster') >= 0 ? 'host' : badges.indexOf('moderator') >= 0 ? 'mod' : '' }];
  }
  if (e === 'MessageDeletedEvent') return [{ t: 'del', id: (d.message || {}).id }];
  if (e === 'UserBannedEvent') return [{ t: 'delUser', uid: String((d.user || {}).id), name: (d.user || {}).username }];
  if (e === 'ChatroomClearEvent') return [{ t: 'clear' }];
  if (e === 'SubscriptionEvent') return [{ t: 'alert', kind: 'sub', p: 'kick', name: d.username, months: +d.months || 0 }];
  if (e === 'GiftedSubscriptionsEvent') return [{ t: 'alert', kind: 'gift', p: 'kick', name: d.gifter_username || 'Someone', count: (d.gifted_usernames || []).length || 1, to: (d.gifted_usernames || [])[0] }];
  if (e === 'StreamHostEvent') return [{ t: 'alert', kind: 'raid', p: 'kick', name: d.host_username, viewers: +d.number_viewers || 0 }];
  if (e === 'StreamHostedEvent') return [{ t: 'alert', kind: 'raid', p: 'kick', name: (d.user || {}).username, viewers: +((d.message || {}).numberOfViewers) || 0 }];
  if (e === 'KicksGifted') {
    var gift = d.gift || {}, from = d.sender || d.gifter || {};
    if (!from.username) return [];
    return [{ t: 'msg', p: 'kick', id: d.gift_transaction_id || d.id || '', uid: String(from.id || ''), name: from.username, text: String(d.message || gift.name || 'sent a gift'),
      parts: [String(d.message || gift.name || 'sent a gift')], paid: (gift.amount || '') + ' Kicks', role: '' }];
  }
  return [];
}

/* ---------- pop-ups ---------- */
var PLATFORM = { twitch: 'Twitch', kick: 'Kick', youtube: 'YouTube', tiktok: 'TikTok' };

function alertWords(a) {
  var on = ' on ' + PLATFORM[a.p], member = a.p === 'youtube';
  if (a.kind === 'raid') return 'is raiding you' + (a.viewers ? ' with ' + a.viewers + (a.viewers === 1 ? ' viewer' : ' viewers') : '') + on;
  if (a.kind === 'gift') {
    var what = member ? 'membership' : 'sub';
    if (a.count === 1) return 'gifted a ' + what + (a.to ? ' to ' + a.to : '') + on;
    return 'gifted ' + a.count + ' ' + what + 's' + on;
  }
  if (member) return a.months > 1 ? 'has been a YouTube member for ' + a.months + ' months' : 'just became a YouTube member';
  return a.months > 1 ? 'subbed for ' + a.months + ' months' + on : 'just subbed' + on;
}

function followWords(p, n) {
  var word = p === 'youtube' ? 'subscriber' : 'follower';
  return (n > 1 ? n + ' new ' + word + 's' : 'New ' + word) + ' on ' + PLATFORM[p];
}

/** Drops the pop-ups that are the same news twice: single gifts from one big gift, and Kick's doubled raids. */
function AlertGate() {
  var groups = {}, raids = {};
  this.allow = function (a, now) {
    if (!a.name) return false;
    if (a.kind === 'gift' && a.group) { groups[a.group] = now; return true; }
    if (a.kind === 'gift' && a.partOf && groups[a.partOf] !== undefined) return false;
    if (a.kind === 'raid') {
      var k = a.p + ':' + a.name.toLowerCase();
      if (raids[k] !== undefined && now - raids[k] < 60000) return false;
      raids[k] = now;
    }
    return true;
  };
}

/** Watches a follower number and says how many are new. One stale lower reading is ignored. */
function FollowCounter() {
  var last = null, drops = 0;
  this.see = function (n) {
    if (!(n >= 0)) return 0;
    if (last === null) { last = n; return 0; }
    if (n > last) { var up = n - last; last = n; drops = 0; return up; }
    if (n < last) { if (++drops >= 2) { last = n; drops = 0; } } else drops = 0;
    return 0;
  };
}

/* ---------- viewers ---------- */
/** The numbers for the top corner. A site that isn't live counts as 0, and one that can't be read shows a dash. */
function short(n) {
  if (n >= 999950) return (n / 1e6).toFixed(1).replace('.0', '') + 'M';
  if (n >= 100000) return Math.floor(n / 1e3) + 'K';
  return n >= 10000 ? (n / 1e3).toFixed(1).replace('.0', '') + 'K' : n.toLocaleString('en-US');
}
function viewerLine(order, seen, now) {
  var total = 0, items = order.map(function (p) {
    var v = seen[p], n = v && v.n !== null && now - v.at < 200000 ? v.n : null;
    total += n || 0;
    return { p: p, text: '\u201c' + (n === null ? '\u2013' : short(n)) + '\u201d', on: n > 0 };
  });
  return { items: items, total: short(total), words: total === 1 ? 'live viewer' : 'live viewers' };
}

if (typeof module !== 'undefined') module.exports = { hasLink: hasLink, plain: plain, SpamFilter: SpamFilter, parseIrc: parseIrc, twitchParts: twitchParts, fromTwitch: fromTwitch, kickParts: kickParts, fromKick: fromKick, alertWords: alertWords, followWords: followWords, AlertGate: AlertGate, FollowCounter: FollowCounter, viewerLine: viewerLine, short: short };
