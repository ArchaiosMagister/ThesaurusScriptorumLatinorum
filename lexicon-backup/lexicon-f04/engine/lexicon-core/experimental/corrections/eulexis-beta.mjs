// Exact isolated Betacode renderer from vendor/eulexis/greek.js (GPL v3).
// Upstream genuensis/lector-griego@e3ca505b0e028af68a800673f5dc4565b0b05104.
// See vendor/eulexis/PROVENANCE.md and GPL-3.txt. No global assignments.
  const L = {};
  'abgdezhqiklmncoprstufxywv'.split('').forEach((c, i) => { L[c] = 'αβγδεζηθικλμνξοπρστυφχψωϝ'[i]; });
  const M = { ')': '̓', '(': '̔', '/': '́', '\\': '̀', '=': '͂', '+': '̈', '|': 'ͅ', '_': '̄', '^': '̆' };
  const ORDER = ['_', '^', '+', ')', '(', '/', '\\', '=', '|'];
  const byOrder = (a, b) => ORDER.indexOf(a) - ORDER.indexOf(b);
  export function betaToUni(b) {
    let out = '', i = 0;
    const n = b.length;
    while (i < n) {
      const c = b[i];
      if (c === '*') {
        let j = i + 1; const marks = [];
        while (j < n && M[b[j]]) marks.push(b[j++]);
        if (j < n && L[b[j]]) {
          const base = L[b[j++]].toUpperCase();
          while (j < n && M[b[j]]) marks.push(b[j++]);
          out += base + marks.sort(byOrder).map((m) => M[m]).join('');
        }
        i = j; continue;
      }
      if (L[c]) {
        let j = i + 1; const marks = [];
        while (j < n && M[b[j]]) marks.push(b[j++]);
        let base = L[c];
        if (c === 's') { const nx = j < n ? b[j] : ''; if (!nx || !(L[nx] || nx === '*')) base = 'ς'; }
        out += base + marks.sort(byOrder).map((m) => M[m]).join('');
        i = j; continue;
      }
      if (c >= '0' && c <= '9') { i++; continue; }
      out += c === "'" ? '’' : c; i++;
    }
    return out.normalize('NFC');
  }

