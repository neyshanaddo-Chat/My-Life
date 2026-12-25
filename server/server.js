// Mini Me's server: keeps encrypted backups and sends his nudges when the app is closed.
// Private: listens on this machine only, and Tailscale is the way in. Backups are encrypted on the phone,
// so this server can store them but can't read them. Nudge texts and their times are readable here.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import webpush from 'web-push';

const DIR = process.env.DATA_DIR || '/data', PORT = +(process.env.PORT || 8130), KEEP = 30;
const ORIGIN = process.env.APP_ORIGIN || 'https://neyshanaddo-chat.github.io';
const HASH = process.env.AUTH_HASH || '';
if (!/^[0-9a-f]{64}$/.test(HASH)) { console.error('AUTH_HASH is missing. Run install.sh.'); process.exit(1); }
const SNAPS = path.join(DIR, 'days'), LATEST = path.join(DIR, 'latest.json'), META = path.join(DIR, 'meta.json');
fs.mkdirSync(SNAPS, { recursive: true });

const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
// Write beside the file, then swap, so a crash never leaves half a backup.
const save = (f, x) => { fs.writeFileSync(f + '.tmp', JSON.stringify(x), { mode: 0o600 }); fs.renameSync(f + '.tmp', f); };
let M = { plan: [], sent: {}, sub: null, at: 0, snap: 0, warned: 0, bk: 195, wake: 465, tz: 'Australia/Perth', name: 'Mini Me', ...read(META, {}) };
if (!M.vapid) M.vapid = webpush.generateVAPIDKeys();
save(META, M);
webpush.setVapidDetails(process.env.CONTACT || 'https://neyshanaddo-chat.github.io/', M.vapid.publicKey, M.vapid.privateKey);

const days = () => fs.readdirSync(SNAPS).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).map((f) => f.slice(0, 10)).sort().reverse();
const local = () => { // the date and minute on your phone's clock
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: M.tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
};
const push = async (n, ttl = 3600) => {
  if (!M.sub) return 'no-phone';
  try { await webpush.sendNotification(M.sub, JSON.stringify(n), { TTL: ttl, urgency: 'high' }); return 'sent'; }
  catch (e) { if (e.statusCode === 404 || e.statusCode === 410) { M.sub = null; save(META, M); return 'phone-gone'; } console.error('push failed', e.statusCode || e.code); return 'failed'; }
};

let busy = false;
export async function tick() {
  if (busy) return; busy = true;
  try {
    const now = Date.now(); let dirty = false;
    for (const n of M.plan) if (n.at <= now && n.at > now - 6e5 && !M.sent[n.id]) {
      const r = await push({ title: M.name, body: n.body, tag: n.id });
      if (r !== 'failed') { M.sent[n.id] = now; dirty = true; } // a failed one is tried again for ten minutes
    }
    for (const k in M.sent) if (M.sent[k] < now - 9 * 864e5) { delete M.sent[k]; dirty = true; }
    const t = local();
    if (t.min >= M.bk && M.day !== t.day && fs.existsSync(LATEST)) {
      try {
        fs.copyFileSync(LATEST, path.join(SNAPS, t.day + '.json')); M.snap = now; M.day = t.day; M.err = '';
        for (const d of days().slice(KEEP)) fs.unlinkSync(path.join(SNAPS, d + '.json'));
      } catch (e) { M.err = e.code === 'ENOSPC' ? 'The server has run out of space.' : 'The server couldn\'t write the file (' + (e.code || 'unknown') + ').'; }
      dirty = true;
    }
    // Problems wait until you're likely up.
    if (t.min >= M.wake && t.min < M.wake + 720 && now - M.warned > 864e5) {
      const quiet = M.at && now - M.at > 36 * 36e5;
      const why = M.err || (quiet ? 'Your phone hasn\'t reached the server for ' + Math.floor((now - M.at) / 36e5) + ' hours. Most likely Tailscale is off, or Mini Me hasn\'t been opened.' : '');
      if (why && await push({ title: M.name + ' couldn\'t back up', body: why, tag: 'backup-' + t.day }, 43200) === 'sent') { M.warned = now; dirty = true; }
    }
    if (dirty) save(META, M);
  } catch (e) { console.error('tick', e.code || e.message); } finally { busy = false; }
}

