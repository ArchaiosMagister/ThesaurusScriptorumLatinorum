// Document-only formatting. No content, editing state, academic settings or
// interface preferences may enter a named profile.
export const examFormatFonts = Object.freeze(['Palatino','Palatino Linotype','Book Antiqua','Times New Roman','Garamond','Cambria','Georgia','Gentium Book Plus']);
export const examFormatKeys = Object.freeze(['fuente','tamano','interlineado','interlineadoPuntos',
  'espacioVocabularioPuntos','espacioPreguntas','hueco']);
export const isExamFormatProfileKey = key => typeof key === 'string' &&
  /^atl-v1:docente:format:[^\s]{1,400}$/u.test(key);
const record = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const inRange = (value,min,max) => typeof value === 'number' && Number.isFinite(value) && value>=min && value<=max;
const nullable = (value,min,max) => value===null || inRange(value,min,max);
export function validateExamFormat(format) {
  if (!record(format) || Object.keys(format).length!==examFormatKeys.length ||
      !examFormatKeys.every(key=>Object.hasOwn(format,key)) ||
      !examFormatFonts.includes(format.fuente) || !inRange(format.tamano,6,36) ||
      !inRange(format.interlineado,1,6) || !nullable(format.interlineadoPuntos,12,144) ||
      !nullable(format.espacioVocabularioPuntos,0,144) || !inRange(format.espacioPreguntas,0,10) ||
      !inRange(format.hueco,0,10)) throw Error('Formato de examen inválido.');
  return format;
}
export function normalizeFormatTitle(value) {
  if (typeof value !== 'string') throw Error('Indica un nombre para el perfil.');
  const title = value.trim().replace(/\s+/gu,' ');
  if (!title || title.length>80 || /[\p{Cc}]/u.test(title)) throw Error('Indica un nombre de entre 1 y 80 caracteres.');
  return title;
}
export const formatTitleKey = title => normalizeFormatTitle(title).normalize('NFC').toLocaleLowerCase('es');
export function validateExamFormatProfile(row) {
  if (!record(row) || Object.keys(row).length!==3 || !Object.hasOwn(row,'title') ||
      !Object.hasOwn(row,'format') || !Object.hasOwn(row,'recordedAt') ||
      normalizeFormatTitle(row.title)!==row.title ||
      typeof row.recordedAt!=='string' || row.recordedAt.length>30 || !Number.isFinite(Date.parse(row.recordedAt)))
    throw Error('Perfil de formato inválido.');
  validateExamFormat(row.format);
  return row;
}
export function captureExamFormat(exam, renderer) {
  const format = {
    fuente: exam.fuente || 'Palatino Linotype',
    tamano: renderer.fontSize(exam),
    interlineado: renderer.legacyLatinLineSpacing(exam),
    interlineadoPuntos: renderer.exactLatinLineSpacingPt(exam),
    espacioVocabularioPuntos: exam.espacioVocabularioPuntos == null || exam.espacioVocabularioPuntos === '' ?
      null : renderer.vocabGapPt(exam),
    espacioPreguntas: renderer.questionSpace(exam),
    hueco: renderer.q4Space(exam)
  };
  return validateExamFormat(format);
}
export function applyExamFormat(exam, format) {
  validateExamFormat(format);
  if (!record(exam)) throw Error('No hay un examen activo.');
  for (const key of examFormatKeys) exam[key] = format[key];
  return exam;
}
