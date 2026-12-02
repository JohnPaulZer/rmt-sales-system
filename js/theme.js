'use strict';
// Plain-JavaScript adaptation of Magic UI's circular View Transitions theme toggle.
// https://magicui.design/docs/components/animated-theme-toggler
(() => {
  const root = document.documentElement;
  const key = 'rmt_theme';
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const sun = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>';
  const moon = '<path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/>';
  let busy = false;
  function savedTheme() {
    try { const value = localStorage.getItem(key); return ['light', 'dark'].includes(value) ? value : null; }
    catch { return null; }
  }
  function applyTheme(theme, persist = false) {
    root.dataset.theme = theme;
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme;
    if (persist) { try { localStorage.setItem(key, theme); } catch {} }
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#171412' : '#faf7f2');
    for (const button of document.querySelectorAll('[data-theme-toggle]')) {
      const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
      button.setAttribute('aria-label', label);
      button.title = label;
      button.setAttribute('aria-pressed', String(theme === 'dark'));
      button.innerHTML = `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${theme === 'dark' ? sun : moon}</svg>`;
    }
  }
  // Set the theme before the page paints, so reloads do not flash the other theme.
  applyTheme(savedTheme() || (systemTheme.matches ? 'dark' : 'light'));

  async function fadeTheme(next) {
    applyTheme(next, true);
    // Keep feedback visible without a large moving reveal on reduced-motion devices.
    await root.animate([{ opacity: 0.45 }, { opacity: 1 }], {
      duration: reducedMotion.matches ? 250 : 400, easing: 'ease-out'
    }).finished.catch(() => {});
  }

  async function toggleTheme(button) {
    if (busy) return;
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    busy = true;
    const buttons = [...document.querySelectorAll('[data-theme-toggle]')];
    buttons.forEach(item => item.setAttribute('aria-disabled', 'true'));
    let transition;
    try {
      if (!document.startViewTransition || reducedMotion.matches) {
        await fadeTheme(next);
        return;
      }
      const bounds = button.getBoundingClientRect();
      const x = bounds.left + bounds.width / 2, y = bounds.top + bounds.height / 2;
      const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      transition = document.startViewTransition(() => applyTheme(next, true));
      await transition.ready;
      await root.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] }, {
        duration: 650, easing: 'ease-in-out', pseudoElement: '::view-transition-new(root)'
      }).finished;
      await transition.finished;
    } catch {
      transition?.skipTransition();
      if (transition) await transition.finished.catch(() => {});
      await fadeTheme(next);
    } finally {
      busy = false;
      buttons.forEach(item => item.removeAttribute('aria-disabled'));
    }
  }
  document.addEventListener('DOMContentLoaded', () => {
    applyTheme(root.dataset.theme);
    document.querySelectorAll('[data-theme-toggle]').forEach(button => {
      button.addEventListener('click', () => toggleTheme(button));
    });
  });
  systemTheme.addEventListener('change', () => { if (!savedTheme()) applyTheme(systemTheme.matches ? 'dark' : 'light'); });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) applyTheme(savedTheme() || (systemTheme.matches ? 'dark' : 'light'));
  });
})();
