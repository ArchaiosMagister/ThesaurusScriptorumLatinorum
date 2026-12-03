import {defineConfig,devices} from '@playwright/test';
export default defineConfig({testDir:'./tests',testMatch:'r29-real.browser.mjs',timeout:300000,expect:{timeout:15000},workers:1,fullyParallel:false,retries:0,
 reporter:[['line'],['json',{outputFile:process.env.SCRINIUM_ACCEPTANCE_REPORT}]],
 use:{browserName:'webkit',baseURL:'http://127.0.0.1:8126',serviceWorkers:'allow',trace:'off',screenshot:'off',video:'off'},
 projects:[{name:'iPad',use:{viewport:{width:820,height:1180},hasTouch:true}},{name:'escritorio',use:{viewport:{width:1440,height:900}}},{name:'iPhone',use:{...devices['iPhone 13']}}],
 webServer:{command:'node tests/r29-real-server.mjs',url:'http://127.0.0.1:8126/ThesaurusScriptorumLatinorum/',reuseExistingServer:false,timeout:60000}});
