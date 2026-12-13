import { requiredPatches } from './required-patch.mjs';

export function integrateExamFileAndPdf(source) {
  const pdfCall = '        const blob = await window.EXPdf.generate(html);';
  // iPadOS cannot classify the private .examen extension in Files.
  // The importer validates the contents after choosing the file.
  return requiredPatches(source, [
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
