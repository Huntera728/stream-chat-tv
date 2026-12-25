/* Runs inside a small hidden youtube.com page. Finds your live video, then reads its public
   chat the way YouTube's own chat window does. No sign-in. */
(function () {
  var C = window.__scCfg;
  if (!C || window.__scRun === C.run) return;
  window.__scRun = C.run;
  function post(o) { o.run = C.run; try { StreamChatSide.post(JSON.stringify(o)); } catch (e) {} }
  function get(u) {
    return fetch(u, { credentials: 'include', cache: 'no-store' }).then(function (r) {
      if (!r.ok) { var e = new Error('HTTP ' + r.status); e.code = r.status; throw e; }
      return r.text();
    });
  }
  // Pulls the {...} that follows a marker out of a page, minding braces inside quotes.
  function grab(h, marker) {
    var i = h.indexOf(marker); if (i < 0) return null;
    i = h.indexOf('{', i); if (i < 0) return null;
    for (var j = i, deep = 0, q = false; j < h.length; j++) {
      var c = h[j];
      if (q) { if (c === '\\') j++; else if (c === '"') q = false; }
      else if (c === '"') q = true;
      else if (c === '{') deep++;
      else if (c === '}' && --deep === 0) { try { return JSON.parse(h.slice(i, j + 1)); } catch (e) { return null; } }
    }
    return null;
  }
  var at = '/@' + encodeURIComponent(C.name.replace(/^@/, '')), seen = {}, order = [], fails = 0;

  function look() {
    video = null;
    get(at + '/live').then(function (h) {
      var v = /<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/.exec(h);
      var live = /"isLive(?:Now)?"\s*:\s*true/.test(h), soon = /"isUpcoming"\s*:\s*true/.test(h);
      if (!v || !(live || soon)) { fails = 0; post({ t: 'state', s: 'off' }); setTimeout(look, 40000); return; }
      return open(v[1]);
    }).catch(function (e) {
      if (e.code === 404) { post({ t: 'state', s: 'bad', note: 'no channel with that name' }); setTimeout(look, 300000); return; }
      again(e);
    });
  }
  function again(e) {
    fails++;
    post({ t: 'state', s: 'wait', note: 'reconnecting', why: String(e && e.message || e), fails: fails });
    setTimeout(look, Math.min(60000, 3000 * Math.pow(2, Math.min(fails, 5))));
  }
  function room(h) {
    var d = grab(h, 'ytInitialData');
    return d && d.contents && d.contents.liveChatRenderer || null;
  }
  function next(list) {
    var c = (list || [])[0] || {}, k = c.invalidationContinuationData || c.timedContinuationData || c.reloadContinuationData;
    return k ? { c: k.continuation, ms: k.timeoutMs } : null;
  }
  function open(id) {
    return get('/live_chat?is_popout=1&v=' + id).then(function (h) {
      var r = room(h);
      if (!r) { post({ t: 'state', s: 'wait', note: 'chat is turned off on this stream' }); setTimeout(look, 60000); return; }
      // The first view is "Top chat", which leaves messages out. The second one in the menu has them all.
      var all; try { all = r.header.liveChatHeaderRenderer.viewSelector.sortFilterSubMenuRenderer.subMenuItems[1].continuation.reloadContinuationData.continuation; } catch (e) {}
      if (!all) return begin(h, r, id);
      return get('/live_chat?continuation=' + encodeURIComponent(all)).then(function (h2) {
        var r2 = room(h2); return begin(r2 ? h2 : h, r2 || r, id);
      }, function () { return begin(h, r, id); });
    });
  }
  // How many are watching: YouTube's own small "what's changed" call, or the video page if that fails.
  var video = null, about = null;
  function watching() {
    if (!video) return;
    var v = video;
    fetch('/youtubei/v1/updated_metadata?prettyPrint=false', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ context: about, videoId: v }) })
      .then(function (r) { if (!r.ok) throw 0; return r.text(); }).then(function (t) { var n = viewers(t); if (n === null) throw 0; return n; })
      .catch(function () { return get('/watch?v=' + v).then(viewers); })
      .then(function (n) { if (video === v) post({ t: 'views', n: n }); }).catch(function () {});
  }
  function viewers(t) {
    var m = /"originalViewCount"\s*:\s*"(\d+)"/.exec(t) || /"([\d,]+) watching now"/.exec(t) || /"text"\s*:\s*"([\d,]+)"\s*\}\s*,\s*\{\s*"text"\s*:\s*" watching/.exec(t);
    return m ? +m[1].replace(/,/g, '') : null;
  }
  setInterval(watching, 30000);
  function begin(h, r, id) {
    var ctx = grab(h, '"INNERTUBE_CONTEXT"'), key = (/"INNERTUBE_API_KEY"\s*:\s*"([^"]+)"/.exec(h) || [])[1], c = next(r.continuations);
    if (!ctx || !c) throw new Error('chat page changed');
    act((r.actions || []).slice(-15), true);
    fails = 0; post({ t: 'state', s: 'on' });
    video = id; about = ctx; watching();
    poll(ctx, key, c);
  }
  function poll(ctx, key, c) {
    var bad = 0;
    (function step() {
      fetch('/youtubei/v1/live_chat/get_live_chat?prettyPrint=false' + (key ? '&key=' + encodeURIComponent(key) : ''), {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ context: ctx, continuation: c.c })
      }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (j) {
        bad = 0;
        var l = j.continuationContents && j.continuationContents.liveChatContinuation, nx = l && next(l.continuations);
        if (l) act(l.actions || [], false);
        if (!nx) { post({ t: 'state', s: 'off' }); setTimeout(look, 5000); return; }        // the stream ended
        c = nx; setTimeout(step, Math.min(10000, Math.max(1000, c.ms || 3000)));
      }).catch(function (e) {
        if (++bad > 4) return again(e);
        setTimeout(step, 2000 * bad);
      });
    })();
  }

  function runs(o) { return o ? (o.runs || (o.simpleText ? [{ text: o.simpleText }] : [])) : []; }
  function words(o) { return runs(o).map(function (r) { return r.text || (r.emoji && (r.emoji.isCustomEmoji ? '' : r.emoji.emojiId)) || ''; }).join(''); }
  function parts(o) {
    return runs(o).map(function (r) {
      if (!r.emoji) return r.text || '';
      var e = r.emoji, img = ((e.image || {}).thumbnails || []).slice(-1)[0];
      if (!e.isCustomEmoji) return e.emojiId;
      return img ? { u: img.url, a: (e.shortcuts || [''])[0] } : (e.shortcuts || [''])[0];
    });
  }
  function role(r) {
    var out = '';
    (r.authorBadges || []).forEach(function (b) {
      var i = ((b.liveChatAuthorBadgeRenderer || {}).icon || {}).iconType;
      if (i === 'OWNER') out = 'host'; else if (i === 'MODERATOR' && !out) out = 'mod';
    });
    return out;
  }
  function act(list, old) {
    list.forEach(function (a) {
      try { one(a, old); } catch (e) {}
    });
  }
  function one(a, old) {
    if (a.replayChatItemAction) { (a.replayChatItemAction.actions || []).forEach(function (x) { one(x, true); }); return; }
    var gone = a.markChatItemAsDeletedAction || a.removeChatItemAction;
    if (gone) return post({ t: 'del', id: gone.targetItemId });
    var out = a.markChatItemsByAuthorAsDeletedAction || a.removeChatItemByAuthorAction;
    if (out) return post({ t: 'delUser', uid: out.externalChannelId });
    if (a.addBannerToLiveChatCommand && !old) {
      var ban = a.addBannerToLiveChatCommand.bannerRenderer.liveChatBannerRenderer.contents.liveChatBannerRedirectRenderer;
      // Your own "go watch this next" banner has a button too, so go by the wording for an incoming raid.
      if (ban && /just joined/i.test(words(ban.bannerMessage))) post({ t: 'alert', kind: 'raid', name: (runs(ban.bannerMessage).filter(function (r) { return r.bold; })[0] || runs(ban.bannerMessage)[0]).text.replace(/^@/, '').trim(), viewers: 0 });
      return;
    }
    var item = a.addChatItemAction && a.addChatItemAction.item; if (!item) return;
    var kind = Object.keys(item)[0], r = item[kind];
    if (!r || !r.id || seen[r.id]) return;
    seen[r.id] = 1; order.push(r.id); if (order.length > 600) delete seen[order.shift()];
    var name = words(r.authorName).replace(/^@/, '');
    if (kind === 'liveChatSponsorshipsGiftPurchaseAnnouncementRenderer') {
      var hd = (r.header || {}).liveChatSponsorshipsHeaderRenderer || {}, num = /(\d+)/.exec(words(hd.primaryText));
      if (!old) post({ t: 'alert', kind: 'gift', name: words(hd.authorName).replace(/^@/, ''), count: num ? +num[1] : 1 });
      return;
    }
    if (kind === 'liveChatMembershipItemRenderer') {
      var mo = /(\d+)/.exec(words(r.headerPrimaryText));
      if (!old) post({ t: 'alert', kind: 'sub', name: name, months: mo ? +mo[1] : 0 });
      if (!r.message) return;
    } else if (!/^liveChat(TextMessage|PaidMessage|PaidSticker)Renderer$/.test(kind)) return;
    post({ t: 'msg', old: !!old, id: r.id, uid: r.authorExternalChannelId, name: name, text: words(r.message), parts: parts(r.message),
      paid: r.purchaseAmountText ? words(r.purchaseAmountText) : '', role: role(r) });
  }

  // Free subscribers aren't in the chat, only a number on the channel page (exact while it's under 1,000).
  function count() {
    get(at).then(function (h) {
      var m = /"(?:content|simpleText)"\s*:\s*"([\d,]+) subscribers?"/.exec(h);
      if (m) post({ t: 'info', count: +m[1].replace(/,/g, '') });
    }).catch(function () {});
  }
  count(); setInterval(count, 120000);
  setInterval(function () { post({ t: 'hb' }); }, 20000);
  look();
})();
