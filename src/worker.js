import { DurableObject } from 'cloudflare:workers';

const WEEK = 7 * 24 * 3600 * 1000;
const int = (v, a, b) => (Number.isFinite(v) ? Math.min(b, Math.max(a, Math.round(v))) : a);

// One room is one game. It stores the settings and one document per player.
export class Room extends DurableObject {
  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  // A player's id is secret: others only see that the seat is taken.
  view(path, d, uid) {
    return !d || path === 'meta' ? d || null : { ...d, id: d.id === uid ? uid : 'taken' };
  }

  async webSocketMessage(ws, raw) {
    let m;
    try { if (typeof raw !== 'string' || raw.length > 20000) throw 0; m = JSON.parse(raw); } catch { return ws.close(1008, 'invalid message'); }
    const reply = o => ws.send(JSON.stringify({ id: m.id, ...o }));
    const { op, path, uid } = m;
    if (!['meta', 'w', 'b'].includes(path) || typeof uid !== 'string' || uid.length < 8 || uid.length > 64) return reply({ error: 'invalid_argument' });
    const old = await this.ctx.storage.get(path);
    if (op === 'get') return reply({ data: this.view(path, old, uid) });
    if (op !== 'set' || !m.data || typeof m.data !== 'object') return reply({ error: 'invalid_argument' });
    const next = path === 'meta' ? (old ? null : this.meta(m.data)) : await this.seat(path, m.data, old, uid);
    if (!next) return reply({ error: 'invalid_argument' });
    await this.ctx.storage.put(path, next);
    await this.ctx.storage.setAlarm(Date.now() + WEEK);
    reply({ data: null });
    const out = JSON.stringify({ path, data: this.view(path, next, null) });
    for (const s of this.ctx.getWebSockets()) if (s !== ws) try { s.send(out); } catch {}
  }

  meta(d) {
    return { side: d.side === 'b' ? 'b' : 'w', tc: [int(d.tc?.[0], 0, 180), int(d.tc?.[1], 0, 60)] };
  }

  async seat(side, d, old, uid) {
    if (!(await this.ctx.storage.get('meta')) || (old && old.id !== uid)) return null;
    const other = await this.ctx.storage.get(side === 'w' ? 'b' : 'w');
    if (other?.id === uid) return null;
    const moves = Array.isArray(d.moves) ? d.moves : [], had = old?.moves || [], theirs = other?.moves.length || 0;
    const max = side === 'w' ? theirs + 1 : theirs;
    if (moves.length > 600 || moves.length > Math.max(max, had.length) || had.some((u, i) => u !== moves[i])) return null;
    if (moves.some(u => typeof u !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u))) return null;
    return {
      id: uid, name: String(d.name || 'Player').slice(0, 20), moves,
      left: moves.map((_, i) => int(d.left?.[i], 0, 1e8)),
      hints: Math.min(old ? old.hints : 5, int(d.hints, 0, 5)), // starts at 5 and only goes down
      draw: int(d.draw, 0, 1200), resign: !!(d.resign || old?.resign), quit: !!(d.quit || old?.quit), gone: !!(d.gone || old?.gone), flag: !!(d.flag || old?.flag), claim: !!(d.claim || old?.claim),
      rematch: /^[A-Z2-9]{5}$/.test(d.rematch) ? d.rematch : ''
    };
  }

  async webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch {} }
  async alarm() { for (const s of this.ctx.getWebSockets()) s.close(1000, 'expired'); await this.ctx.storage.deleteAll(); }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), m = /^\/api\/room\/([A-Z2-9]{5})$/.exec(url.pathname);
    if (!m) return new Response('Not found', { status: 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket only', { status: 426 });
    if (req.headers.get('Origin') !== url.origin) return new Response('Forbidden', { status: 403 });
    return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
  }
};
