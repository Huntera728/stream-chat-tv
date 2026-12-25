/* Twitch only tells signed-in apps how many people are watching, so this asks DecAPI, a free public
   service many stream bots use. It's only ever sent the channel name. */
(function () {
  var C = window.__scCfg;
  if (!C || window.__scRun === C.run) return;
  window.__scRun = C.run;
  function tell(text) {
    var t = String(text || '').trim(), n = /^[\d,]+$/.test(t) ? +t.replace(/,/g, '') : /offline/i.test(t) ? 0 : null;
    try { StreamChatSide.post(JSON.stringify({ run: C.run, t: 'views', n: n })); } catch (e) {}
  }
  tell(document.body && (document.body.innerText || document.body.textContent));
  setInterval(function () {
    fetch(location.href, { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(tell).catch(function () { tell(''); });
  }, 30000);
})();
