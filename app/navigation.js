import { latinPreview } from './latin-preview.js';
import { setupDropbox, describeDropboxDevice } from './dropbox-sync.js';
import { createTransientStatus, bindShellSettings, findBlockingEditorDialog } from './shell-ui.js';
import { withWorkspaceLock } from './dropbox-plan.js';
// Use the shell's queue as well as Web Locks when an embedded module needs
// to coordinate a destructive write with backups and synchronisation.
window.atlWithWorkspaceLock = work => withWorkspaceLock(work);
import { setupBackup } from './backup-ui.js';
import { recoverPendingWorkspaceRestore } from './backup-store.js';
import { releaseVersion, updatedMessage, installApplication, prepareOffline, runningRevision, startApplicationWorker, updateApplication } from './pwa.js';

// A slow module graph can finish after the independent recovery action began.
// Do not create an editing runtime in that case.
function assertStartupActive() {
  if (document.documentElement.dataset.scriniumStartup === 'recovering')
    throw new Error('Arranque aplazado durante la recuperación.');
}
assertStartupActive();
await recoverPendingWorkspaceRestore();
assertStartupActive();

const tabs = [...document.querySelectorAll('[role="tab"]')];
const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')));
const update = document.getElementById('app-update');
const status = document.getElementById('app-status');
const bankStatus = document.getElementById('app-bank-status');
const themeControl = document.getElementById('app-theme');
const themeKey = 'atl-v1:examinator.theme';
const themes = new Set(['light', 'dark', 'oled']);
const editorFrames = () => document.querySelectorAll('#panel-examinator > iframe, #panel-cuaderno > iframe');

// The outer viewport owns keyboard geometry. Embedded editors must not
// reserve a second band for browser chrome or navigation while typing.
const viewport = window.visualViewport;
const touchPointer = matchMedia('(any-pointer: coarse)');
let normalHeight = 0, normalWidth = 0, keyboardFrame = 0;
function focusedEditor() {
  let active = document.activeElement;
  while (active?.tagName === 'IFRAME') {
    try { active = active.contentDocument?.activeElement; } catch { return null; }
  }
  return active?.matches('textarea:not([readonly]), input:not([readonly]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=file]):not([type=range]):not([type=color]), [contenteditable=true]') ? active : null;
}
function sizeForKeyboard() {
  keyboardFrame = 0;
  const root = document.documentElement;
  const height = viewport?.height ?? window.innerHeight;
  const width = root.clientWidth;
  const focused = focusedEditor();
  const wasOpen = root.hasAttribute('data-app-keyboard');
  const rotated = Math.abs(width - normalWidth) > 40;
  if (rotated) { normalWidth = width; normalHeight = Math.max(height, root.clientHeight); }
  if (!wasOpen && !focused) normalHeight = Math.max(height, root.clientHeight);
  else normalHeight = Math.max(normalHeight, height, root.clientHeight);
  // Keep the compact layout during blur/click until the actual keyboard closes.
  const keyboard = touchPointer.matches && Math.abs((viewport?.scale ?? 1) - 1) < .02 &&
    (!!focused || (wasOpen && !rotated)) && normalHeight - height > 100;
  root.toggleAttribute('data-app-keyboard', keyboard);
  if (keyboard) root.style.setProperty('--app-viewport-height', Math.floor(height) + 'px');
  else root.style.removeProperty('--app-viewport-height');
  for (const frame of editorFrames()) {
    const childRoot = frame.contentDocument?.documentElement;
    childRoot?.toggleAttribute('data-app-keyboard', keyboard && (focused?.ownerDocument === frame.contentDocument ||
      (!focused && childRoot.hasAttribute('data-app-keyboard'))));
  }
  if (keyboard && !wasOpen && focused) requestAnimationFrame(() => {
    if (focusedEditor() === focused) focused.scrollIntoView({block:'nearest',inline:'nearest'});
  });
}
function scheduleKeyboardSize() {
  if (!keyboardFrame) keyboardFrame = requestAnimationFrame(sizeForKeyboard);
}
viewport?.addEventListener('resize', scheduleKeyboardSize);
window.addEventListener('resize', scheduleKeyboardSize);
document.addEventListener('focusin', scheduleKeyboardSize);
document.addEventListener('focusout', scheduleKeyboardSize);
scheduleKeyboardSize();

