// Hosts the apps. Each one is copied from your GitHub and checked for a new version every two minutes,
// so releases still reach your phone by themselves. If GitHub can't be reached, the last good copy stays up.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const OWNER = 'neyshanaddo-Chat', OLD = 'https://neyshanaddo-chat.github.io/';
// address on this server -> repo, and the folder in it to show
const APPS = { 'mini-me': ['My-Life', 'mini-me'], 'Calander-app': ['Calander-app', ''], 'Rostering-app': ['Rostering-app', ''], 'Project-manager': ['Project-manager', ''], 'clock-app': ['clock-app', ''] };
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', webmanifest: 'application/manifest+json', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', ico: 'image/x-icon', woff2: 'font/woff2', woff: 'font/woff', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', ics: 'text/calendar' };
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self' https://n8n.ai-tos.tech; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";
const LOCK = '<script>' + fs.readFileSync(new URL('./lock.js', import.meta.url), 'utf8') + '</script>';
const HOME = (process.env.PUBLIC_URL || '').replace(/\/$/, '') + '/';
let ROOT = '', now = {};

async function update(slug) {
  const [repo] = APPS[slug];
  const refs = await fetch(`https://github.com/${OWNER}/${repo}/info/refs?service=git-upload-pack`, { signal: AbortSignal.timeout(20000) });
  const sha = refs.ok && /([0-9a-f]{40}) refs\/heads\/main/.exec(await refs.text())?.[1];
  if (!sha || now[slug] === sha) return;
  const res = await fetch(`https://codeload.github.com/${OWNER}/${repo}/tar.gz/${sha}`, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error('download ' + res.status);
  const tmp = path.join(ROOT, slug + '.new'), tgz = tmp + '.tgz', to = path.join(ROOT, slug + '@' + sha);
  fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp);
  fs.writeFileSync(tgz, Buffer.from(await res.arrayBuffer()));
  execFileSync('tar', ['xzf', tgz, '-C', tmp]); fs.rmSync(tgz);
  const inner = path.join(tmp, fs.readdirSync(tmp)[0]);
  const page = slug === 'clock-app' ? 'docs/index.html' : path.join(APPS[slug][1], 'index.html');
  if (!fs.existsSync(path.join(inner, page))) throw new Error('no page in the download');
  fs.rmSync(to, { recursive: true, force: true }); fs.renameSync(inner, to); fs.rmSync(tmp, { recursive: true, force: true });
  now[slug] = sha; // only now does anyone see it
  for (const d of fs.readdirSync(ROOT)) if (d.startsWith(slug + '@') && d !== slug + '@' + sha) fs.rmSync(path.join(ROOT, d), { recursive: true, force: true });
  console.log(slug, 'is now', sha.slice(0, 7));
}
const all = async () => { for (const s in APPS) try { await update(s); } catch (e) { console.error('update', s, e.message); } };

export function startApps(dir) {
  ROOT = path.join(dir, 'apps'); fs.mkdirSync(ROOT, { recursive: true });
  for (const d of fs.readdirSync(ROOT)) { const m = /^(.+)@([0-9a-f]{40})$/.exec(d); if (m && APPS[m[1]]) now[m[1]] = m[2]; }
  const loop = async () => { await all(); setTimeout(loop, Object.keys(now).length < Object.keys(APPS).length ? 15000 : 120000); };
  loop();
}

const say = (r, c, t) => { r.writeHead(c, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); r.end(t); };
const goTo = (r, l) => { r.writeHead(302, { location: l, 'cache-control': 'no-store' }); r.end(); };
export function serveApp(q, r, u) {
  if (q.method !== 'GET' && q.method !== 'HEAD') return say(r, 405, 'Not allowed');
  let p; try { p = decodeURIComponent(u.pathname); } catch { return say(r, 400, 'Bad address'); }
  if (p === '/ready') return say(r, Object.keys(now).length === Object.keys(APPS).length ? 200 : 503, Object.keys(now).join(' '));
  if (p === '/') return goTo(r, '/mini-me/');
  if (/^\/My-Life(\/|$)/.test(p)) return goTo(r, '/mini-me/' + u.search);
  const [, slug, rest] = /^\/([^/]+)(\/.*)?$/.exec(p) || [];
  if (!Object.hasOwn(APPS, slug || '')) return say(r, 404, 'Nothing here');
  if (!rest) return goTo(r, '/' + slug + '/');
  if (!now[slug]) return say(r, 503, 'Still getting this app. Try again in a minute.');
  const base = path.join(ROOT, slug + '@' + now[slug], APPS[slug][1]);
  let f = path.join(base, rest);
  if (rest.split('/').some((x) => x.startsWith('.') && x.length) || rest.includes('\0')) return say(r, 404, 'Nothing here');
  try {
    if (fs.statSync(f).isDirectory()) { if (!rest.endsWith('/')) return goTo(r, u.pathname + '/'); f = path.join(f, 'index.html'); }
    if (!fs.realpathSync(f).startsWith(fs.realpathSync(base) + path.sep)) return say(r, 404, 'Nothing here');
    const ext = path.extname(f).slice(1).toLowerCase(); let b = fs.readFileSync(f);
    if (ext === 'html' || ext === 'js') {
      // Links between your apps point here instead of GitHub, so they keep sharing one address.
      let t = b.toString('utf8').replace(new RegExp(OLD + "(?='|\"|(?:My-Life|Calander-app|Rostering-app|Project-manager|clock-app)/)", 'g'), HOME);
      if (ext === 'html') t = t.replace(/<head[^>]*>/i, (h) => h + LOCK).replace('OWN=false', 'OWN=true');
      b = Buffer.from(t);
    }
    const h = { 'content-type': TYPES[ext] || 'application/octet-stream', 'content-length': b.length, 'cache-control': 'no-cache' };
    if (ext === 'html') h['content-security-policy'] = CSP;
    r.writeHead(200, h); r.end(q.method === 'HEAD' ? undefined : b);
  } catch (e) { say(r, e.code === 'ENOENT' || e.code === 'ENOTDIR' ? 404 : 500, 'Nothing here'); }
}
