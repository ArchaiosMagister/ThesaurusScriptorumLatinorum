import {readFile} from 'node:fs/promises';
import highs from './dist-candidate/modulos/cuaderno-integrado/ui/highs.mjs';
import {validateRatifiedPackage} from './scripts/ratified-data.js';
import {defaultQuarterlyProgram,compileQuarterlyProgram} from './scripts/quarterly-program.js';
import {solveQuarterly} from './scripts/quarterly-selection.js';
const data=await validateRatifiedPackage(JSON.parse(await readFile('../historical-extract/stage/entrega-ratificada-pruebas.json')));
const p=defaultQuarterlyProgram(data); const rt=compileQuarterlyProgram(data,p); const {solve}=await highs();
const {plan}=solveQuarterly(rt,solve); console.log(JSON.stringify({blocks:rt.program.length,goals:rt.targets.length,missing:plan.missing,selected:plan.selected.map(x=>({...x,title:data.texts.get(x.id).title,latin:data.texts.get(x.id).latin,features:Object.entries(data.annotations.get(x.id).featureStates).filter(([k,v])=>v.state==='presente').map(([k])=>k)}))},null,2));
