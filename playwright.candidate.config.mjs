import { defineConfig, devices } from '@playwright/test';
if (process.env.THESAURUS_CANDIDATE !== '1') throw Error('Se requiere THESAURUS_CANDIDATE=1');
const baseURL='http://127.0.0.1:8125';
const browserName=process.env.SCRINIUM_BROWSER ?? 'webkit';
export default defineConfig({testDir:'./tests',testMatch:'candidate-acceptance.browser.mjs',timeout:120000,
 use:{browserName,baseURL,screenshot:'only-on-failure',trace:'retain-on-failure'},
 projects:[
  {name:'iPad',use:{viewport:{width:820,height:1180},hasTouch:true}},
  {name:'escritorio',use:{viewport:{width:1440,height:900}}},
  {name:'iPhone',use:{...devices['iPhone 13'],browserName,defaultBrowserType:browserName}}
 ],
 webServer:{command:'node scripts/serve.mjs',url:baseURL+'/ThesaurusScriptorumLatinorum/',reuseExistingServer:!process.env.CI}
});
