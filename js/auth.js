'use strict';
(() => {
  const screen = document.getElementById('loginScreen');
  const system = document.getElementById('salesSystem');
  const form = document.getElementById('loginForm');
  const submit = document.getElementById('loginSubmit');
  const password = document.getElementById('loginPassword');
  const error = document.getElementById('loginError');
  const status = document.getElementById('loginStatus');
  let busy = false;

  async function request(url, body) {
    const response = await fetch(url, { credentials: 'same-origin', ...(body !== undefined ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    } : {}) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to connect. Please try again.');
    return data;
  }
  function setBusy(value, label = 'Log in') {
    busy = value; submit.disabled = value;
    submit.firstElementChild.textContent = label;
    form.setAttribute('aria-busy', String(value));
  }
  async function openSystem() {
    status.textContent = 'Opening your shop...';
    await initApp();
    system.hidden = false;
    screen.inert = true;
    status.textContent = 'Login successful. Opening your shop...';
    submit.firstElementChild.textContent = 'Logged in';
    // Hold the successful login briefly so the upward reveal is easy to follow.
    await new Promise(resolve => setTimeout(resolve, 500));
    // Paint the sales system underneath before sliding the login screen away.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    screen.classList.add('is-leaving');
    // Wait for this element's actual animation, not a timer or a bubbled button event.
    // getAnimations flushes the new style before we wait for the full swipe.
    const swipe = screen.getAnimations().find(animation => animation.transitionProperty === 'transform');
    if (swipe) await swipe.finished.catch(() => {});
    screen.hidden = true;
    system.inert = false;
    password.value = '';
    document.querySelector('[data-tab="inventory"]').focus({ preventScroll: true });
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
      await request('/api/auth/login', { username: form.elements.username.value.trim(), password: password.value });
      await openSystem();
    } catch (err) {
      error.textContent = err.message; status.textContent = '';
      setBusy(false); password.focus();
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
      location.replace('/');
    } catch (err) {
      document.getElementById('logoutError').textContent = err.message;
      button.disabled = false;
    }
  }
  document.getElementById('btnLogout').addEventListener('click', event => {
    const button = event.currentTarget;
    openConfirmModal('Log out?', 'Are you sure you want to log out of the sales system?', () => logout(button), 'Log out');
    document.getElementById('confirmCancelBtn').focus();
  });
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });

  (async () => {
    try {
      const session = await request('/api/auth/session');
      if (session.authenticated) { await openSystem(); return; }
    } catch { error.textContent = 'Cannot connect to the shop. Start the app using the desktop shortcut, then try again.'; }
    status.textContent = ''; setBusy(false);
    document.getElementById('loginUsername').focus();
  })();
})();
