/* Runs inside your own TikTok LIVE page, hidden, with the video stopped. TikTok has no open chat
   connection, so this reads the messages the page shows to anyone watching. No sign-in. */
(function () {
  var C = window.__scCfg;
  if (!C || window.__scRun === C.run) return;
  window.__scRun = C.run;
  function post(o) { o.run = C.run; try { StreamChatSide.post(JSON.stringify(o)); } catch (e) {} }

  // Only the words are needed, so keep the video from playing.
  try { HTMLMediaElement.prototype.play = function () { return Promise.reject(new DOMException('off', 'NotAllowedError')); }; } catch (e) {}
  setInterval(function () { document.querySelectorAll('video').forEach(function (v) { try { v.muted = true; v.pause(); } catch (e) {} }); }, 1500);

  var ROW = '[data-e2e="chat-message"]', SOCIAL = '[data-e2e="social-message"]';
  var began = Date.now(), seen = [], last = '', got = false;
  function mine() { return location.pathname.toLowerCase().indexOf('/@' + C.name) === 0; }
  function state(s, note) { var k = s + (note || ''); if (k !== last) { last = k; post({ t: 'state', s: s, note: note }); } }
  function clean(t) { return (t || '').replace(/\s+/g, ' ').trim(); }

  function pieces(root) {
    var out = [];
    (function walk(n) {
      if (n.nodeType === 3) { if (n.nodeValue) out.push(n.nodeValue); return; }
      if (n.nodeType !== 1) return;
      if (n.tagName === 'IMG') { if (!/badge/i.test(n.className + n.src) && /^https:/.test(n.src)) out.push({ u: n.src, a: n.alt || '' }); return; }
      for (var c = n.firstChild; c; c = c.nextSibling) walk(c);
    })(root);
    return out;
  }
  function body(row, who) {
    var c = row.querySelector('[class*="-DivComment"], .live-shared-ui-chat-list-chat-message-comment, .break-words.align-middle');
    if (c) return c;
    // Otherwise take what comes after the block that holds the name and its badges.
    var info = who.closest('[class*="-DivUserInfo"]') || who.parentNode;
    return info.nextElementSibling || null;
  }
  function take(row, old) {
    var who = row.querySelector('[data-e2e="message-owner-name"]'); if (!who) return;
    var c = body(row, who); if (!c) return;
    var name = clean(who.textContent), parts = pieces(c), text = clean(parts.map(function (p) { return typeof p === 'string' ? p : p.a; }).join(''));
    if (!name || !parts.length || !(text || parts.some(function (p) { return p.u; }))) return;
    var at = row.closest('[data-index]'), key = (at ? at.getAttribute('data-index') : '') + '|' + name + '|' + text;
    if (seen.indexOf(key) >= 0) return;
    seen.push(key); if (seen.length > 80) seen.shift();
    got = true;
    post({ t: 'msg', old: !!old, id: '', uid: name, name: name, text: text, parts: parts, paid: '', role: '' });
  }
  function social(n) {
    var t = clean(n.textContent), who = n.querySelector('[data-e2e="message-owner-name"]');
    var hit = /^(.*?)\s+(followed|subscribed)\b/i.exec(t); if (!hit) return;
    var name = who ? clean(who.textContent) : clean(hit[1]), key = 's|' + name + '|' + hit[2].toLowerCase();
    if (!name || seen.indexOf(key) >= 0) return;
    seen.push(key); if (seen.length > 80) seen.shift();
    post(/^f/i.test(hit[2]) ? { t: 'follow', name: name } : { t: 'alert', kind: 'sub', name: name, months: 0 });
  }
  function each(n, sel, fn) { if (n.nodeType !== 1) return; if (n.matches(sel)) fn(n); n.querySelectorAll(sel).forEach(function (x) { fn(x); }); }

  Array.from(document.querySelectorAll(ROW)).slice(-15).forEach(function (r) { take(r, true); });
  new MutationObserver(function (list) {
    if (!mine()) return;
    list.forEach(function (m) {
      m.addedNodes.forEach(function (n) {
        setTimeout(function () { if (n.isConnected) { each(n, ROW, function (r) { take(r); }); each(n, SOCIAL, social); } }, 40);
      });
      // Rows get reused, so a change inside one can be a new message.
      var t = m.target.nodeType === 1 ? m.target : m.target.parentElement, r = t && t.closest(ROW);
      if (r) setTimeout(function () { if (r.isConnected) take(r); }, 40);
      var s = t && t.closest(SOCIAL);
      if (s) setTimeout(function () { if (s.isConnected) social(s); }, 40);
    });
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });

  function shown(e) { var r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }
  function status() {
    var ld; try { ld = (window.SIGI_STATE || JSON.parse(document.getElementById('SIGI_STATE').textContent)).LiveRoom.liveRoomUserInfo.liveRoom.status; } catch (e) {}
    return ld;
  }
  function people() {
    var e = document.querySelector('[data-e2e="live-people-count"]'), m = /([\d.,]+)\s*([KMB])?/i.exec(e ? e.textContent : '');
    if (m) return m[2] ? Math.round(parseFloat(m[1].replace(',', '.')) * { K: 1e3, M: 1e6, B: 1e9 }[m[2].toUpperCase()]) : +m[1].replace(/[.,]/g, '');
    try { return +(window.SIGI_STATE || JSON.parse(document.getElementById('SIGI_STATE').textContent)).LiveRoom.liveRoomUserInfo.liveRoom.liveRoomStats.userCount; } catch (x) { return null; }
  }
  var waited = 0;
  setInterval(function () {
    post({ t: 'hb' });
    if (!mine()) { state('off'); return later(); }
    if (got || document.querySelector(ROW)) { state('on'); }
    if (last === 'on') post({ t: 'views', n: people() });
    var words = (document.body.innerText || '').slice(0, 20000), age = Date.now() - began;
    if (status() === 4 || /LIVE has ended/i.test(words)) { state('off'); return later(); }
    if (got) return;
    if (Array.from(document.querySelectorAll('[id*="captcha"],[class*="captcha"]')).some(shown)) return state('wait', 'TikTok is asking for a check, so its chat is off for now');
    if (document.querySelector('[data-e2e="chat-room"],[data-e2e="live-chat-container"],[class*="DivChatRoomContent"],.live-shared-ui-chat-list-scrolling-list')) return state('on');
    if (age < 20000) return;
    if (/\blog in\b/i.test(words)) { state('wait', 'TikTok wants a sign-in to show chat'); later(); }
    else { state('off'); later(); }
  }, 5000);
  function later() { if (++waited > 12) location.reload(); }       // look again about once a minute
})();
