import { withWorkspaceLock } from './dropbox-plan.js';
import { assertNoPendingRestore } from './workspace-restore-journal.js';
import { setupMaintenance, recordFullExport } from './maintenance.js';

export function setupBackup(prepare, status, pauseAutosave, readDropbox) {
  const dialog = document.getElementById('backup-dialog');
  const maintenance = setupMaintenance(dialog,readDropbox);
  const select = document.getElementById('backup-file');
  const preview = document.getElementById('backup-preview');
  const apply = document.getElementById('backup-restore');
  const download = document.getElementById('backup-export');
  const emergency = document.getElementById('backup-emergency');
  const emergencyStatus = document.getElementById('backup-emergency-status');
  let payload;
  let plan;
  let exactBaseline, dropboxData, dropboxPreview;
  let regularPreview;
  let regularDisabled;
  let restoring = false;
  // Keep the editor behind the modal inaccessible until the write finishes.
  for (const event of ['cancel', 'submit']) dialog.addEventListener(event, e => {
    if (restoring) e.preventDefault();
  });
  const exact = document.getElementById('backup-exact');
  const exactLabel = document.getElementById('backup-exact-label');
  const history = document.getElementById('backup-history');
  const historyList = document.getElementById('backup-history-list');

  function summary(message) {
    preview.textContent = message;
  }

  const kind = document.getElementById('backup-kind');
  const scope = document.getElementById('backup-scope');
  const scopeLabel = document.getElementById('backup-scope-label');
  const exportItems = document.getElementById('backup-export-items');
  const exportSummary = document.getElementById('backup-export-summary');
  const importItems = document.getElementById('backup-import-items');
  let partial, partialPlan, partialOptions, bankSelection, exportState, revision = 0, importRevision = 0;
  const bankScope = () => document.querySelector('#panel-cuaderno iframe')?.contentWindow.atlBankExportScope?.();
  const labels = { bank: 'Incorporar textos al banco', notebooks: 'Incorporar o actualizar cuadernos',
    templates: 'Importar plantillas', 'tag-exchange': 'Actualizar etiquetas de textos existentes' };

  function element(tag, value) {
    const node = document.createElement(tag);
    node.textContent = value ?? '';
    return node;
  }
  function checkbox(title, value, checked = true) {
    const label = element('label');
    const input = element('input');
    input.type = 'checkbox';
    input.value = value;
    input.checked = checked;
    label.append(input, ' ' + title);
    return { label, input };
  }
  function updateScopes(selected = 'all') {
    const list = ['bank', 'tag-exchange'].includes(kind.value) ?
      [['all', 'Todos los textos'], ['filtered', 'Resultados de los filtros activos'], ['selected', 'Textos seleccionados']] :
      [['all', 'Todos'], ['selected', 'Elegir elementos']];
    scope.replaceChildren(...list.map(([id, label]) => new Option(label, id)));
    scope.value = selected;
    scope.hidden = scopeLabel.hidden = kind.value === 'full';
  }
  async function describeExport(renderItems = false) {
    if (restoring) return;
    const ticket = ++revision;
    download.disabled = true;
    exportState = null;
    exportSummary.textContent = 'Comprobando el contenido…';
    const type = kind.value;
    const selection = scope.value;
    try {
      const { describeBackup } = await import('./backup-store.js');
      const description = await describeBackup();
      if (ticket !== revision || restoring) return;
      const selector = selection === 'selected' && ['notebooks', 'templates'].includes(type);
      exportItems.hidden = !selector;
      if (renderItems) {
        exportItems.replaceChildren(element('legend', 'Elementos de la copia'));
        if (selector) {
          const rows = type === 'notebooks' ? description.editions : description.templates;
          for (const [id, title] of rows) {
            const { label, input } = checkbox(title, id, false);
            input.addEventListener('change', () => describeExport());
            exportItems.append(label);
          }
        }
      }
      let ids = null;
      let count;
      let message;
      if (type === 'full') {
        count = 1;
        message = description.texts + ' textos, ' + description.editions.length + ' cuadernos, ' +
          description.templates.length + ' plantillas, ' + description.exams + ' exámenes archivados y ' +
          description.preferences + ' configuraciones o decisiones de revisión' +
          (description.recoveryOriginals ? ', ' + description.recoveryOriginals + ' originales de recuperación' : '') +
          ', además de los otros datos locales incluidos.';
      } else if (type === 'bank' || type === 'tag-exchange') {
        if (selection !== 'all') {
          ids = (selection === 'selected' ? bankSelection ?? bankScope()?.selected : bankScope()?.filtered) ?? [];
          if (!bankSelection && !bankScope()) throw Error('Abre el Banco de textos para consultar los filtros y la selección.');
        }
        count = ids?.length ?? description.texts;
        message = count + ' textos con procedencia, metadatos y etiquetas.' +
          (type === 'tag-exchange' ? ' Edita solo la lista «proposals» para devolver las etiquetas revisadas.' : '');
      } else {
        const rows = type === 'notebooks' ? description.editions : description.templates;
        if (selector) ids = [...exportItems.querySelectorAll('input:checked')].map(input => input.value);
        count = ids?.length ?? rows.length;
        message = count + (type === 'notebooks' ? ' cuadernos con su historial y dependencias.' : ' plantillas de programación.');
      }
      exportSummary.textContent = message;
      exportState = { type, selection, ids };
      download.textContent = type === 'full' ? 'Descargar copia integral' : 'Descargar JSON';
      download.disabled = !count;
    } catch (error) {
      if (ticket === revision) exportSummary.textContent = error.message + ' Puedes descargar los datos legibles en Recuperación de emergencia.';
    }
  }

  emergency.addEventListener('click', async () => {
    if (restoring || emergency.disabled) return;
    emergency.disabled = true;
    emergencyStatus.textContent = 'Leyendo los datos locales sin modificarlos…';
    try {
      const { captureEmergencyBackup } = await import('./backup-store.js');
      // Deliberately skip prepare(): saving a broken draft or validating a
      // damaged teacher row can be precisely what blocks normal exports.
      const copy = await withWorkspaceLock(() => captureEmergencyBackup());
      const blob = new Blob([JSON.stringify(copy)], {type:'application/json;charset=utf-8'});
      const url = URL.createObjectURL(blob);
      const link = element('a');
      link.href = url;
      link.download = 'Scrinium-emergencia-' + copy.exportedAt.slice(0,10) + '.json';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      emergencyStatus.textContent = 'Descarga de emergencia preparada. No es una copia restaurable.' +
        (copy.issues.length ? ' Incidencias de lectura: ' + copy.issues.length + '. Consulta el archivo.' : '');
    } catch (error) {
      emergencyStatus.textContent = 'No se pudo preparar la descarga: ' + error.message;
    } finally { if (!restoring) emergency.disabled = false; }
  });

  function openExport(ids = null) {
    if (restoring) return;
    bankSelection = ids;
    kind.value = ids ? 'bank' : 'full';
    updateScopes(ids ? 'selected' : 'all');
    if (!dialog.open) dialog.showModal();
    void describeExport(true);
  }
  window.atlExportSelectedTexts = ids => openExport([...ids]);
  document.getElementById('app-backup').addEventListener('click', () => openExport());
  kind.addEventListener('change', () => { updateScopes(); void describeExport(true); });
  scope.addEventListener('change', () => { bankSelection = null; void describeExport(true); });
  download.addEventListener('click', async () => {
    if (restoring || !exportState) return;
    const { type, selection, ids } = exportState;
    const ticket = revision;
    download.disabled = true;
    try {
      const { captureBackup, capturePartial, maxBackupSize } = await import('./backup-store.js');
      let trackingFailed = false;
      const data = await withWorkspaceLock(async () => {
        await prepare();
        return type === 'full' ? captureBackup({onTrackingFailure: () => { trackingFailed = true; }}) : capturePartial(type, selection, ids);
      });
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
      if (blob.size > maxBackupSize) throw new Error('La copia supera el tamaño máximo de 128 MiB.');
      const url = URL.createObjectURL(blob);
      const link = element('a');
      link.href = url;
      link.download = 'Scrinium-' + type + '-' + data.exportedAt.slice(0, 10) + '.json';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      if (type === 'full') { recordFullExport(data.exportedAt); maintenance.refresh(); }
      summary(trackingFailed ? 'Copia integral preparada. No se pudo guardar el historial auxiliar; las próximas comparaciones pueden requerir confirmación manual.'
        : type === 'full' ? 'Copia integral preparada.' : 'Archivo preparado.');
    } catch (error) {
      summary(error.message);
    } finally {
      if (ticket === revision && !restoring) download.disabled = false;
    }
  });

  async function comparePartial({ selected, removeCustom, allowPassageMatches } = {}, render = true) {
    if (restoring) return;
    apply.disabled = true;
    const ticket = ++importRevision;
    const { planPartial } = await import('./backup-store.js');
    const options = { selected: selected ?? null, removeCustom: Boolean(removeCustom),
      allowPassageMatches: Boolean(allowPassageMatches) };
    const result = await planPartial(partial, options);
    if (ticket !== importRevision || restoring) return;
    partialPlan = result;
    partialOptions = options;
    apply.textContent = labels[result.type];
    apply.disabled = !result.changes || Boolean(result.conflicts.length);
    if (result.type !== 'tag-exchange') {
      if (result.type === 'bank' && render) {
        importItems.replaceChildren();
        if (result.passageMatches.length) {
          const { label, input } = checkbox('Incorporar también los textos con pasajes coincidentes',
            'allow-passage-matches', options.allowPassageMatches);
          input.addEventListener('change', () => comparePartial({ allowPassageMatches: input.checked }, false)
            .catch(error => summary(error.message)));
          importItems.append(label);
        }
      }
      summary(result.conflicts.length ? labels[result.type] + ' · Conflictos que requieren revisión.\n' + result.conflicts.join('\n')
        : 'Vista previa · ' + result.changes + ' elementos por incorporar o actualizar.' +
          (options.allowPassageMatches && result.passageMatches.length
            ? ' Coincidencias por pasaje: ' + result.passageMatches.length + '. Se crearán fichas separadas.' : ''));
      return;
    }
    summary('Vista previa · ' + result.changes + ' fichas seleccionadas para actualizar. ' +
      result.items.filter(item => item.issue).length + ' con incidencias y ' +
      result.items.filter(item => !item.issue && !item.added.length && !item.removed.length).length + ' sin cambios.');
    if (!render) return;
    importItems.replaceChildren();
    const { label, input } = checkbox('Permitir quitar etiquetas propias', 'remove-custom', options.removeCustom);
    input.addEventListener('change', () => comparePartial({ removeCustom: input.checked, selected: null }).catch(error => summary(error.message)));
    importItems.append(label);
    const rows = element('fieldset');
    rows.append(element('legend', 'Diferencias de etiquetas'));
    const choices = [];
    for (const item of result.items) {
      const canApply = !item.issue && Boolean(item.added.length || item.removed.length);
      const { label: choice, input: check } = checkbox(item.title, item.id, canApply && (!options.selected || options.selected.includes(item.id)));
      check.disabled = !canApply;
      const detail = [item.issue || (!canApply ? 'Sin cambios' : ''), item.added.length ? 'Nuevas: ' + item.added.join(', ') : '',
        item.removed.length ? 'Eliminadas: ' + item.removed.join(', ') : '',
        item.kept.length ? 'Conservadas: ' + item.kept.join(', ') : ''].filter(Boolean).join(' · ');
      const row = element('div');
      row.append(choice, element('small', detail));
      rows.append(row);
      if (canApply) {
        choices.push(check);
        check.addEventListener('change', () => comparePartial({ removeCustom: input.checked,
          selected: choices.filter(choice => choice.checked).map(choice => choice.value) }, false).catch(error => summary(error.message)));
      }
    }
    importItems.append(rows);
  }

  function downloadHistory(copy) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(copy)], { type: 'application/json' }));
    const link = element('a');
    link.download = 'Scrinium-recuperacion-' + copy.exportedAt.slice(0, 10) + '.json';
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  let recoveryRevision = 0;
  async function renderRecoveryHistory() {
    const ticket = ++recoveryRevision;
    if (!history.open) return;
    try {
      const { listRecoveryCopies, readRecoveryCopy, removeRecoveryCopy } = await import('./recovery-history.js');
      const entries = await listRecoveryCopies();
      if (ticket !== recoveryRevision || !history.open) return;
      historyList.replaceChildren(...entries.map((entry,index) => {
        const {id,date,reason,bytes,retention} = entry;
        const size = Number.isSafeInteger(bytes) ? ' · ' + (bytes/1048576).toFixed(1) + ' MiB' : '';
        const row = element('li', new Date(date).toLocaleString() + ' · ' + reason + size +
          (retention === 'routine' ? ' · Automática ' : ' · Conservada '));
        const actions = element('div');
        actions.className = 'backup-history-actions';
        for (const label of ['Revisar copia', 'Descargar JSON', ...(index ? ['Eliminar copia'] : [])]) {
          const button = element('button', label);
          button.className = 'backup-secondary';
          button.type = 'button';
          button.addEventListener('click', async () => {
            if (restoring || select.disabled || button.disabled) return;
            button.disabled = true;
            try {
              if (label === 'Eliminar copia') {
                if (!window.confirm('¿Eliminar esta copia local de recuperación? Descárgala antes si quieres conservarla. No se modificarán tus documentos actuales ni Dropbox.')) return;
                await withWorkspaceLock(async () => {
                  await assertNoPendingRestore();
                  await removeRecoveryCopy(entry);
                });
                await renderRecoveryHistory();
                summary('Copia de recuperación eliminada.');
                return;
              }
              const record = await readRecoveryCopy(id);
              if (!record) throw Error('La copia ya no está disponible. Vuelve a abrir el historial.');
              if (restoring || select.disabled) return;
              if (label === 'Revisar copia') await inspectFile(new Blob([JSON.stringify(record.copy)]));
              else downloadHistory(record.copy);
            } catch (error) { summary(error.message); }
            finally { button.disabled = false; }
          });
          actions.append(button);
        }
        row.append(actions);
        return row;
      }));
      if (!entries.length) historyList.append(element('li', 'Todavía no hay copias de recuperación.'));
    } catch (error) {
      if (ticket === recoveryRevision && history.open) historyList.replaceChildren(element('li', error.message));
    }
  }
  history.addEventListener('toggle', renderRecoveryHistory);

  function showExactChoice() {
    if (restoring || !exactBaseline || select.disabled || exact.disabled) return;
    const text = exact.checked ? 'Sustituir espacio local' : 'Recuperar copia';
    apply.disabled = exact.checked ? false : regularDisabled;
    if (apply.textContent === text) return;
    apply.textContent = text;
    summary(exact.checked
      ? 'Se guardará una copia de recuperación y después se sustituirán el banco, los cuadernos, los exámenes y las preferencias incluidos en la copia integral.'
      : regularPreview);
  }
  for (const event of ['click', 'input', 'change']) exact.addEventListener(event, showExactChoice);

  select.addEventListener('change', () => {
    const file = select.files[0];
    select.value = '';
    void inspectFile(file);
  });

  async function inspectFile(file) {
    if (restoring || select.disabled) return;
    exact.checked = false;
    exact.disabled = true;
    exactLabel.hidden = true;
    exactBaseline = dropboxData = dropboxPreview = undefined;
    apply.disabled = true;
    payload = plan = partial = partialPlan = null;
    importRevision++;
    importItems.replaceChildren();
    apply.textContent = 'Recuperar copia';
    if (!file) return;
    select.disabled = true;
    summary('Verificando la copia…');
    try {
      const { readBackupFile, readPartial, planRestore, previewExactRestore, readDropboxBackup, previewDropboxRestore, maxBackupSize } = await import('./backup-store.js');
      if (file.size > maxBackupSize) throw new Error('La copia supera el tamaño máximo de 128 MiB.');
      const content = await file.text();
      partial = await readPartial(content);
      if (partial) {
        await prepare();
        await comparePartial();
        return;
      }
      dropboxData = await readDropboxBackup(content);
      if (dropboxData) {
        await prepare();
        dropboxPreview = await previewDropboxRestore(dropboxData);
        summary(dropboxPreview.same ? 'La copia de Dropbox coincide con los datos locales.'
          : dropboxPreview.migration
            ? 'Copia de Dropbox verificada. Actualiza primero el banco docente de este dispositivo. Después podrás volver a abrir este archivo para recuperar sus datos.'
            : 'Copia de Dropbox verificada. Se sustituirán los datos sincronizados de este dispositivo y se guardará una copia de recuperación.');
        apply.textContent = dropboxPreview.migration ? 'Actualizar banco docente' : 'Recuperar copia de Dropbox';
        apply.disabled = dropboxPreview.same;
        return;
      }
      payload = await readBackupFile(content);
      await prepare();
      plan = await planRestore(payload);
      if (plan.comparison === 'migration') {
        summary('Copia integral verificada. Actualiza primero el banco docente de este dispositivo. Después podrás volver a abrir este archivo para recuperar sus datos.');
        apply.textContent = 'Actualizar banco docente';
        apply.disabled = false;
        return;
      }
      if (!['same', 'legacy'].includes(plan.comparison))
        exactBaseline = await previewExactRestore(payload).catch(() => undefined);
      if (plan.comparison === 'same') {
        summary('Versión idéntica a la de este dispositivo. Ya está sincronizado.');
        return;
      }
      if (plan.comparison === 'older') {
        summary('La copia es más antigua que la versión de este dispositivo. Se conservarán los datos locales.');
        return;
      }
      if (plan.comparison === 'newer') {
        summary('La copia es más nueva que la versión de este dispositivo. Puedes aplicar todos sus cambios, incluidas las eliminaciones.');
        apply.disabled = false;
        return;
      }
      const rows = Object.values(plan.databases).flatMap(stores => Object.values(stores)).reduce((total, values) => total + values.length, 0);
      const preferences = Object.keys(plan.preferences).length;
      if (plan.conflicts.length) {
        summary('No se ha podido establecer cuál es más reciente. Hay ' + plan.conflicts.length + ' conflictos con datos locales. ' +
          'Puede haber cambios independientes en los dos dispositivos.\n' + plan.conflicts.slice(0, 8).join('\n'));
        return;
      }
      const order = plan.comparison === 'unknown' ? ' La relación con la versión local no se ha podido verificar.' : '';
      const replacement = plan.pristineReplacement ? ' Se sustituirá únicamente el banco PAU de fábrica, que no tiene cambios docentes.' : '';
      summary(rows || preferences || replacement ? 'Vista previa · ' + rows + ' registros y ' + preferences + ' preferencias por recuperar.' + replacement + order
        : 'Los datos de esta copia ya están presentes.' + order);
      apply.disabled = !rows && !preferences && !replacement;
    } catch (error) {
      summary(error instanceof SyntaxError ? 'El archivo contiene JSON inválido o incompleto.' : error.message);
    } finally {
      regularPreview = preview.textContent;
      regularDisabled = apply.disabled;
      // Do not carry a replacement choice into a newly verified file.
      exact.checked = false;
      exact.disabled = !exactBaseline;
      exactLabel.hidden = !exactBaseline;
      select.disabled = false;
    }
  }

  apply.addEventListener('click', async () => {
    if (restoring || apply.disabled || emergency.disabled) return;
    // Freeze the exact operation and payload confirmed by the teacher before
    // awaiting the workspace lock, autosave or any other asynchronous work.
    let confirmation, restore, success, migrationSuccess;
    const confirmMigration = '¿Actualizar el banco docente de este dispositivo? Se guardará una copia de recuperación.';
    if (dropboxData && dropboxPreview) {
      const data = dropboxData, { baseline } = dropboxPreview;
      confirmation = dropboxPreview.migration
        ? confirmMigration
        : '¿Recuperar en este dispositivo los datos de la copia de Dropbox?';
      restore = api => api.restoreDropboxBackup(data, baseline);
      success = 'Copia de Dropbox recuperada en este dispositivo.';
      migrationSuccess = 'Banco docente actualizado. Vuelve a abrir la copia de Dropbox para recuperar sus datos.';
    } else if (partial && partialPlan) {
      const envelope = partial, expected = partialPlan, options = partialOptions;
      confirmation = '¿' + labels[envelope.type] + '?';
      restore = api => api.restorePartial(envelope, expected, options);
      success = 'Importación parcial aplicada y verificada.';
    } else if (plan && payload) {
      const target = payload, expected = plan, baseline = exactBaseline;
      const replace = exact.checked && Boolean(baseline);
      confirmation = expected.comparison === 'migration' ? confirmMigration : replace
        ? '¿Sustituir el espacio local por esta copia integral? Se guardará primero una copia de recuperación.'
        : expected.comparison === 'newer'
          ? '¿Actualizar este dispositivo con la copia más nueva? También se aplicarán las eliminaciones.'
          : '¿Recuperar los datos de la copia? La aplicación se recargará después de verificarlos.';
      restore = api => replace ? api.restoreExact(target, baseline) : api.restoreBackup(target, expected);
      success = 'Copia recuperada y verificada.';
      migrationSuccess = 'Banco docente actualizado. Vuelve a abrir la copia integral para recuperar sus datos.';
    } else return;
    if (!window.confirm(confirmation)) return;
    restoring = true;
    ++revision;
    ++importRevision;
    apply.disabled = select.disabled = download.disabled = exact.disabled = true;
    const controls = [...new Set([...importItems.querySelectorAll('input'), kind, scope, emergency,
      ...dialog.querySelectorAll('.backup-footer button, #app-dropbox')])].map(control => [control, control.disabled]);
    for (const [control] of controls) control.disabled = true;
    try {
      await withWorkspaceLock(async () => {
        await prepare();
        pauseAutosave(true);
        const result = await restore(await import('./backup-store.js'));
        // The write is already committed. A sessionStorage failure must not
        // misreport a successful restore or leave editors with stale data.
        try {
          sessionStorage.setItem('atl-v1:restore-result', result?.migrated ? migrationSuccess : success);
        } catch { /* optional notification */ }
        location.reload();
      });
    } catch (error) {
      pauseAutosave(false);
      restoring = false;
      summary(error.message);
      select.disabled = false;
      exact.disabled = true;
      for (const [control, disabled] of controls) control.disabled = disabled;
      // Require a fresh preview before repeating a failed operation.
      exact.checked = false;
      exactBaseline = undefined;
      exactLabel.hidden = true;
      payload = plan = partial = partialPlan = dropboxData = dropboxPreview = null;
      apply.disabled = true;
      regularDisabled = true;
      void describeExport(true);
    }
  });

  try {
    const result = sessionStorage.getItem('atl-v1:restore-result');
    if (result) {
      sessionStorage.removeItem('atl-v1:restore-result');
      status(result);
    }
  } catch { /* Optional notification, not required for backup access. */ }
}
