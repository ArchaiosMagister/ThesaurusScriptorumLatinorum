// Screen-only shell behaviour. No storage, network or editorial operations.
export function createTransientStatus(node, { schedule = setTimeout, cancel = clearTimeout } = {}) {
  let timer;
  let revision = 0;
  return function setStatus(message, { pending = false, duration = pending ? 180000 : 8000 } = {}) {
    const current = ++revision;
    if (timer !== undefined) cancel(timer);
    timer = undefined;
    node.textContent = message || '';
    node.hidden = !message;
    if (!message) return;
    timer = schedule(() => {
      if (current !== revision || node.textContent !== message) return;
      node.textContent = '';
      node.hidden = true;
      timer = undefined;
    }, duration);
  };
}

export function bindShellSettings() {
  const toggle = document.getElementById('app-settings-toggle');
  const actions = document.querySelector('.app-actions');
  const compact = matchMedia('(max-width: 759px)');
  const settings = () => [...actions.querySelectorAll('[data-shell-setting]')];
  let restoreDialogFocus = false;

  function setOpen(open, restore = false) {
    const expanded = Boolean(open && compact.matches);
    const previous = actions.hasAttribute('data-settings-open');
    actions.toggleAttribute('data-settings-open', expanded);
    toggle.setAttribute('aria-expanded', String(expanded));
    if (previous && !expanded && restore && !toggle.disabled && compact.matches)
      toggle.focus({ preventScroll: true });
  }
  toggle.addEventListener('click', () => setOpen(!actions.hasAttribute('data-settings-open')));
  actions.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button === toggle || !actions.hasAttribute('data-settings-open')) return;
    restoreDialogFocus = ['app-backup','app-search'].includes(button.id);
    setOpen(false, button.hasAttribute('data-shell-setting') && !document.querySelector('dialog[open]'));
  });
  document.addEventListener('click', event => {
    if (!actions.contains(event.target) && actions.hasAttribute('data-settings-open')) setOpen(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && actions.hasAttribute('data-settings-open') && !document.querySelector('dialog[open]')) {
      event.preventDefault();
      setOpen(false, true);
    }
  });
  document.addEventListener('close', event => {
    if (!restoreDialogFocus || !event.target.matches('#backup-dialog,#dropbox-dialog,#global-search-dialog')) return;
    // Backup and Dropbox can open one another. Restore focus only after
    // both dialogs have closed and only if the previous opener is hidden.
    queueMicrotask(() => {
      if (document.querySelector('dialog[open]')) return;
      restoreDialogFocus = false;
      if (compact.matches && !toggle.disabled && !actions.hasAttribute('data-settings-open'))
        toggle.focus({ preventScroll: true });
    });
  }, true);
  compact.addEventListener('change', () => {
    const focusedSetting = settings().some(control => control.contains(document.activeElement));
    setOpen(compact.matches && focusedSetting);
  });
  setOpen(false);
  return () => setOpen(false);
}


// Navigation preserves suspended drafts; only a write in progress must
// prevent changing the active editor. Reload/sync must also protect drafts.
// The bank reader displays stored content, not a pending editorial write.
export function findBlockingEditorDialog(doc, { visibleOnly = false, navigating = false } = {}) {
  if (!doc) return null;
  const dialogs = [...doc.querySelectorAll('.modal-bg, dialog[open]')].reverse();
  return dialogs.find(dialog => {
    if (visibleOnly && !dialog.getClientRects().length) return false;
    if (navigating) return dialog.matches('[aria-busy="true"]') || Boolean(dialog.querySelector('[aria-busy="true"]'));
    const reader = dialog.querySelector(':scope > .modal > .mb > .atl-bank-reader');
    const editable = 'input,select,textarea,[contenteditable]:not([contenteditable=false]),[aria-busy="true"]';
    return !(reader && !dialog.querySelector(editable));
  }) ?? null;
}
