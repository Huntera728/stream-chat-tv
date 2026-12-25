/* Runs inside a small hidden kick.com page. Connects the way Kick's own site does since October 2026:
   ask web.kick.com where the chat server is, get a guest pass, then listen. No sign-in. */
(function () {
  var C = window.__scCfg;
  if (!C || window.__scRun === C.run) return;
  function post(o) { o.run = C.run; try { StreamChatSide.post(JSON.stringify(o)); } catch (e) {} }

  var first = null;
  try { first = JSON.parse((document.body.innerText || document.body.textContent || '').trim()); } catch (e) {}
  if (!first && location.pathname.indexOf('/api/') === 0) { post({ t: 'state', s: 'wait', note: 'checking the connection' }); return; }
  window.__scRun = C.run;

  var room = C.room, chan = C.chan, ws = null, n = 0, fails = 0, quiet = null, renew = null, dead = false;
  var id = 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, function () { return (Math.random() * 16 | 0).toString(16); });

  function info(j) {
    if (!j || !j.chatroom) return;
    room = j.chatroom.id; chan = j.id;
    post({ t: 'info', room: room, chan: chan, count: j.followers_count, live: !!j.livestream });
    post({ t: 'views', n: j.livestream ? +j.livestream.viewer_count || 0 : 0 });
  }
  info(first);

  function api(path, body) {
    return fetch('https://web.kick.com/api/v1/realtime/' + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: JSON.stringify(body)
    }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  function pass() { return api('auth/connection', { client_id: id }).then(function (j) { return j.data.token; }); }
  function send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }

  function connect() {
    if (dead) return;
    if (!room) { again('no chat room'); return; }
    var url;
    api('connection', { client: { id: id, type: 'web' }, capabilities: { accepted_providers: [{ provider: 'centrifugo' }] } })
      .then(function (j) {
        (j.data.connections || []).forEach(function (c) { if (c.provider === 'centrifugo' && !url) url = c.credentials.url; });
        if (!/^wss:\/\//.test(url || '')) throw new Error('no chat server offered');
        return pass();
      }).then(function (token) {
        var s = ws = new WebSocket(url), subs = {}, wait = 60000;
        function alive() { clearTimeout(quiet); quiet = setTimeout(function () { s.close(); }, wait); }
        s.onopen = function () { n = 1; send({ id: 1, connect: { token: token, name: 'js' } }); alive(); };
        s.onmessage = function (ev) {
          alive();
          String(ev.data).split('\n').forEach(function (line) {
            if (!line.trim()) return;
            var f; try { f = JSON.parse(line); } catch (e) { return; }
            if (!Object.keys(f).length) { s.send('{}'); return; }          // a ping wants the same back
            if (f.id === 1) {
              if (f.error) { s.close(); return; }
              wait = ((f.connect.ping || 25) + 20) * 1000;
              ['chatrooms.' + room + '.v2', 'chatroom_' + room, 'chatrooms.' + room, 'channel_' + chan].forEach(function (ch) {
                subs[++n] = ch; send({ id: n, subscribe: { channel: ch } });
              });
              keep(f.connect); return;
            }
            if (f.id && subs[f.id]) {
              if (/\.v2$/.test(subs[f.id])) {
                if (f.error) { post({ t: 'state', s: 'wait', note: 'chat refused (' + f.error.code + ')' }); s.close(); }
                else { fails = 0; post({ t: 'state', s: 'on' }); }
              }
              return;
            }
            if (f.id && f.refresh) { keep(f.refresh); return; }
            var pub = f.push && f.push.pub, env = pub && pub.data;
            if (typeof env === 'string') { try { env = JSON.parse(env); } catch (e) { return; } }
            if (!env || !env.event) return;
            var d = env.data;
            if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { return; } }
            post({ t: 'ev', e: env.event, d: d });
          });
        };
        s.onclose = function (ev) { if (ws === s) { ws = null; again('closed ' + ev.code); } };
      }).catch(function (e) { again(String(e && e.message || e)); });
  }
  // The guest pass runs out after about 45 minutes, so swap it before then.
  function keep(c) {
    clearTimeout(renew);
    if (!c || !c.expires || !(c.ttl > 0)) return;
    renew = setTimeout(function () {
      pass().then(function (t) { send({ id: ++n, refresh: { token: t } }); }).catch(function () { if (ws) ws.close(); });
    }, c.ttl * 800);
  }
  function again(why) {
    clearTimeout(quiet); clearTimeout(renew);
    fails++;
    post({ t: 'state', s: 'wait', note: 'reconnecting', why: why, fails: fails });
    setTimeout(connect, Math.min(30000, 1000 * Math.pow(2, Math.min(fails, 5))));
  }
  function count() {
    fetch('/api/v2/channels/' + encodeURIComponent(C.slug), { cache: 'no-store', headers: { 'Accept': 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; }).then(info).catch(function () {});
  }
  setInterval(count, 30000);
  setInterval(function () { post({ t: 'hb' }); }, 20000);
  if (!room) fetch('/api/v2/channels/' + encodeURIComponent(C.slug)).then(function (r) { return r.json(); }).then(info).then(connect, connect);
  else connect();
})();
