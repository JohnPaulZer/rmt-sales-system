'use strict';
(() => {
  const screen = document.getElementById('loginScreen');
  const system = document.getElementById('salesSystem');
  const form = document.getElementById('loginForm');
  const submit = document.getElementById('loginSubmit');
  const password = document.getElementById('loginPassword');
  const username = document.getElementById('loginUsername');
  const remember = document.getElementById('rememberUsername');
  const rememberedKey = 'rmt_remembered_username_v1';
  const rememberDuration = 15 * 24 * 60 * 60 * 1000;
  const error = document.getElementById('loginError');
  const status = document.getElementById('loginStatus');
  let busy = false;

  function forgetUsername() {
    try { localStorage.removeItem(rememberedKey); } catch { /* Login works without local storage. */ }
  }
  try {
    const saved = JSON.parse(localStorage.getItem(rememberedKey));
    if (saved && typeof saved.username === 'string' && saved.username.trim() && saved.username.length <= 100 &&
        Number.isFinite(saved.expiresAt) && saved.expiresAt > Date.now()) {
      username.value = saved.username;
      remember.checked = true;
    } else { forgetUsername(); }
  } catch { forgetUsername(); }
  remember.addEventListener('change', () => { if (!remember.checked) forgetUsername(); });
  function rememberUsername(value) {
    if (!remember.checked) { forgetUsername(); return; }
    try {
      localStorage.setItem(rememberedKey, JSON.stringify({ username: value, expiresAt: Date.now() + rememberDuration }));
    } catch { /* A storage restriction must not prevent a successful login. */ }
  }

  async function request(url, body) {
    const response = await fetch(url, { credentials: 'same-origin', signal: AbortSignal.timeout(15000), ...(body !== undefined ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    } : {}) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to connect. Please try again.');
    return data;
  }
  function setBusy(value, label = 'Log in') {
    busy = value; submit.disabled = value;
    remember.disabled = value;
    submit.firstElementChild.textContent = label;
    form.setAttribute('aria-busy', String(value));
  }
  async function openSystem(animate = false) {
    status.textContent = 'Opening your shop...';
    await initApp();
    window.ShopLoading?.progress(92);
    system.hidden = false;
    screen.inert = true;
    if (!animate) await window.ShopLoading?.finish();
    if (animate) {
      status.textContent = 'Login successful. Opening your shop...';
      submit.firstElementChild.textContent = 'Logged in';
      // Only an explicit login plays the success pause and swipe.
      await new Promise(resolve => setTimeout(resolve, 500));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      screen.classList.add('is-leaving');
      const swipe = screen.getAnimations().find(animation => animation.transitionProperty === 'transform');
      if (swipe) await swipe.finished.catch(() => {});
    }
    screen.hidden = true;
    system.inert = false;
    void AppUpdates.start();
    password.value = '';
    document.querySelector('[data-tab="inventory"]').focus({ preventScroll: true });
    if (animate) Walkthrough.offer();
  }

  document.getElementById('togglePassword').addEventListener('click', event => {
    const show = password.type === 'password';
    password.type = show ? 'text' : 'password';
    event.currentTarget.textContent = show ? 'Hide' : 'Show';
    event.currentTarget.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    event.currentTarget.setAttribute('aria-pressed', String(show));
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    error.textContent = ''; status.textContent = '';
    setBusy(true, 'Logging in...');
    try {
      const session = await request('/api/auth/login', { username: username.value.trim(), password: password.value });
      rememberUsername(session.username);
      await openSystem(true);
    } catch (err) {
      error.textContent = err.message; status.textContent = '';
      setBusy(false); password.focus();
      AppDialog.notify(err.message, 'error', 'Unable to log in');
    }
  });
  async function logout(button) {
    button.disabled = true;
    document.getElementById('logoutError').textContent = '';
    try {
      await LocalDatabase.flush();
      await request('/api/auth/logout', {});
      // Hide records immediately, including when navigating back from another page.
      system.hidden = true; system.inert = true;
      // The startup screen consumes this one-time hint, including when storage is blocked.
      location.replace('/?signed-out=1');
    } catch (err) {
      document.getElementById('logoutError').textContent = err.message;
      button.disabled = false;
      AppDialog.notify(err.message, 'error', 'Unable to log out');
    }
  }
  document.getElementById('btnLogout').addEventListener('click', event => {
    const button = event.currentTarget;
    openConfirmModal('Log out?', 'Are you sure you want to log out of the sales system?', () => logout(button), 'Log out');
    document.getElementById('confirmCancelBtn').focus();
  });
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });

  (async () => {
    let connectionFailed = false;
    try {
      const session = await request('/api/auth/session');
      window.ShopLoading?.progress(35);
      if (session.authenticated) { await openSystem(); return; }
    } catch (err) {
      connectionFailed = true;
      error.textContent = err instanceof TypeError || ['TimeoutError', 'AbortError'].includes(err.name)
        ? 'The local app server is not responding. Close and reopen the app, then try again.'
        : err.message || 'The shop could not open. Close and reopen the app, then try again.';
      AppDialog.notify(error.textContent, 'error', 'Unable to open the shop');
    }
    screen.hidden = false;
    screen.inert = true;
    status.textContent = ''; setBusy(false);
    await window.ShopLoading?.finish({ failed: connectionFailed });
    screen.inert = false;
    document.getElementById('loginUsername').focus();
  })();
})();
