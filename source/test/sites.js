/* Stand-ins for Twitch, Kick, YouTube and TikTok, answering on their real names (Chrome is told to
   look for every site here). Shapes follow what each site sends in December 2026. */
const https = require('https'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { WebSocketServer } = require('ws');
const dir = path.join(__dirname, '../build/tls'); fs.mkdirSync(dir, { recursive: true });
if (!fs.existsSync(dir + '/k.pem')) execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', dir + '/k.pem', '-out', dir + '/c.pem', '-days', '30', '-subj', '/CN=test'], { stdio: 'ignore' });
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAHklEQVR42mP8z8BQz0AEYBxVSF+FjEQqZBhVOKoQAE2OCAHV4pOcAAAAAElFTkSuQmCC', 'base64');

const S = module.exports = {
  log: [], live: { youtube: true, tiktok: true }, followers: 292, subs: 148, watch: { twitch: '12', kick: 5, youtube: 1234, tiktok: '1.2K' }, metaOk: true, ttl: 2699, block: {}, yt: [], ytTimeout: 1000, ytAll: true,
  tw: new Set(), kick: new Set(),
  twitch(line) { S.tw.forEach(w => w.send(line + '\r\n')); },
  kickEvent(ch, event, data) { S.kick.forEach(w => { if (w.subs.has(ch)) w.send(JSON.stringify({ push: { channel: ch, pub: { data: { event, data: JSON.stringify(data) }, tags: { event } } } })); }); },
  async start(port) {
    const srv = S.srv = https.createServer({ key: fs.readFileSync(dir + '/k.pem'), cert: fs.readFileSync(dir + '/c.pem') }, web);
    const wss = new WebSocketServer({ noServer: true });
    srv.on('upgrade', (q, sock, head) => {
      const host = q.headers.host.split(':')[0];
      if (host === 'irc-ws.chat.twitch.tv') return wss.handleUpgrade(q, sock, head, twitchSocket);
      // Kick's chat server turns away web pages from other sites.
      if (/^realtime\..*\.platform\.kick\.com$/.test(host) && q.headers.origin === 'https://kick.com') return wss.handleUpgrade(q, sock, head, kickSocket);
      S.log.push('refused socket ' + host + ' from ' + q.headers.origin); sock.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    });
    await new Promise(r => srv.listen(port, r));
  }
};

function twitchSocket(w) {
  let caps = false, nick = '';
  w.on('message', m => String(m).split('\r\n').forEach(l => {
    if (l.startsWith('CAP REQ')) { caps = /tags/.test(l) && /commands/.test(l); w.send(':tmi.twitch.tv CAP * ACK :twitch.tv/tags twitch.tv/commands\r\n'); }
    if (l.startsWith('NICK')) { nick = l.slice(5); w.send(`:tmi.twitch.tv 001 ${nick} :Welcome, GLHF!\r\n:tmi.twitch.tv 376 ${nick} :>\r\n`); }
    if (l.startsWith('JOIN')) {
      const ch = l.slice(5); S.log.push('twitch join ' + ch + ' as ' + nick.replace(/\d+/, 'N') + (caps ? ' +tags' : ''));
      if (ch === '#lynxstv_') { w.send(`:${nick}!x JOIN ${ch}\r\n@emote-only=0;room-id=1;slow=0 :tmi.twitch.tv ROOMSTATE ${ch}\r\n`); S.tw.add(w); }
    }
    if (l.startsWith('PONG')) S.log.push('twitch pong');
  }));
  w.on('close', () => S.tw.delete(w));
}
let tokens = new Set();
function kickSocket(w) {
  w.subs = new Set(); let inside = false, ponged = true;
  const beat = setInterval(() => { if (!ponged) return w.close(3012, 'no pong'); ponged = false; w.send('{}'); }, S.ping || 2000);
  w.on('message', m => String(m).split('\n').forEach(l => {
    const f = JSON.parse(l);
    if (!Object.keys(f).length) { ponged = true; return; }
    if (f.connect) {
      if (!tokens.has(f.connect.token)) return w.close(3500, 'invalid token');
      inside = true; S.log.push('kick connect');
      return w.send(JSON.stringify({ id: f.id, connect: { client: 'c', version: '6.9.7 PRO', expires: true, ttl: S.ttl, ping: 25, pong: true } }));
    }
    if (!inside) return w.close(3501, 'bad request');
    if (f.refresh) { S.log.push('kick refresh ' + tokens.has(f.refresh.token)); return w.send(JSON.stringify({ id: f.id, refresh: { expires: true, ttl: 2699 } })); }
    if (f.subscribe) { w.subs.add(f.subscribe.channel); S.log.push('kick sub ' + f.subscribe.channel); w.send(JSON.stringify({ id: f.id, subscribe: {} }) + '\n'); }
  }));
  S.kick.add(w); w.on('close', () => { clearInterval(beat); S.kick.delete(w); });
}

const chatPage = (actions, menu) => `<html><head><script>ytcfg.set({"INNERTUBE_API_KEY":"KEY","INNERTUBE_CONTEXT":{"client":{"clientName":"WEB","clientVersion":"2.20261222.01.00","note":"a } brace \\" quote"}}});</script></head><body><script>window["ytInitialData"] = ${JSON.stringify({ contents: { liveChatRenderer: {
  continuations: [{ invalidationContinuationData: { continuation: menu ? 'TOP' : 'ALL', timeoutMs: S.ytTimeout } }], actions,
  header: { liveChatHeaderRenderer: { viewSelector: { sortFilterSubMenuRenderer: { subMenuItems: [{ title: 'Top chat' }, { title: 'Live chat', continuation: { reloadContinuationData: { continuation: 'RELOAD_ALL' } } }] } } } } } } })};</script></body></html>`;
S.ytText = (id, name, text, extra) => ({ addChatItemAction: { item: { liveChatTextMessageRenderer: Object.assign({ id, authorName: { simpleText: '@' + name }, authorExternalChannelId: 'UC' + name, message: { runs: [].concat(text).map(t => typeof t === 'string' ? { text: t } : t) }, timestampUsec: '1' }, extra) } } });

function web(q, r) {
  const host = q.headers.host.split(':')[0], u = new URL('https://' + host + q.url), p = u.pathname;
  let body = ''; q.on('data', d => body += d); q.on('end', () => {
    const out = (code, type, b, h) => { r.writeHead(code, Object.assign({ 'content-type': type }, h)); r.end(b); };
    if (S.block[host + p]) return out(S.block[host + p], 'text/html', 'no');
    if (/jtvnw|ggpht|files\.kick|tiktokcdn/.test(host)) return p.includes('broken') ? out(404, 'text/plain', '') : out(200, 'image/png', png);
    if (host === 'streamchat.invalid') return out(200, 'text/html', S.home);
    if (host === 'kick.com') {
      if (p === '/api/v2/channels/lynxstv') { S.log.push('kick info'); return out(200, 'application/json', JSON.stringify({ id: 1773157, slug: 'lynxstv', followers_count: S.followers, livestream: { is_live: true, viewer_count: S.watch.kick, categories: [{ viewers: 6838 }] }, chatroom: { id: 1765757 } })); }
      if (p.startsWith('/popout/lynxstv')) return out(200, 'text/html', '<!doctype html><title>Kick</title><body>chat');
      return out(404, 'application/json', '{"message":"Not found"}');
    }
    if (host === 'web.kick.com') {
      const cors = q.headers.origin === 'https://kick.com' ? { 'access-control-allow-origin': 'https://kick.com', 'access-control-allow-headers': 'content-type,accept', 'access-control-allow-methods': 'POST' } : {};
      if (q.method === 'OPTIONS') return out(204, 'text/plain', '', cors);
      const j = JSON.parse(body);
      if (p === '/api/v1/realtime/connection' && j.client && j.client.type === 'web') return out(200, 'application/json', JSON.stringify({ data: { mode: 'websocket', connections: [{ provider: 'centrifugo', credentials: { url: 'wss://realtime.us-east-1.platform.kick.com/connection/websocket' } }] } }), cors);
      if (p === '/api/v1/realtime/auth/connection' && /^[0-9a-f-]{36}$/.test(j.client_id)) { const t = 'jwt' + Math.random(); tokens.add(t); return out(200, 'application/json', JSON.stringify({ data: { token: t } }), cors); }
      return out(400, 'application/json', '{}', cors);
    }
    if (host === 'decapi.me' && p === '/twitch/viewercount/lynxstv_') return out(200, 'text/plain', S.watch.twitch);
    if (host === 'www.youtube.com') {
      if (p === '/robots.txt' || p === '/t/terms') return out(200, 'text/plain', 'User-agent: *');
      if (p === '/@LynxsTv/live') return out(200, 'text/html', S.live.youtube ? '<link rel="canonical" href="https://www.youtube.com/watch?v=AAAAAAAAAAA"><script>{"videoDetails":{"isLive":true}}</script>' : '<link rel="canonical" href="https://www.youtube.com/channel/UCx">');
      if (p === '/@LynxsTv') return out(200, 'text/html', `<script>{"metadataParts":[{"text":{"content":"${S.subs} subscribers"}}]}</script>`);
      if (p === '/live_chat') { S.log.push('yt chat ' + u.search.slice(0, 40)); return u.searchParams.get('continuation') ? out(S.ytAll ? 200 : 500, 'text/html', chatPage([S.ytText('old1', 'earlier', 'message from before')], false)) : out(200, 'text/html', chatPage([], true)); }
      if (p === '/youtubei/v1/updated_metadata') { const j = JSON.parse(body); S.log.push('yt meta'); return S.metaOk && j.videoId === 'AAAAAAAAAAA' && j.context.client ? out(200, 'application/json', JSON.stringify({ actions: [{ updateViewershipAction: { viewCount: { videoViewCountRenderer: { viewCount: { runs: [{ text: S.watch.youtube.toLocaleString('en-US') }, { text: ' watching now' }] }, isLive: true, originalViewCount: String(S.watch.youtube) } } } }, { updateLikeCount: { n: '99' } }] })) : out(500, 'text/plain', ''); }
      if (p === '/watch') { S.log.push('yt watch'); return out(200, 'text/html', `<script>{"videoViewCountRenderer":{"isLive":true,"originalViewCount":"${S.watch.youtube}"}}</script>`); }
      if (p === '/youtubei/v1/live_chat/get_live_chat') {
        const j = JSON.parse(body); S.ytCont = j.continuation; if (!j.context || !j.context.client.clientVersion) return out(400, 'text/plain', '');
        if (!S.live.youtube) return out(200, 'application/json', '{"responseContext":{}}');
        const actions = S.yt.splice(0);
        return out(200, 'application/json', JSON.stringify({ continuationContents: { liveChatContinuation: { actions, continuations: [{ timedContinuationData: { continuation: j.continuation + '+', timeoutMs: S.ytTimeout } }] } } }));
      }
      return out(404, 'text/html', '');
    }
    if (host === 'www.tiktok.com' && p === '/@lynxstv/live') return out(200, 'text/html', S.live.tiktok ? `<!doctype html><body><video autoplay muted></video><script>fetch('https://pull-flv-x.tiktokcdn.com/stage/stream-1.flv').catch(()=>{})</script>
<div><span data-e2e="live-people-count">${S.watch.tiktok}</span></div><div data-e2e="chat-room"><div id="list"></div><div class="DivBottomStickyMessageContainer" id="foot"></div></div>` : '<!doctype html><body><div class="H2-Medium text-center">LIVE has ended</div>');
    out(404, 'text/html', '');
  });
}
