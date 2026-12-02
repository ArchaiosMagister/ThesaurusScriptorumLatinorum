import config from './playwright.config.mjs';

export default {
  ...config,
  use: { ...config.use, browserName: 'chromium' },
  projects: config.projects.map(project => ({
    ...project,
    use: { ...project.use, browserName: 'chromium', defaultBrowserType: 'chromium' }
  }))
};