const int = (v, d) => (Number.isInteger(v) && v >= 0 && v < 1440 ? v : d);
const PUSH_HOST = /(^|\.)(googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;
const okSub = (s) => { try { const u = new URL(s.endpoint); return u.protocol === 'https:' && PUSH_HOST.test(u.hostname) && !!s.keys.p256dh && !!s.keys.auth; } catch { return false; } };
const okTz = (z) => { try { new Intl.DateTimeFormat('en', { timeZone: z }); return typeof z === 'string'; } catch { return false; } };

const server = http.createServer(async (q, r) => {
  const out = (c, o) => { r.writeHead(c, { 'content-type': 'application/json', 'cache-control': 'no-store' }); r.end(JSON.stringify(o)); };
  if (q.headers.origin === ORIGIN) {
    r.setHeader('access-control-allow-origin', ORIGIN); r.setHeader('vary', 'Origin');
    r.setHeader('access-control-allow-headers', 'authorization, content-type'); r.setHeader('access-control-allow-methods', 'GET, POST');
    r.setHeader('access-control-allow-private-network', 'true');
  }
  if (q.method === 'OPTIONS') { r.writeHead(204); return r.end(); }
  const u = new URL(q.url, 'http://x');
  if (u.pathname === '/health') return out(200, { ok: true });
  const got = crypto.createHash('sha256').update((q.headers.authorization || '').replace(/^Bearer /, '')).digest();
  if (!crypto.timingSafeEqual(got, Buffer.from(HASH, 'hex'))) return out(401, { error: 'wrong-code' });
  try {
    if (q.method === 'GET' && u.pathname === '/v1/info') return out(200, { at: M.at, snap: M.snap, days: days(), vapid: M.vapid.publicKey, push: !!M.sub, err: M.err || '' });
    if (q.method === 'GET' && u.pathname === '/v1/copy') {
      const d = u.searchParams.get('d') || '', f = d === 'latest' ? LATEST : days().includes(d) ? path.join(SNAPS, d + '.json') : '';
      const x = f && read(f, null); return x ? out(200, x) : out(404, { error: 'no-copy' });
    }
    if (q.method === 'POST' && u.pathname === '/v1/test') return out(200, { result: await push({ title: M.name, body: 'It works. I can reach you when I\'m closed.', tag: 'test' }) });
    if (q.method === 'POST' && u.pathname === '/v1/state') {
      let n = 0; const parts = [];
      for await (const c of q) { n += c.length; if (n > 8e6) { out(413, { error: 'too-big' }); return q.destroy(); } parts.push(c); }
      let b; try { b = JSON.parse(Buffer.concat(parts)); } catch { return out(400, { error: 'bad-request' }); }
      if (typeof b.data !== 'string' || typeof b.iv !== 'string' || !b.data) return out(400, { error: 'bad-request' });
      const at = Date.now();
      save(LATEST, { data: b.data, iv: b.iv, at });
      M.at = at; M.err = '';
      M.plan = (Array.isArray(b.plan) ? b.plan : []).slice(0, 400).filter((x) => x && Number.isFinite(x.at)).map((x) => ({ id: String(x.id).slice(0, 80), at: x.at, body: String(x.body).slice(0, 300) }));
      M.bk = int(b.bk, M.bk); M.wake = int(b.wake, M.wake); if (okTz(b.tz)) M.tz = b.tz; if (b.name) M.name = String(b.name).slice(0, 18);
      if (okSub(b.sub)) M.sub = { endpoint: b.sub.endpoint, keys: { p256dh: b.sub.keys.p256dh, auth: b.sub.keys.auth } };
      save(META, M);
      return out(200, { at, snap: M.snap, push: !!M.sub });
    }
    out(404, { error: 'not-found' });
  } catch (e) { console.error(e.code || e.message); out(e.code === 'ENOSPC' ? 507 : 500, { error: e.code === 'ENOSPC' ? 'full' : 'server' }); }
});
server.listen(PORT, process.env.HOST || '0.0.0.0', () => console.log('Mini Me server on ' + PORT));
setInterval(tick, +(process.env.TICK || 20000));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(); process.exit(0); });