function initialTheme() {
  try {
    const examTheme = JSON.parse(localStorage.getItem(themeKey));
    if (themes.has(examTheme)) return examTheme;
    const notebookTheme = localStorage.getItem('atl-v1:cuaderno-ui-theme-v1');
    if (themes.has(notebookTheme)) return notebookTheme;
  } catch { /* El tema del sistema sigue disponible. */ }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function syncTheme(frame) {
  const child = frame.contentDocument?.defaultView;
  const theme = themeControl.value;
  child?.atlSetTheme?.(theme);
  if (child?.EXTheme && child.EXTheme.current() !== theme) child.EXTheme.set(theme);
}

function applyTheme(theme) {
  themeControl.value = theme;
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content =
    theme === 'oled' ? '#000000' : theme === 'dark' ? '#121619' : '#1d5466';
  for (const frame of editorFrames()) syncTheme(frame);
}

applyTheme(initialTheme());
themeControl.addEventListener('change', () => {
  const theme = themeControl.value;
  try { localStorage.setItem(themeKey, JSON.stringify(theme)); }
  catch { /* Conserva la elección durante la sesión. */ }
  applyTheme(theme);
});
addEventListener('storage', event => {
  if (event.key === themeKey) applyTheme(initialTheme());
});

function activePanel() {
  return panels[tabs.findIndex(tab => tab.getAttribute('aria-selected') === 'true')];
}

const showStatus = createTransientStatus(status);
function setStatus(message, options = {}) {
  const duration = options.duration ?? (options.pending ? 180000
    : message === 'La aplicación está actualizada.' || message === 'Sincronización con Dropbox completada.' ? 5000 : 12000);
  showStatus(message, { ...options, duration });
}
const closeSettings = bindShellSettings();
let historyModule;
async function openUsageHistory(panel) {
  historyModule ??= import('./usage-history.js')
    .then(({ setupUsageHistory }) => setupUsageHistory(panel, { setStatus, withWorkspaceLock }))
    .catch(issue => { historyModule = undefined; throw issue; });
  try { await (await historyModule)(); }
  catch (issue) { setStatus('No se pudo abrir el historial. ' + issue.message); }
}
const showBankStatus = createTransientStatus(bankStatus);
let lastBankState;
function refreshBankStatus() {
  const panel = bankStatus.parentElement;
  const state = panel.hidden || panel.dataset.view !== 'banco' ? '' :
    panel.querySelector('iframe')?.contentDocument?.body?.dataset.scriniumBank;
  if (lastBankState === state) return;
  lastBankState = state;
  if (state === 'loading') showBankStatus('Preparando el banco docente…', { pending: true });
  else if (state === 'failed') showBankStatus('No se pudo preparar el banco docente. Puedes usar tus datos locales y volver a intentarlo con Actualizar.', { duration: 12000 });
  else showBankStatus('');
}

function openSection(section) {
  const match = tabs.findIndex(tab => tab.dataset.section === section);
  const active = match === -1 ? 0 : match;
  const tab = tabs[active];
  const panel = panels[active];
  // Capture viewport state while the old panel still has its real geometry.
  const previous = tabs.find(item => item.getAttribute('aria-selected') === 'true');
  if (previous?.dataset.section !== tab.dataset.section) {
    if (previous?.dataset.section === 'historial')
      document.getElementById('panel-historial').dispatchEvent(new Event('atl-history-leave'));
    if (previous?.dataset.section === 'banco')
      document.querySelector('#panel-cuaderno iframe')?.contentDocument?.defaultView?.dispatchEvent(new Event('atl-bank-suspend'));
  }
  for (const candidate of new Set(panels)) candidate.hidden = candidate !== panel;
  tabs.forEach((tab, index) => {
    const selected = index === active;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
  });
  panel.setAttribute('aria-labelledby', tab.id);
  panel.dataset.view = tab.dataset.section;
  if (panel.id === 'panel-historial') {
    void openUsageHistory(panel);
    refreshBankStatus();
    return;
  }
  const frame = ensureEditorFrame(panel, tab.textContent);
  syncView(panel, frame);
  refreshBankStatus();
}

function ensureEditorFrame(panel, title) {
  let frame = panel.querySelector('iframe');
  if (!frame) {
    frame = document.createElement('iframe');
    const checkEditor = watchEditorStartup(panel, frame);
    frame.addEventListener('load', () => {
      if (!checkEditor()) return;
      syncTheme(frame);
      syncView(panel, frame);
      frame.contentDocument?.addEventListener('focusin', scheduleKeyboardSize);
      frame.contentDocument?.addEventListener('focusout', scheduleKeyboardSize);
      scheduleKeyboardSize();
      // Clicks in a same-origin frame do not bubble into the shell. Close
      // Settings after dispatch so moving the frame cannot retarget the click.
      frame.contentDocument?.addEventListener('click', () => setTimeout(closeSettings, 0), true);
      const body = frame.contentDocument?.body;
      if (panel.id === 'panel-cuaderno' && body) {
        refreshBankStatus();
        new MutationObserver(refreshBankStatus).observe(body, { attributeFilter: ['data-scrinium-bank'] });
      }
    });
    frame.src = panel.id === 'panel-cuaderno'
      ? panel.dataset.src + '#' + panel.dataset.view
      : panel.dataset.src;
    panel.append(frame);
  }
  frame.title = title;
  return frame;
}

// A frame fires load even for an error document or a failed module graph.
// Only retry an unopened editor. Never reload another tab or an active draft.
function watchEditorStartup(panel, frame) {
  const exam = panel.id === 'panel-examinator';
  const notice = document.createElement('div');
  notice.className = 'editor-start';
  notice.setAttribute('role', 'status');
  panel.append(notice);
  let attempts = 0, timer, observer;
  const started = () => exam ? frame.contentDocument?.documentElement.dataset.atlExamReady === 'true' :
    frame.contentDocument?.getElementById('editor')?.dataset.atlReady === 'true';
  function loading() {
    notice.textContent = 'Abriendo ' + (exam ? 'Examinator' : 'el banco y los cuadernos') + '…';
    timer = setTimeout(() => failed(false), 15000);
  }
  function retry() {
    if (started()) return;
    observer?.disconnect();
    clearTimeout(timer);
    loading();
    // Changing only the fragment can leave the failed document in place.
    const url = new URL(panel.dataset.src, location.href);
    url.searchParams.set('retry', ++attempts);
    if (!exam) url.hash = panel.dataset.view;
    frame.contentWindow.location.replace(url.href);
  }
  function failed(automatic) {
    clearTimeout(timer);
    if (started()) { notice.remove(); return; }
    if (automatic && !attempts && navigator.onLine !== false) { retry(); return; }
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Reintentar';
    button.onclick = retry;
    notice.replaceChildren('No se ha podido abrir esta sección. ', button);
  }
  loading();
  return () => {
    const doc = frame.contentDocument;
    const child = frame.contentWindow;
    if (!doc?.getElementById('editor') || !(exam ? doc.documentElement.dataset.atlExamReady : child.atlNotebookFlush)) {
      failed(true);
      return false;
    }
    const target = exam ? doc.documentElement : doc.getElementById('editor');
    function check() {
      const state = exam ? target.dataset.atlExamReady :
        target.dataset.atlStartFailed ? 'failed' : target.dataset.atlReady;
      if (!state || state === 'loading') return;
      observer.disconnect();
      clearTimeout(timer);
      if (state === 'true') notice.remove();
      else failed(true);
    }
    observer = new MutationObserver(check);
    observer.observe(target, { attributeFilter: exam ? ['data-atl-exam-ready'] : ['data-atl-ready', 'data-atl-start-failed'] });
    check();
    return true;
  };
}

async function flushEditor(runtime) {
  if (runtime?.atlNotebookFlush && !await runtime.atlNotebookFlush()) throw new Error('El cuaderno tiene cambios pendientes.');
  if (runtime?.M?.S && !await runtime.M.persistNow()) throw new Error('El examen tiene cambios pendientes.');
}

async function prepareReload() {
  if (document.querySelector('#history-edit[open], .history-delivery-dialog[open]')) throw Error('Cierra la ventana abierta en Historial antes de continuar.');
  for (const frame of editorFrames()) {
    if (!frame.contentDocument) continue;
    const runtime = frame.parentElement.id === 'panel-examinator'
      ? await waitForRuntime(frame, child => ['true', 'failed'].includes(child?.document.documentElement?.dataset.atlExamReady),
        'Examinator está terminando de abrirse. Vuelve a intentarlo.')
      : frame.contentWindow;
    const blocker = findBlockingEditorDialog(runtime.document);
    if (blocker) {
      const section = frame.parentElement.id === 'panel-examinator' ? 'examinator'
        : blocker.dataset.atlBankOverlay === 'true' || blocker.matches('.atl-filter-drawer') ? 'banco'
        : blocker.dataset.atlBankOverlay === 'false' ? 'cuadernos' : frame.parentElement.dataset.view;
      const tab = tabs.find(item => item.dataset.section === section);
      if (tab && tab.getAttribute('aria-selected') !== 'true') {
        ++navigationRequest;
        closeSettings();
        history.replaceState(null, '', '#' + section);
        openSection(section);
      }
      throw Error('Cierra el formulario abierto en ' + (tab?.textContent.trim() || 'el editor') + ' antes de continuar. Se conserva su contenido.');
    }
    await flushEditor(runtime);
  }
}

function headerAction(button, pending, run) {
  button.addEventListener('click', async () => {
    button.disabled = true;
    setStatus(pending, { pending: true });
    try { setStatus(await run()); }
    catch (error) { setStatus(error.message); }
    finally { button.disabled = false; }
  });
}

headerAction(update, 'Comprobando actualizaciones…', () => updateApplication(prepareReload, message => setStatus(message, { pending: true })));
headerAction(document.getElementById('app-install'), '', installApplication);
headerAction(document.getElementById('app-offline'), 'Descargando recursos de las cuatro pestañas…', async () => {
  const summary = await prepareOffline(({ downloaded, reused, total }) =>
    setStatus('Preparando el modo sin conexión · ' + (downloaded + reused) + ' de ' + total + ' recursos verificados…', { pending: true }));
  const detail = Number.isInteger(summary?.downloaded)
    ? ' (' + summary.downloaded + ' recursos descargados; ' + summary.reused + ' reutilizados).'
    : '.';
  return 'Las cuatro pestañas están preparadas para funcionar sin conexión' + detail;
});

function syncView(panel, frame) {
  if (panel.id !== 'panel-cuaderno') return;
  const root = frame.contentDocument?.documentElement;
  if (!root) return;
  root.dataset.atlView = panel.dataset.view;
  frame.contentWindow.dispatchEvent(new Event('atl-view'));
}

let navigationRequest = 0;
let navigationFailure;
const pendingSaves = new WeakMap();
async function navigate(tab, push = true) {
  const request = ++navigationRequest;
  const previous = tabs.find(item => item.getAttribute('aria-selected') === 'true');
  if (previous !== tab) {
    const runtime = activePanel().querySelector('iframe')?.contentDocument?.defaultView;
    try {
      if (activePanel().id === 'panel-historial' && document.querySelector('#history-edit[open], .history-delivery-dialog[open]'))
        throw Error('Cierra la ventana de Historial antes de cambiar de sección.');
      if (runtime) {
        if (findBlockingEditorDialog(runtime.document, { visibleOnly: true, navigating: true }))
          throw Error('Espera a que termine el guardado antes de cambiar de sección.');
        let saving = pendingSaves.get(runtime);
        if (!saving) {
          saving = flushEditor(runtime).finally(() => pendingSaves.delete(runtime));
          pendingSaves.set(runtime, saving);
        }
        await saving;
        if (findBlockingEditorDialog(runtime.document, { visibleOnly: true, navigating: true }))
          throw Error('Espera a que termine el guardado antes de cambiar de sección.');
      }
    } catch (error) {
      if (request === navigationRequest) {
        if (!push) history.replaceState(null, '', '#' + previous.dataset.section);
        previous.focus({ preventScroll: true });
        navigationFailure = error.message;
        setStatus(navigationFailure);
      }
      return false;
    }
  }
  if (request !== navigationRequest) return false;
  if (previous !== tab && navigationFailure) {
    if (status.textContent === navigationFailure) setStatus('');
    navigationFailure = undefined;
  }
  closeSettings();
  const hash = '#' + tab.dataset.section;
  if (push && location.hash !== hash) history.pushState(null, '', hash);
  openSection(tab.dataset.section);
  return true;
}

async function openRuntime(section, ready) {
  const tab = tabs.find(item => item.dataset.section === section);
  if (!await navigate(tab)) throw Error(status.textContent || 'La sección no está disponible todavía.');
  return waitForRuntime(activePanel().querySelector('iframe'), ready, 'El editor relacionado todavía se está cargando.');
}

async function waitForRuntime(frame, ready, message) {
  for (let attempt = 0; attempt < 120; attempt++) {
    const runtime = frame.contentDocument?.defaultView;
    if (runtime && ready(runtime)) return runtime;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error(message);
}

for (const tab of tabs) {
  tab.addEventListener('click', () => navigate(tab));
  tab.addEventListener('keydown', event => {
    const focused = tabs.indexOf(tab);
    const choices = {
      ArrowLeft: (focused + tabs.length - 1) % tabs.length,
      ArrowRight: (focused + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1
    };
    if (document.body.hasAttribute('data-sidebar')) {
      choices.ArrowUp = choices.ArrowLeft;
      choices.ArrowDown = choices.ArrowRight;
    }
    if (!Object.hasOwn(choices, event.key)) return;
    event.preventDefault();
    const next = tabs[choices[event.key]];
    next.focus();
    navigate(next);
  });
}

// Reuse the validated catalogue of the open bank. The editor still reads
// personal records afresh and keeps its own detached copy of the passage.
window.atlReadExamBank = () => {
  const child = document.querySelector('#panel-cuaderno iframe')?.contentDocument?.defaultView;
  if (child?.document.body?.dataset.scriniumBank === 'ready') return child.atlReadExamBank?.();
};

window.atlUseBankText = async (destination, text, options) => {
  if (!['examinator', 'cuadernos'].includes(destination) || !text?.id)
    throw Error('Destino o texto inválido.');
  const runtime = await openRuntime(destination, child => child.atlUseBankText &&
    (destination === 'examinator' ? child.document.documentElement.dataset.atlExamReady === 'true'
      : child.document.getElementById('editor')?.dataset.atlReady));
  try {
    return await runtime.atlUseBankText(structuredClone(text), options && structuredClone(options));
  } catch (error) {
    setStatus(error.message);
    throw error;
  }
};

// Reuse the native, read-only print renderer without changing tabs or
// loading the saved snapshot into the active editor.
window.atlRenderHistoricalExam = async snapshot => {
  const panel=document.getElementById('panel-examinator');
  const frame=ensureEditorFrame(panel,'Examinator');
  const runtime=await waitForRuntime(frame, child=>
    ['true','failed'].includes(child?.document.documentElement?.dataset.atlExamReady),
    'No se pudo preparar la vista de lectura del examen.');
  if(runtime.document.documentElement.dataset.atlExamReady!=='true'||!runtime.M?.Exam?.html)
    throw Error('El visor de documentos no está disponible.');
  const saved=structuredClone(snapshot);
  return {html:runtime.M.Exam.html(saved),css:runtime.M.Exam.pageCss(saved)};
};

window.atlOpenRelated = async (related, placementId, { duplicate = false } = {}) => {
  const isExam = related.type === 'examen' || related.editor === 'examinator';
  const runtime = await openRuntime(isExam ? 'examinator' : 'cuadernos', child => child.atlOpenRelated &&
    (isExam ? child.M?.S : child.document.getElementById('editor')?.dataset.atlReady));
  try {
    return await runtime.atlOpenRelated(related.id, placementId, related.type, related.archiveSignature, duplicate);
  } catch (error) {
    setStatus(error.message);
    throw error;
  }
};

let globalSearchModule;
document.getElementById('app-search').addEventListener('click', async () => {
  const control=document.getElementById('app-search');
  control.disabled=true;
  try {
    globalSearchModule??=import('./global-search.js').then(({setupGlobalSearch})=>setupGlobalSearch(
      document.getElementById('global-search-dialog'),{
        recentItems,
        forgetRecent:()=>localStorage.removeItem(recentKey),
        readBank:async()=>{
          const frame=document.querySelector('#panel-cuaderno iframe')?.contentWindow;
          const bankState=frame?.document.body?.dataset.scriniumBank;
          if(frame?.atlReadSearchBank && frame.document.getElementById('editor')?.dataset.atlReady && (!bankState || bankState==='ready'))
            return frame.atlReadSearchBank();
          return (await import('./modulos/cuaderno-integrado/ui/atl-global-search-bank.js')).loadBankSearchSnapshot();
        },
        openResult:async row=>{
          if(row.kind==='exam')return window.atlOpenRelated(row.reference);
          if(row.kind==='notebook')return window.atlOpenRelated(row.reference);
          if(row.kind==='bank'){
            const runtime=await openRuntime('banco',child=>child.atlOpenSearchBankText&&child.document.getElementById('editor')?.dataset.atlReady);
            return runtime.atlOpenSearchBankText(row.reference);
          }
          if(row.kind==='history'){
            const tab=tabs.find(item=>item.dataset.section==='historial');
            if(!await navigate(tab))throw Error(status.textContent||'Historial no disponible.');
            const refresh=await historyModule;
            return refresh.reveal(row.reference.identity);
          }
        },
        report:message=>setStatus(message)
      })).catch(error=>{globalSearchModule=undefined;throw error;});
    (await globalSearchModule)();
  } catch(error){setStatus(error.message);}
  finally{control.disabled=false;}
});

document.getElementById('app-academic').addEventListener('click', async () => {
  try {
    const runtime = await openRuntime('examinator', child => child.M?.S && child.M?.lists && child.M?.openLists);
    runtime.M.openLists();
  } catch (error) {
    setStatus(error.message);
  }
});

function navigateFromHistory() {
  const tab = tabs.find(item => item.dataset.section === location.hash.slice(1)) ?? tabs[0];
  void navigate(tab, false);
}
addEventListener('popstate', navigateFromHistory);
addEventListener('hashchange', navigateFromHistory);
// Inicia la navegación antes de esperar a registrar el Service Worker.
openSection(location.hash.slice(1));
// Service Worker registration may be slow or fail; backup and recovery must
// remain available independently of offline support.
if (location.hostname === '127.0.0.1' && location.pathname.startsWith('/ThesaurusLocal/')) {
  for (const id of ['app-update', 'app-install', 'app-offline']) document.getElementById(id).hidden = true;
} else {
  void startApplicationWorker().catch(error => setStatus('No se pudo preparar el modo sin conexión: ' + error.message));
  // Only the newly loaded document consumes the result. The old document can
  // still receive controllerchange just before its reload.
  let showUpdateResult = false;
  try {
    showUpdateResult = sessionStorage.getItem('atl-v1:app-updated') === '1';
    sessionStorage.removeItem('atl-v1:app-updated');
  }
  catch { /* Version information is independent of sessionStorage. */ }
  const version = document.getElementById('app-version');
  version.textContent = 'Versión ' + releaseVersion;
  version.hidden = false;
  async function showVersion() {
    const controller = navigator.serviceWorker?.controller;
    const revision = await runningRevision(controller);
    if (!revision || controller !== navigator.serviceWorker?.controller) return;
    update.title = 'Scrinium ' + releaseVersion + ' · Revisión técnica ' + revision;
    if (!showUpdateResult) return;
    showUpdateResult = false;
    setStatus(updatedMessage);
  }
  void showVersion();
  navigator.serviceWorker?.addEventListener('controllerchange', showVersion);
}
function pauseAutosave(paused) {
  const exam = document.querySelector('#panel-examinator iframe')?.contentDocument?.defaultView?.M;
  if (exam) exam.atlPauseAutosave = paused;
}

setupBackup(prepareReload, setStatus, pauseAutosave, describeDropboxDevice);
void setupDropbox(prepareReload, setStatus, pauseAutosave).catch(error => setStatus(error.message));

// Device-local shortcuts. Resolve current records on demand, never keep copies of passages.
const recentKey='scrinium.recent.v1';
function recentItems(){
  try{
    const rows=JSON.parse(localStorage.getItem(recentKey)||'[]');
    return rows.filter(r=>r && ['bank','notebook','exam'].includes(r.kind)&&typeof r.id==='string').slice(0,10);
  }catch{return [];}
}
window.scriniumRecent=(kind,id)=>{
  if(!id)return;
  try{
    const others=recentItems().filter(r=>r.kind!==kind||r.id!==id);
    localStorage.setItem(recentKey,JSON.stringify([{kind,id},...others].slice(0,10)));
  }catch{/* Optional navigation hints. */}
};
window.scriniumPassage=(latin,id)=>{
  if(!latin?.trim())return;
  const dialog=document.createElement('dialog');
  dialog.className='passage-tools';
  dialog.setAttribute('aria-label','Acciones del pasaje');
  const passage=document.createElement('p');
  passage.lang='la';passage.textContent=latinPreview(latin);
  dialog.append(passage);
  function add(label,callback){
    const button=document.createElement('button');
    button.type='button';button.textContent=label;
    button.onclick=async()=>{
      try{await callback();dialog.close();}
      catch(error){setStatus(error.message);dialog.close();}
    };
    dialog.append(button);
  }
  add('Copiar latín',async()=>{
    await navigator.clipboard.writeText(latin);
    setStatus('Latín copiado.');
  });
  add('Buscar en el historial',()=>{
    document.getElementById('global-query').value=latin.trim().slice(0,100);
    document.getElementById('global-scope').value='history';
    document.getElementById('app-search').click();
  });
  if(id)add('Abrir ficha del banco',async()=>{
    dialog.close();
    const runtime=await openRuntime('banco',child=>child.atlOpenSearchBankText&&child.document.getElementById('editor')?.dataset.atlReady);
    await runtime.atlOpenSearchBankText({id,latin});
  });
  add('Cerrar',()=>{});
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);dialog.showModal();
};
function searchShortcut(event){
  if(!(event.metaKey||event.ctrlKey)||event.key.toLowerCase()!=='k'||event.altKey||
    document.querySelector('dialog[open]')||event.target.ownerDocument?.querySelector('dialog[open],.modal-bg'))return;
  event.preventDefault();
  document.getElementById('app-search').click();
}
document.addEventListener('keydown',searchShortcut);
document.addEventListener('load',event=>{
  if(event.target.tagName==='IFRAME')event.target.contentDocument?.addEventListener('keydown',searchShortcut);
},true);
