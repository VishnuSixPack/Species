// =============================================
//  LOGIN PAGE — login.js
// =============================================

// ── SUPABASE ──
const SUPABASE_URL = 'https://enbdaajcromxmhgcverp.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_NxQj3wE3UqijQVwwUNCfxg_f2uFLRz5';

// Reuse the one shared client. utils.js creates a client under this same
// key when logActivity()/updateLastLogin() run. Two supabase-js clients in
// one page fight over the same navigator.locks entry for the auth token,
// and the second one can wait on that lock forever — no error, no
// rejection, just a button stuck on "Signing in...". One client, one lock.
const dbClient = window._sharedSupabase ||
  (window._sharedSupabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY));

// Nothing here should be able to hang the page. A slow backend and a dead
// one look identical to a user unless we put a clock on the request.
const SIGNIN_TIMEOUT_MS  = 20000;
const PROFILE_TIMEOUT_MS = 8000;

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(label + ' timed out after ' + ms + 'ms')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

document.addEventListener('DOMContentLoaded', function () {

  let signingIn = false;
  const box = document.getElementById('login-box');

  // ── TOGGLE PASSWORD ──
  window.togglePassword = function () {
    const input = document.getElementById('login-password');
    const eye = document.getElementById('login-eye');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    eye.classList.toggle('on', show);
    eye.setAttribute('aria-pressed', String(show));
    eye.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  };

  // ── FORGOT PASSWORD MODAL ──
  window.showForgotModal = function () {
    const o = document.getElementById('forgot-overlay');
    o.classList.add('open'); o.setAttribute('aria-hidden', 'false');
    setTimeout(() => o.querySelector('.btn-close-forgot').focus(), 50);
  };
  window.hideForgotModal = function () {
    const o = document.getElementById('forgot-overlay');
    o.classList.remove('open'); o.setAttribute('aria-hidden', 'true');
  };
  document.getElementById('forgot-overlay').addEventListener('click', function (e) {
    if (e.target === this) hideForgotModal();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && document.getElementById('forgot-overlay').classList.contains('open')) hideForgotModal();
  });

  // ── SOCIAL (not connected yet) ──
  let toastT;
  window.socialSoon = function (name) {
    let t = document.querySelector('.lg-toast');
    if (!t) { t = document.createElement('div'); t.className = 'lg-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = name + ' sign-in isn’t available yet. Use your email and password.';
    t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2800);
  };

  // ── HELPERS ──
  function showError(el, message, fields) {
    el.textContent = message;
    el.style.display = 'block';
    document.querySelectorAll('.login-field').forEach(f => f.classList.remove('bad'));
    (fields || []).forEach(id => document.getElementById(id)?.closest('.login-field')?.classList.add('bad'));
    if (!REDUCED) { box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); }
  }
  function busy(btn, on) {
    btn.disabled = on;
    btn.classList.toggle('busy', on);
    btn.setAttribute('aria-label', on ? 'Signing in' : 'Sign in');
    box.classList.toggle('busy', on);
  }
  function resetButton(btn) { btn.classList.remove('ok'); busy(btn, false); }
  ['login-email', 'login-password'].forEach(id => document.getElementById(id).addEventListener('input', function () {
    this.closest('.login-field').classList.remove('bad');
  }));

  // ── INTRO: the ring fills here while signing in finishes, then the home page carries on from the same point ──
  const C = 301.6;
  function introTo(pct, step) {
    const bar = document.getElementById('introBar'), num = document.getElementById('introNum');
    bar.style.strokeDashoffset = C * (1 - pct / 100);
    num.innerHTML = Math.round(pct) + '<small>%</small>';
    if (step) document.getElementById('introStep').textContent = step;
  }
  async function introCount(from, to, ms, step) {
    if (step) document.getElementById('introStep').textContent = step;
    const t0 = performance.now();
    while (true) {
      const k = Math.min(1, (performance.now() - t0) / ms);
      introTo(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      if (k >= 1) return;
      await new Promise(r => requestAnimationFrame(r));
    }
  }

  // ── HANDLE LOGIN ──
  window.handleLogin = async function () {
    if (signingIn) return;

    const email    = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    const btn      = document.getElementById('login-btn');
    const errorEl  = document.getElementById('login-error');

    errorEl.style.display = 'none';

    if (!email || !password) {
      showError(errorEl, 'Please enter your email and password.', [!email && 'login-email', !password && 'login-password'].filter(Boolean));
      (email ? document.getElementById('login-password') : document.getElementById('login-email')).focus();
      return;
    }

    signingIn = true;
    busy(btn, true);

    // ── 1. Authenticate ──
    let data, error;
    try {
      ({ data, error } = await withTimeout(
        dbClient.auth.signInWithPassword({ email, password }),
        SIGNIN_TIMEOUT_MS,
        'Sign in'
      ));
    } catch (err) {
      console.error('[login] sign-in did not respond:', err);
      resetButton(btn);
      showError(errorEl, 'The server is not responding. Please check your connection and try again in a moment.');
      signingIn = false;
      return;
    }

    if (error) {
      console.warn('[login] sign-in rejected:', error.message);
      resetButton(btn);
      showError(errorEl, 'Invalid email or password. Please try again.', ['login-email', 'login-password']);
      document.getElementById('login-password').select();
      signingIn = false;
      return;
    }

    if (!data || !data.user) {
      resetButton(btn);
      showError(errorEl, 'Sign in did not complete. Please try again.');
      signingIn = false;
      return;
    }

    // ── 2. Suspension check ──
    // select('*') so this works whichever column the schema uses (is_suspended or status).
    let profile = null;
    try {
      const res = await withTimeout(
        dbClient.from('profiles').select('*').eq('id', data.user.id).single(),
        PROFILE_TIMEOUT_MS,
        'Profile lookup'
      );
      if (res.error) console.warn('[login] profile lookup failed:', res.error.message);
      profile = res.data;
    } catch (err) {
      // Fail open: a slow profile read should not lock a legitimate user out.
      console.warn('[login] profile lookup did not respond:', err.message);
    }

    const suspended =
      profile?.is_suspended === true ||
      profile?.status === 'suspended' ||
      profile?.status === 'disabled';

    if (suspended) {
      await dbClient.auth.signOut();
      resetButton(btn);
      showError(errorEl, 'Your account has been suspended. Please contact your administrator.');
      signingIn = false;
      return;
    }

    // ── 3. Signed in: tick on the button, then the intro starts here ──
    document.querySelectorAll('.login-field').forEach(f => f.classList.remove('bad'));
    btn.classList.add('ok');
    btn.setAttribute('aria-label', 'Signed in');
    const intro = document.getElementById('intro');
    if (!REDUCED) {
      await wait(450);
      intro.classList.add('show');
      await wait(250);
    }
    const counting = REDUCED ? Promise.resolve() : introCount(0, 18, 700, 'Signing you in');

    // Audit logging and last-login are bookkeeping; they must never keep a valid user out.
    try {
      await withTimeout(
        Promise.all([
          typeof logActivity === 'function'
            ? logActivity('login', 'auth', data.user.id, `User logged in: ${email}`)
            : Promise.resolve(),
          typeof updateLastLogin === 'function'
            ? updateLastLogin()
            : Promise.resolve()
        ]),
        PROFILE_TIMEOUT_MS,
        'Post-login housekeeping'
      );
    } catch (err) {
      console.warn('[login] post-login housekeeping skipped:', err.message);
    }
    await counting;
    if (!REDUCED) await introCount(18, 24, 300, 'Opening your dashboard');

    // the home page picks the intro up at this percentage, on the same screen
    try { sessionStorage.setItem('smt_intro_from', '24'); } catch (e) {}
    window.location.href = 'home-logged-in.html';
  };

  // The form handles Enter in the fields (submit). Keep Enter from re-submitting
  // while a sign-in runs or while the forgot-password modal is open.
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    const modal = document.getElementById('forgot-overlay').classList.contains('open');
    if (signingIn || (modal && !e.target.closest('.forgot-box'))) e.preventDefault();
  }, true);

});