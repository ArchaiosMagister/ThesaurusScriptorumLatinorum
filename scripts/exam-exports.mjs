import { requiredPatches } from './required-patch.mjs';

export function offerExamFile(defaultName, data, env = window) {
  const { document, navigator, URL, Blob, File, M } = env;
  const stem = String(defaultName).replace(/\.examen$/i, '') || 'Examen';
  const choices = [
    { name: stem + '.examen', type: 'application/octet-stream', extension: '.examen' },
    { name: stem + '.json', type: 'application/json', extension: '.json' }
  ];
  const body = document.createElement('div');
  const message = document.createElement('p');
  message.textContent = 'El archivo está preparado. Pulsa Compartir y elige «Guardar en Archivos», o descarga una de las dos copias. Si iPadOS no admite .examen, utiliza .json: contiene exactamente el mismo examen.';
  body.appendChild(message);
  const urls = [], actions = [];
  const release = () => urls.forEach(url => URL.revokeObjectURL(url));
  try {
    for (const choice of choices) {
      const blob = new Blob([data], { type: choice.type });
      const url = URL.createObjectURL(blob);
      urls.push(url);
      const paragraph = document.createElement('p');
      const link = document.createElement('a');
      link.className = 'hbtn exam-file-download-link';
      link.href = url;
      link.download = choice.name;
      link.textContent = 'Descargar ' + choice.extension;
      paragraph.appendChild(link);
      body.appendChild(paragraph);
      // A real user click invokes share synchronously. A rejected or unsupported
      // private file type must not prevent sharing the identical JSON payload.
      if (typeof File !== 'function' || typeof navigator.share !== 'function') continue;
      let file, supported = false;
      try {
        file = new File([blob], choice.name, { type: choice.type });
        supported = typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] });
      } catch (_) { /* Direct download remains available. */ }
      if (!supported) continue;
      actions.push({
        label: 'Compartir ' + choice.extension,
        primary: actions.length === 0,
        onclick: () => {
          const failed = error => {
            if (error?.name !== 'AbortError') M.toast('No se pudo compartir ' + choice.extension + '. Prueba otra opción de guardado.', 6500);
          };
          try { Promise.resolve(navigator.share({ files: [file], title: choice.name })).catch(failed); }
          catch (error) { failed(error); }
          return false;
        }
      });
    }
    actions.push({ label: 'Cerrar' });
    M.modal('Archivo de examen preparado', body, actions, {
      // Keep URLs alive while the dialog is open and while Files handles them.
      onClose: () => env.setTimeout(release, 15 * 60 * 1000)
    });
  } catch (error) {
    release();
    throw error;
  }
  return { prepared: true, filename: choices[0].name };
}

export function isAppleMobile(navigator) {
  return navigator.standalone === true || /iPad|iPhone|iPod/i.test(navigator.userAgent || '') ||
    (navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints) > 1);
}

export function integrateExamFileAndPdf(source) {
  const pdfCall = '        const blob = await window.EXPdf.generate(html);';
  // iPadOS cannot classify the private .examen extension in Files.
  // The importer validates the contents after choosing the file.
  return requiredPatches(source, [
    ['  // --- descargas ---', () => '  // --- descargas ---\n  const offerExamFile = ' + offerExamFile.toString() + ';\n  const isAppleMobile = ' + isAppleMobile.toString() + ';'],
    ["    saveFile: async ({ defaultName, data, encoding }) => {", () => "    saveFile: async ({ defaultName, data, encoding }) => {\n      if (/\\.examen$/i.test(defaultName)) {\n        if (isAppleMobile(navigator)) return offerExamFile(defaultName, data);\n        download(defaultName, data, encoding, 'application/octet-stream');\n        return { requested: true, filename: defaultName };\n      }"],
    ["const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.examen,.json';",
      "const inp = document.createElement('input'); inp.type = 'file'; inp.hidden = true; document.body.appendChild(inp);"],
    ["        finished = true;\n        if (error) reject(error); else resolve(result);",
      "        finished = true;\n        inp.remove();\n        if (error) reject(error); else resolve(result);"],
    ["      inp.click();", "      try { inp.click(); } catch (error) { finish(null, error); }"],
    ["        if (!f) return finish(null);", "        if (!f) return finish(null);\n        if (f.size > 16 * 1024 * 1024) return finish(null, new Error('El archivo de examen supera el límite de 16 MiB.'));"],
    [pdfCall, '        await window.atlLoadPdfExporter();\n' + pdfCall]
  ], 'Selector de archivos y exportador PDF de Examinator');
}

export function integrateExamWord(source) {
  const wordEntry = '  E.docx = async function (S) {';
  // Keep the entire underline across the whitespace inside a compound form.
  return requiredPatches(source, [
    [wordEntry, wordEntry + '\n    await window.atlLoadWordExporter();'],
    ['      if (t.s > pos) runs.push({ t: text.slice(pos, t.s) });', "      if (t.s > pos) {\n" +
      "        const gap = text.slice(pos, t.s);\n" +
      "        const previous = toks.find(token => token.e === pos);\n" +
      "        const together = previous && /^\\s+$/u.test(gap) && (S.subr || []).some(mark => mark.toks.includes(previous.i) && mark.toks.includes(t.i));\n" +
      "        runs.push({ t: gap, u: Boolean(together) });\n" +
      "      }"],
    // Imported PAU strings are already the authoritative exercise wording.
    ["M.Propose.prevDisplay(S, x).trim().toLowerCase()", "(S.atlPauLexical ? String(x.txt).trim() : M.Propose.prevDisplay(S, x).trim().toLowerCase())"],
    ["x && M.Propose.evolDisplay(x.w)", "x && (S.atlPauLexical && !x.g ? x.w : M.Propose.evolDisplay(x.w))"],
    ["w && M.Propose.prefDisplay(String(w).trim())", "w && (S.atlPauLexical ? String(w).trim() : M.Propose.prefDisplay(String(w).trim()))"],
    ["w && M.Propose.latDisplay(String(w).trim())", "w && (S.atlPauLexical ? String(w).trim() : M.Propose.latDisplay(String(w).trim()))"]
  ], 'Exportador Word de Examinator');
}
