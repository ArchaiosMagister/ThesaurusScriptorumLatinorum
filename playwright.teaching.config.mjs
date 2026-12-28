import config from './playwright.config.mjs';

if (process.env.THESAURUS_CANDIDATE !== '1') {
  throw new Error('Se requiere THESAURUS_CANDIDATE=1');
}
const browserName = process.env.SCRINIUM_BROWSER ?? 'webkit';
const testMatch = [
  '**/bank-card-edit.spec.mjs', '**/exam-options.spec.mjs', '**/latin-context.spec.mjs',
  '**/notebook-editor.spec.mjs', '**/scrinium-lexico.spec.mjs', '**/scrinium-phase-two.spec.mjs',
  '**/sections.spec.mjs', '**/teaching-editorial.browser.mjs', '**/teaching-grammar.browser.mjs', '**/verb-headwords.spec.mjs'
];

export default {
  ...config,
  testMatch,
  grep: /(?:exam-options|latin-context|notebook-editor|scrinium-lexico|verb-headwords)\.spec\.mjs|teaching-(?:editorial|grammar)\.browser\.mjs|@banco-docente/,
  use: {
    ...config.use,
    browserName,
    ...(process.env.SCRINIUM_BRAVE && { launchOptions: { executablePath: process.env.SCRINIUM_BRAVE } })
  },
  projects: config.projects.map(project => ({
    ...project,
    testMatch,
    use: { ...project.use, browserName, defaultBrowserType: browserName }
  }))
};
