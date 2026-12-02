'use strict';
const AppDialog = (() => {
  const dialog = document.getElementById('confirmModal');
  const title = document.getElementById('confirmTitle');
  const message = document.getElementById('confirmMessage');
  const cancel = document.getElementById('confirmCancelBtn');
  const ok = document.getElementById('confirmOkBtn');
  const icon = document.getElementById('dialogIcon');
  const queue = [];
  let current = null;
  const titles = { success: 'Success', error: 'Something went wrong', warning: 'Please check', info: 'Notice' };
  function showNext() {
    if (current || !queue.length) return;
    current = queue.shift();
    dialog.dataset.kind = current.kind;
    dialog.dataset.type = current.type;
    title.textContent = current.title;
    message.textContent = current.message;
    icon.textContent = current.type === 'success' ? '\u2713' : current.type === 'info' ? 'i' : '!';
    cancel.hidden = current.kind !== 'confirm';
    ok.textContent = current.label || 'OK';
    dialog.showModal();
    (current.kind === 'confirm' ? cancel : ok).focus();
  }
  function enqueue(options) {
    const duplicate = options.kind === 'notification' && [current, ...queue].find(item => item && item.kind === options.kind && item.title === options.title && item.message === options.message);
    if (duplicate) return duplicate.promise;
    const item = { ...options, returnFocus: dialog.contains(document.activeElement) ? current?.returnFocus : document.activeElement };
    item.promise = new Promise(resolve => { item.resolve = resolve; });
    queue.push(item); showNext();
    return item.promise;
  }
  function finish(confirmed) {
    if (!current) return;
    const done = current; current = null;
    dialog.close();
    if (done.returnFocus?.isConnected && !done.returnFocus.disabled && !done.returnFocus.closest('[inert], [hidden]')) done.returnFocus.focus({ preventScroll: true });
    done.resolve(confirmed);
    queueMicrotask(showNext);
  }
  ok.addEventListener('click', () => finish(true));
  cancel.addEventListener('click', () => finish(false));
  dialog.addEventListener('cancel', event => { event.preventDefault(); finish(false); });
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const first = cancel.hidden ? ok : cancel;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault(); ok.focus();
    } else if (!event.shiftKey && document.activeElement === ok) {
      event.preventDefault(); first.focus();
    }
  });

  // Replace browser validation bubbles with one accessible modal for the first field.
  let invalidField = null;
  document.addEventListener('invalid', event => {
    event.preventDefault();
    if (invalidField) return;
    const field = event.target; invalidField = field;
    const label = field.labels?.[0]?.textContent.trim() || 'This field';
    notify(`${label}: ${field.validationMessage}`, 'warning').then(() => {
      invalidField = null;
      if (field.isConnected && !field.disabled) field.focus();
    });
  }, true);
  function notify(text, type = 'info', heading) {
    return enqueue({ kind: 'notification', type, title: heading || titles[type] || titles.info, message: String(text), label: 'OK' });
  }
  function confirm(heading, text, label = 'Confirm') {
    return enqueue({ kind: 'confirm', type: 'warning', title: heading, message: text, label });
  }
  return { notify, confirm };
})();
