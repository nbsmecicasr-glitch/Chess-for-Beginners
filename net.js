// Online play without a server of our own: the two browsers talk directly (WebRTC).
// Whoever creates the game holds the room in their browser; PeerJS only introduces them.
window.ChessNet = (() => {
  const rooms = {}, KEY = 'chess-beginners-room-', opts = window.CHESS_PEER || {};
  const load = c => { try { return JSON.parse(localStorage.getItem(KEY + c) || localStorage.getItem('licurici-camera-' + c)); } catch { return null; } };
  const keep = (c, d) => { try { localStorage.setItem(KEY + c, JSON.stringify(d)); } catch {} };
  const int = (v, a, b) => (Number.isFinite(v) ? Math.min(b, Math.max(a, Math.round(v))) : a);
  const ABSENT = { code: 'unavailable', text: "Can't find that game. Check the link or code, and ask your friend to keep the game page open." };

  // Room checks: each player writes only their own seat, moves are only added, hints only go down.
  function seat(d, side, v, uid) {
    const old = d[side], other = d[side === 'w' ? 'b' : 'w'];
    if (!d.meta || !v || typeof v !== 'object' || (old && old.id !== uid) || (other && other.id === uid)) return null;
    const moves = Array.isArray(v.moves) ? v.moves : [], had = old ? old.moves : [], theirs = other ? other.moves.length : 0;
    if (moves.length > 600 || moves.length > Math.max(side === 'w' ? theirs + 1 : theirs, had.length) || had.some((u, i) => u !== moves[i])) return null;
    if (moves.some(u => typeof u !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u))) return null;
    return {
      id: uid, name: String(v.name || 'Player').slice(0, 20), moves, left: moves.map((_, i) => int(v.left?.[i], 0, 1e8)),
      hints: Math.min(old ? old.hints : 5, int(v.hints, 0, 5)), draw: int(v.draw, 0, 1200),
      resign: !!(v.resign || old?.resign), quit: !!(v.quit || old?.quit), gone: !!(v.gone || old?.gone), flag: !!(v.flag || old?.flag), claim: !!(v.claim || old?.claim),
      rematch: /^[A-Z2-9]{5}$/.test(v.rematch) ? v.rematch : ''
    };
  }
  const view = (p, d, uid) => (!d || p === 'meta' ? d || null : { ...d, id: d.id === uid ? uid : 'taken' });

  function room(code, uid) {
    if (rooms[code]) return rooms[code];
    const subs = new Map(), id = 'chess-for-beginners-' + code.toLowerCase();
    const snap = d => ({ exists: !!d, data: () => d || undefined, metadata: { fromCache: false } });
    const emit = (p, d) => { for (const f of subs.get(p) || []) f(snap(d)); };
    let data = load(code), call;

    /* host */
    let hosting = null, line = null;
    const conns = new Set();
    function host() {
      return hosting || (hosting = new Promise((ok, no) => {
        const t = setTimeout(() => no({ code: 'unavailable' }), 12000);
        (function up() {
          const peer = line = new Peer(id, opts);
          let dead = false;
          const again = () => { if (dead) return; dead = true; peer.destroy(); setTimeout(up, 3000); };
          peer.on('open', () => { clearTimeout(t); ok(); });
          peer.on('disconnected', () => { if (!dead) setTimeout(() => { if (!dead && !peer.destroyed && peer.disconnected) try { peer.reconnect(); } catch { again(); } }, 1500); });
          peer.on('error', e => { if (['unavailable-id', 'network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) { if (!conns.size) again(); } });
          peer.on('connection', c => {
            let heard = Date.now();
            const t = setInterval(() => { if (Date.now() - heard > 20000) c.close(); else if (c.open) c.send({ ping: 1 }); }, 5000);
            const off = () => { clearInterval(t); conns.delete(c); };
            c.on('open', () => conns.add(c)); c.on('close', off); c.on('error', off);
            c.on('data', m => {
              heard = Date.now();
              if (!m || typeof m !== 'object' || m.ping) return;
              const { op, path, uid } = m;
              if (!['meta', 'w', 'b'].includes(path) || typeof uid !== 'string' || uid.length < 8 || uid.length > 64) return c.send({ id: m.id, error: 'invalid_argument' });
              if (uid === data.w?.id || uid === data.b?.id) c.player = true;
              if (op === 'get') return c.send({ id: m.id, data: view(path, data[path], uid) });
              const next = op === 'set' && path !== 'meta' ? seat(data, path, m.data, uid) : null;
              if (!next) return c.send({ id: m.id, error: 'invalid_argument' });
              write(path, next, c); c.player = true; c.send({ id: m.id, data: null }); emit(path, view(path, next, null));
            });
          });
        })();
      }));
    }
    function write(p, d, from) { data[p] = d; keep(code, data); for (const c of conns) if (c !== from && c.open) c.send({ path: p, data: view(p, d, null) }); }
    async function hostCall(op, p, d) {
      if (op === 'get') return view(p, data[p], uid);
      const next = p === 'meta' ? d : seat(data, p, d, uid);
      if (!next) throw { code: 'invalid_argument' };
      write(p, next); return null;
    }

    /* guest */
    let conn = null, opening = null, n = 0, tries = 0, missing = false;
    const wait = new Map();
    const open = () => opening || (opening = new Promise((ok, no) => {
      const peer = new Peer(opts);
      let done = false, heard = Date.now(), beat;
      const end = why => {
        if (done) return; done = true; missing = why === ABSENT; clearTimeout(t); clearInterval(beat); opening = conn = null; peer.destroy(); no(why);
        for (const w of wait.values()) w.no(why); wait.clear();
        if (subs.size) setTimeout(() => open().catch(() => {}), Math.min(8000, 800 * 2 ** tries++));
      };
      const t = setTimeout(() => end({ ...ABSENT }), 15000); // no answer: may be our own network
      peer.on('error', e => end(e.type === 'peer-unavailable' ? ABSENT : { code: 'unavailable' }));
      peer.on('open', () => {
        const c = peer.connect(id, { reliable: true, serialization: 'json' });
        c.on('open', () => {
          clearTimeout(t); conn = c; tries = 0; missing = false; heard = Date.now(); ok();
          beat = setInterval(() => { if (Date.now() - heard > 20000) end({ code: 'unavailable' }); else if (c.open) c.send({ ping: 1 }); }, 5000);
          for (const p of subs.keys()) guestCall('get', p).then(d => emit(p, d), () => {});
        });
        c.on('data', m => {
          heard = Date.now();
          if (!m || typeof m !== 'object' || m.ping) return;
          if (m.id) { const w = wait.get(m.id); wait.delete(m.id); if (w) m.error ? w.no({ code: m.error }) : w.ok(m.data); }
          else if (typeof m.path === 'string') emit(m.path, m.data);
        });
        c.on('close', () => end({ code: 'unavailable' })); c.on('error', () => end({ code: 'unavailable' }));
      });
    }));
    async function guestCall(op, path, d) {
      await open();
      return new Promise((ok, no) => {
        const k = ++n, t = setTimeout(() => { wait.delete(k); no({ code: 'unavailable' }); }, 10000);
        wait.set(k, { ok: v => { clearTimeout(t); ok(v); }, no: v => { clearTimeout(t); no(v); } });
        conn.send({ id: k, op, path, uid, data: d });
      });
    }

    // How long the other player has been gone. Counts only while we can reach the
    // introduction server ourselves, so losing our own network never counts against them.
    let gone = 0, asked = 0;
    function away() {
      const now = Date.now(), step = Math.min(5000, now - asked); asked = now;
      const absent = data ? !!line?.open && !line.disconnected && ![...conns].some(c => c.player && c.open) : !conn && missing;
      return gone = absent && navigator.onLine !== false ? gone + step : 0;
    }

    call = (op, p, d) => (data ? hostCall : guestCall)(op, p, d);
    if (data) host().catch(() => {});
    return rooms[code] = {
      snap, call, away,
      async create(meta) { data = {}; try { await host(); } catch (e) { delete rooms[code]; throw e; } write('meta', meta); },
      sub(p, f) {
        if (!subs.has(p)) subs.set(p, new Set());
        subs.get(p).add(f); call('get', p).then(d => f(snap(d)), () => {});
        return () => { subs.get(p)?.delete(f); if (!subs.get(p)?.size) subs.delete(p); };
      }
    };
  }
  return async uid => ({
    doc(path) {
      const [, code, , side] = path.split('/'), p = side || 'meta', r = room(code, uid);
      return {
        get: async () => r.snap(await r.call('get', p)),
        set: d => (p === 'meta' ? r.create(d) : r.call('set', p, d)),
        away: r.away,
        acquire: async () => ({ acquired: true }), // the host accepts one player per seat
        onSnapshot: f => r.sub(p, f)
      };
    }
  });
})();
