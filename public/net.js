// Legătura online: aceeași interfață (doc/get/set/acquire/onSnapshot) peste un WebSocket pe cameră.
window.LicuriciNet = (() => {
  const rooms = {};
  function room(code, uid) {
    if (rooms[code]) return rooms[code];
    let ws = null, n = 0, tries = 0, opening = null;
    const wait = new Map(), subs = new Map();
    const open = () => opening || (opening = new Promise((ok, no) => {
      ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/api/room/' + code);
      const t = setTimeout(() => ws.close(), 10000);
      ws.onopen = () => { clearTimeout(t); tries = 0; ok(); for (const p of subs.keys()) call('get', p).then(d => emit(p, d), () => {}); };
      ws.onmessage = e => {
        const m = JSON.parse(e.data);
        if (m.id) { const w = wait.get(m.id); wait.delete(m.id); if (w) m.error ? w.no({ code: m.error }) : w.ok(m.data); }
        else emit(m.path, m.data);
      };
      ws.onclose = () => {
        clearTimeout(t); opening = null; no({ code: 'unavailable' });
        for (const w of wait.values()) w.no({ code: 'unavailable' }); wait.clear();
        if (subs.size) setTimeout(() => open().catch(() => {}), Math.min(15000, 500 * 2 ** tries++));
      };
    }));
    const snap = d => ({ exists: !!d, data: () => d || undefined, metadata: { fromCache: false } });
    const emit = (p, d) => { for (const f of subs.get(p) || []) f(snap(d)); };
    async function call(op, path, data) {
      await open();
      return new Promise((ok, no) => {
        const id = ++n;
        const t = setTimeout(() => { wait.delete(id); no({ code: 'unavailable' }); ws.close(); }, 10000);
        wait.set(id, { ok: v => { clearTimeout(t); ok(v); }, no: v => { clearTimeout(t); no(v); } });
        ws.send(JSON.stringify({ id, op, path, uid, data }));
      });
    }
    return rooms[code] = {
      call, snap,
      sub(p, f) {
        if (!subs.has(p)) subs.set(p, new Set());
        subs.get(p).add(f);
        call('get', p).then(d => f(snap(d)), () => {});
        return () => { subs.get(p)?.delete(f); if (!subs.get(p)?.size) subs.delete(p); };
      }
    };
  }
  return async uid => ({
    doc(path) {
      const [, code, , seat] = path.split('/'), p = seat || 'meta', r = room(code, uid);
      return {
        get: async () => r.snap(await r.call('get', p)),
        set: d => r.call('set', p, d),
        acquire: async () => ({ acquired: true }), // serverul acceptă un singur jucător pe loc
        onSnapshot: f => r.sub(p, f)
      };
    }
  });
})();
