/* One PIN lock for all your apps on this device. Turned on in Mini Me: Settings, Security. */
(() => {
  const K = 'device.lock', U = 'device.unlocked', T = 'device.tries', D = document, H = D.documentElement;
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const hash = async (pin, salt) => {
    const e = new TextEncoder(), key = await crypto.subtle.importKey('raw', e.encode(pin), 'PBKDF2', false, ['deriveBits']);
    return [...new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: e.encode(salt), iterations: 310000 }, key, 256))].map((b) => b.toString(16).padStart(2, '0')).join('');
  };
  const due = () => { const l = get(K); return !!l && Date.now() - (get(U) || 0) > l.after * 60000; };
  let box = null;
  const hide = D.createElement('style'); hide.textContent = 'body{visibility:hidden!important}dialog::backdrop{background:#0f2a1c!important}';
  const open = () => { put(U, Date.now()); put(T, null); box?.remove(); box = null; hide.remove(); H.style.overflow = ''; if (D.body) D.body.inert = false; };
  const show = () => {
    if (box) return; H.append(hide);
    if (!D.body) return D.addEventListener('DOMContentLoaded', () => { if (due()) show(); }, { once: true });
    D.body.inert = true; H.style.overflow = 'hidden'; D.querySelectorAll('dialog[open]').forEach((d) => d.close());
    box = D.createElement('div'); const s = box.attachShadow({ mode: 'closed' });
    box.style.cssText = 'position:fixed;inset:0;z-index:2147483647;visibility:visible';
    s.innerHTML = '<style>form{position:absolute;inset:0;background:#127a37;color:#fff;display:grid;place-content:center;gap:14px;text-align:center;font:600 17px/1.5 system-ui,sans-serif;padding:24px}h1{font-size:26px;margin:0}input,button{font:inherit;min-height:52px;border:0;border-radius:14px;box-sizing:border-box;width:min(280px,80vw)}input{font-size:24px;text-align:center;color:#202a24;background:#fff}button{background:#ffd43b;color:#202a24;font-weight:800;cursor:pointer}.f{background:none;color:#fff;text-decoration:underline;font-weight:600}p{margin:0;min-height:1.5em;max-width:280px}:focus-visible{outline:3px solid #202a24;outline-offset:2px}</style><form><h1>Locked</h1><label for="p">Enter your PIN</label><input id="p" type="password" inputmode="numeric" autocomplete="off" maxlength="64"><button>Unlock</button><p role="alert"></p><button type="button" class="f">Forgot your PIN?</button></form>';
    const $ = (q) => s.querySelector(q), msg = (t) => { $('p').textContent = t; }; let code = false;
    H.append(box); $('input').focus();
    $('.f').onclick = () => { code = !code; $('label').textContent = code ? 'Enter your server code' : 'Enter your PIN'; $('input').inputMode = code ? 'text' : 'numeric'; $('input').value = ''; $('.f').textContent = code ? 'Use your PIN' : 'Forgot your PIN?'; msg(''); $('input').focus(); };
    $('form').onsubmit = async (e) => {
      e.preventDefault(); const t = get(T) || { n: 0, until: 0 }, wait = Math.ceil((t.until - Date.now()) / 1000);
      if (wait > 0) return msg('Too many tries. Wait ' + (wait > 90 ? Math.ceil(wait / 60) + ' minutes.' : wait + ' seconds.'));
      const v = $('input').value.trim(), l = get(K); if (!l) return open(); if (!v) return;
      if (code) { if (v === get('minime.server')?.code) { localStorage.removeItem(K); return open(); } } else if (await hash(v, l.salt) === l.hash) return open();
      t.n++; if (t.n >= 5) t.until = Date.now() + Math.min(3600, 30 * 2 ** (t.n - 5)) * 1000; put(T, t);
      $('input').value = ''; msg(code ? 'That isn\'t the right code.' : 'That isn\'t your PIN.');
    };
  };
  const check = () => { if (due()) show(); else if (box) open(); };
  const alive = () => { if (!box && get(K) && !D.hidden && !due()) put(U, Date.now()); };
  check();
  D.addEventListener('visibilitychange', () => { if (D.hidden) { if (!box && get(K)) put(U, Date.now()); } else check(); });
  addEventListener('storage', (e) => { if (e.key === K || e.key === U || e.key === null) check(); });
  let last = 0; for (const n of ['pointerdown', 'keydown']) addEventListener(n, () => { if (Date.now() - last > 5000) { last = Date.now(); alive(); } }, true);
  setInterval(check, 5000);
  window.DeviceLock = {
    on: () => !!get(K), after: () => get(K)?.after ?? 5,
    set: async (pin, after) => { const salt = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16)).join(''); const h = await hash(pin, salt); put(U, Date.now()); put(K, { salt, hash: h, after }); },
    wait: (after) => { const l = get(K); if (l) put(K, { ...l, after }); }, ok: async (pin) => { const l = get(K); return !!l && await hash(pin, l.salt) === l.hash; },
    off: () => localStorage.removeItem(K), now: () => { put(U, 0); show(); },
  };
})();
