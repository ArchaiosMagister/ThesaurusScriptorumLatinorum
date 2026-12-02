import {readFile} from 'node:fs/promises';
import highs from './dist-candidate/modulos/cuaderno-integrado/ui/highs.mjs';
import {validateRatifiedPackage} from './scripts/ratified-data.js';
import {defaultQuarterlyProgram,compileQuarterlyProgram} from './scripts/quarterly-program.js';
import {solveQuarterly} from './scripts/quarterly-selection.js';
const data=await validateRatifiedPackage(JSON.parse(await readFile(process.env.THESAURUS_STAGED_BANK ?? '../referencias-r16/historical-extract/stage/entrega-ratificada-pruebas.json')));
const p=defaultQuarterlyProgram(data); const rt=compileQuarterlyProgram(data,p); const {solve}=await highs();
p.rescue=process.argv.includes('rescue');p.origins.selectividad=process.argv.includes('pau');const {plan}=solveQuarterly(compileQuarterlyProgram(data,p),solve,process.argv.includes('verse')); console.log(JSON.stringify({blocks:rt.program.length,goals:rt.targets.length,missing:plan.missing,missingBlocks:plan.missingBlocks,distribution:plan.blocks,solverStatus:plan.solverStatus,selected:plan.selected.map(x=>({...x,title:data.texts.get(x.id).title,latin:data.texts.get(x.id).latin,features:Object.entries(data.annotations.get(x.id).featureStates).filter(([k,v])=>v.state==='presencia_confirmada').map(([k])=>k)}))},null,2));
