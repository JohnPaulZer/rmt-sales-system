'use strict';
(() => {
  const demo = document.documentElement.hasAttribute('data-loading-demo');
  if (!demo) {
    const navigation = performance.getEntriesByType('navigation')[0]?.type;
    const address = new URL(location.href);
    const signedOut = address.searchParams.get('signed-out') === '1';
    let alreadyOpened = Boolean(history.state?.rmtStartupShown);
    try {
      alreadyOpened ||= sessionStorage.getItem('rmt_startup_shown') === '1';
      sessionStorage.setItem('rmt_startup_shown', '1');
    } catch { /* Navigation type and history still suppress repeat startup when storage is blocked. */ }
    try {
      if (signedOut) address.searchParams.delete('signed-out');
      history.replaceState({ ...history.state, rmtStartupShown: true }, '', address.pathname + address.search + address.hash);
    } catch { /* The loading screen must never prevent the app from opening. */ }
    if (alreadyOpened || signedOut || navigation === 'reload' || navigation === 'back_forward') {
      window.ShopLoading = Object.freeze({ finish: async () => {}, progress: () => {} });
      return;
    }
  }
  const assetRoot = document.currentScript.src.replace(/js\/loading\.js(?:\?.*)?$/, 'assets/');
  const icons = {
    steak: '<path d="M11 17C14 7 32 6 43 12c10 6 14 18 10 29-4 12-14 14-23 7-7-5-16 2-22-6-5-8 0-16 3-25Z"/><path d="M16 20c3-7 14-9 23-4 8 4 11 13 8 20-3 8-10 9-16 5-6-4-12 2-16-4-3-5-1-10 1-17Z" fill="none"/><path d="m25 20 1 8 9 6m-9-6 9-6m-13 8-3 5m17-1 6 4" fill="none"/>',
    chop: '<path d="M16 14c-9 5-11 17-5 25 6 9 20 9 27 1 6-7 2-16-5-22-6-5-11-7-17-4Z"/><path d="m33 18 9-8c-1-5 5-7 7-4 5-2 8 4 4 7l-13 13M17 20c-5 4-5 11-1 15 4 5 12 5 16 0 4-4 0-9-4-13-4-3-7-4-11-2Z" fill="none"/>',
    chicken: '<path d="M13 13c-9 6-8 17-1 24 7 7 17 6 23-1l5-10c2-9-6-18-15-17-5 0-9 1-12 4Z"/><path d="m35 34 10 10c-1 4 2 8 6 6 4 3 9-2 6-6 2-4-2-8-6-6L40 27M16 16c-4 2-6 6-5 11" fill="none"/>',
    sausage: '<path d="M14 14c-6-3-12 1-10 7 4 15 19 25 35 21 8-1 13-5 15-10 3-7-4-12-9-8-7 8-23 3-27-7l-4-3Z"/><path d="m4 18-3-8 8 2m42 13 9-2-4 9M17 22l-5 7m14-3-3 8m14-7 1 8" fill="none"/>',
    cleaver: '<path d="M7 25h32v23H13a6 6 0 0 1-6-6V25Z"/><path d="M37 25 44 7c2-4 8-2 7 2l-7 20-7-4Z"/><circle cx="14" cy="31" r="2" fill="none"/>',
    knife: '<path d="m9 47 27-30 9 8C36 37 25 46 9 47Z"/><path d="m36 17 11-12c3-3 10 2 7 6L45 25M47 11l2 2" fill="none"/>',
    flame: '<path d="M31 5c3 14-13 16-15 28-6-2-7-9-7-9-8 18 3 31 19 31 19 0 30-15 19-35-2 7-6 8-6 8 0-10-6-19-10-23Z"/><path d="M29 31c1 9-7 9-7 15 0 8 14 9 16 1 2-6-5-9-9-16Z" fill="none"/>',
    grill: '<path d="M7 29h48c-2 13-11 20-24 20S9 42 7 29Zm9 19-5 11m35-11 5 11M17 52h28M17 5c-8 8 8 9 0 17M31 3c-8 8 8 9 0 17M45 5c-8 8 8 9 0 17" fill="none"/>',
    herb: '<path d="M13 55 44 8M20 44C7 44 7 35 8 28c9 1 16 5 12 16Zm8-12C16 31 17 20 18 17c9 0 14 5 10 15Zm8-12C27 19 27 9 29 5c8 1 12 6 7 15Zm-9 16c2-12 14-12 20-9-3 9-10 15-20 9Zm-8 13c4-10 16-9 22-6-5 9-12 13-22 6Z" fill="none"/>',
  };
  const icon = (name, cls = '') => `<svg class="${cls}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#shop-icon-${name}"/></svg>`;
  const screen = document.createElement('section');
  screen.id = 'shopLoading';
  screen.className = 'shop-loading';
  screen.setAttribute('aria-label', 'Ricky’s Meat Shop is loading');
  screen.innerHTML = `
    <svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${Object.entries(icons).map(([name, path]) => `<symbol id="shop-icon-${name}" viewBox="0 0 64 64">${path}</symbol>`).join('')}</defs></svg>
    <div class="shop-loading__backdrop" aria-hidden="true"></div><div class="shop-loading__shade" aria-hidden="true"></div><div class="shop-loading__grain" aria-hidden="true"></div>
    <div class="shop-loading__top"><div class="shop-loading__signature">${icon('cleaver')}<span class="shop-loading__signature-text">RICKY’S<small>MEAT SHOP</small></span></div><span class="shop-loading__top-note">Your neighborhood butcher</span></div>
    <div class="shop-loading__decor" aria-hidden="true">${['steak', 'chop', 'herb', 'sausage', 'knife', 'flame', 'chicken', 'cleaver', 'grill'].map(name => icon(name, 'shop-float')).join('')}</div>
    <div class="shop-loading__steam shop-loading__steam--left" aria-hidden="true"></div><div class="shop-loading__steam shop-loading__steam--right" aria-hidden="true"></div>
    <div class="shop-loading__main">
      <div class="shop-loading__glow" aria-hidden="true"></div>
      <img class="shop-loading__logo" src="${assetRoot}rickys-meat-shop-logo.png" width="164" height="164" alt="Ricky’s Meat Shop logo" fetchpriority="high" />
      <p class="shop-loading__eyebrow">A cut above. Every day.</p>
      <h1 class="shop-loading__title"><span>RICKY’S</span><small>MEAT SHOP</small></h1>
      <p class="shop-loading__tagline">Fresh Cuts<i>.</i> Quality Meat<i>.</i> Every Time<i>.</i></p>
      <div class="shop-loading__progress">
        <div class="shop-board" role="progressbar" aria-label="Preparing your fresh cuts" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-valuetext="Selecting the freshest cuts… 0%">
          <div class="shop-board__groove" aria-hidden="true"><div class="shop-board__wash"></div></div>
          <div class="shop-board__cuts" aria-hidden="true">${['steak', 'chop', 'chicken', 'sausage', 'steak'].map(name => icon(name, 'shop-board__cut')).join('')}</div>
          <svg class="shop-board__knife" viewBox="0 0 64 76" aria-hidden="true"><defs><linearGradient id="shop-steel" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff8e8"/><stop offset=".45" stop-color="#d9d6cd"/><stop offset=".5" stop-color="#fffdf5"/><stop offset="1" stop-color="#9c9d96"/></linearGradient></defs><path d="M38 26 44 5c1-4 11-1 10 3l-7 22Z" fill="#44271b" stroke="#bf9468" stroke-width="1.2"/><path d="m47 11 1 0m-3 9 1 0" stroke="#e6cba2" stroke-width="2.7" stroke-linecap="round"/><path d="m9 27 31-4 9 8-1 32c-14 4-28 2-37-4L9 27Z" fill="url(#shop-steel)" stroke="#fbedd5" stroke-width="1"/><path d="M12 58c12 5 23 6 36 3" fill="none" stroke="#fffef7" stroke-width="2"/><circle cx="16" cy="33" r="2.3" fill="#76533c"/></svg>
        </div>
        <div class="shop-loading__track" aria-hidden="true"><div class="shop-loading__fill"></div></div>
        <div class="shop-loading__status"><p class="shop-loading__message" role="status" aria-live="polite">Selecting the freshest cuts…</p><span class="shop-loading__percentage" aria-hidden="true"><span>0</span><small>%</small></span></div>
      </div>
      <p class="shop-loading__quality">${icon('herb')} Carefully selected. Expertly prepared.</p>
      ${demo ? '<div class="shop-loading__controls"><button type="button" id="shopLoadingPause" aria-label="Pause loading preview">Pause</button><button type="button" id="shopLoadingReplay"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 10a8 8 0 1 1 1 7M4 4v6h6"/></svg>Replay</button></div>' : ''}
    </div>
    <div class="shop-loading__footer"><span>Good food starts with great cuts.</span><p>Freshness is worth the wait.</p><div class="shop-loading__footer-mark">${icon('flame')} The finest, every time</div></div>`;
  document.body.prepend(screen);
  document.body.classList.add('is-shop-loading');
  const progress = screen.querySelector('[role="progressbar"]');
  const message = screen.querySelector('.shop-loading__message');
  const percentage = screen.querySelector('.shop-loading__percentage > span');
  const cuts = [...screen.querySelectorAll('.shop-board__cut')];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  // Let every preparation message play, even when the local app is ready immediately.
  const minimumDuration = 8000;
  const previewDuration = minimumDuration + 1000;
  const messages = ['Selecting the freshest cuts…', 'Preparing today’s specials…', 'Trimming the best cuts…', 'Firing up the grill…', 'Almost ready to serve…'];
  let value = 0, start = performance.now(), frame = 0, done = false, completion;
  let paused = false, elapsed = 0, previous = performance.now();
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const pacedProgress = () => Math.min(92, 92 * (performance.now() - start) / minimumDuration);

  function render(next, customMessage) {
    value = Math.max(value, Math.min(100, next));
    const rounded = Math.floor(value);
    screen.style.setProperty('--cut', `${value}%`);
    progress.setAttribute('aria-valuenow', String(rounded));
    percentage.textContent = String(rounded);
    const label = customMessage || (value >= 100 ? 'Fresh cuts. Ready to serve.' : messages[Math.min(4, Math.floor(value / 20))]);
    if (message.textContent !== label) message.textContent = label;
    progress.setAttribute('aria-valuetext', `${label} ${rounded}%`);
    cuts.forEach((cut, index) => cut.classList.toggle('is-prepared', value >= (index + .5) * 20));
    screen.classList.toggle('is-complete', value >= 100);
  }
  function tick(now) {
    const delta = Math.min(now - previous, 100);
    previous = now;
    if (!paused && !done) {
      elapsed += delta;
      if (demo) {
        render(Math.min(100, elapsed / previewDuration * 100));
        if (value >= 100) {
          done = true;
          document.getElementById('shopLoadingPause').disabled = true;
          return;
        }
      } else {
        // Estimated progress is capped until authentication and app setup actually finish.
        render(pacedProgress());
        if (elapsed > 12000) render(value, 'Taking a little longer. Still preparing…');
      }
    }
    if (!done) frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);

  async function finish({ failed = false } = {}) {
    if (completion) return completion;
    completion = (async () => {
      if (!failed) await delay(Math.max(0, minimumDuration - (performance.now() - start)));
      done = true;
      cancelAnimationFrame(frame);
      if (!failed) {
        const from = value, began = performance.now();
        await new Promise(resolve => {
          function complete(now) {
            const portion = reducedMotion.matches ? 1 : Math.min(1, (now - began) / 420);
            render(from + (100 - from) * (1 - Math.pow(1 - portion, 3)));
            if (portion < 1) requestAnimationFrame(complete); else resolve();
          }
          requestAnimationFrame(complete);
        });
        render(100);
        if (!reducedMotion.matches) await delay(220);
      }
      screen.classList.add('is-leaving');
      if (!reducedMotion.matches) await delay(450);
      screen.hidden = true;
      document.body.classList.remove('is-shop-loading');
    })();
    return completion;
  }
  if (demo) {
    const pauseButton = document.getElementById('shopLoadingPause');
    pauseButton.addEventListener('click', () => {
      paused = !paused;
      screen.classList.toggle('is-paused', paused);
      pauseButton.textContent = paused ? 'Resume' : 'Pause';
      pauseButton.setAttribute('aria-label', `${paused ? 'Resume' : 'Pause'} loading preview`);
    });
    document.getElementById('shopLoadingReplay').addEventListener('click', () => {
      cancelAnimationFrame(frame);
      value = elapsed = 0;
      done = paused = false;
      previous = start = performance.now();
      screen.classList.remove('is-paused');
      pauseButton.disabled = false;
      pauseButton.textContent = 'Pause';
      pauseButton.setAttribute('aria-label', 'Pause loading preview');
      render(0);
      frame = requestAnimationFrame(tick);
    });
  }
  window.ShopLoading = Object.freeze({ finish, progress: next => { if (!done) render(Math.min(next, pacedProgress())); } });
})();
