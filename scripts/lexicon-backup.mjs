import {cp, readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {requiredPatch} from './required-patch.mjs';

export async function integrateLexicon(root,exam,notebook){
 await cp(join(root,'lexicon-backup'),join(exam,'lexicon-backup'),{recursive:true});
 async function update(file,edits){
   let code=await readFile(file,'utf8');
   for(const [a,b] of edits)code=requiredPatch(code,a,b,file);
   await writeFile(file,code);
 }
 const native="return new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); handler({ type: 'call', id, method, args }); });";
 await update(join(exam,'js/shim.js'),[[native,`
      const native=(method,args)=>{ ${native} };
      if(!['analyze','tokenInfo','vocabEntries','lookup','ligateTokens'].includes(method))return native(method,args);
      try {
        const bridge=await import('../lexicon-backup/puente.mjs');
        return await bridge.hybrid(method,args,native);
      } catch(error) {
        console.warn('Se conserva el motor original de Examinator',error);
        return native(method,args);
      }`]]);
 await update(join(exam,'js/vocabulario.js'),[["const entries = await M.call('vocabEntries', args);","const entries = await M.call('vocabEntries', {...args,tokens});"]]);
 await update(join(notebook,'ui/atl-repertorios.js'),[
  ["callCollatinus('analyze', { text: latin }).then(raw => {",`callCollatinus('analyze', { text: latin }).then(async raw => {`],
  ["return raw;\n    }).catch(error => {",`try {
            const bridge=await import('../../examinator/lexicon-backup/puente.mjs');
            return bridge.infinitivosPosteriores(bridge.infinitivosLatinos(raw,latin),latin);
        } catch(error) {
            console.warn('Se conserva el análisis de Cuadernos',error);
            return raw;
        }
    }).catch(error => {`],
  ['const tokens = readings ?? await analyzeLatin(latin);',`const rawTokens = readings ?? await analyzeLatin(latin);
    let bridge;
    try {
        bridge = await import('../../examinator/lexicon-backup/puente.mjs');
    } catch (error) { console.warn('Se conserva Collatinus',error); }
    const tokens = bridge ? bridge.identifyNumerals(rawTokens) : rawTokens;`],
  ["const entries = ids.length ? await callCollatinus('vocabEntries', { lids: ids, mode: quantity }) : [];",`let entries = ids.length ? await callCollatinus('vocabEntries', { lids: ids, mode: quantity }) : [];
    if (bridge && ids.length && Array.isArray(entries)) {
      try { entries=await bridge.notebookEntries({text:latin,tokens,entries,lids:ids,mode:quantity}); }
      catch(error){console.warn('Se conserva el vocabulario de Cuadernos',error);}
    }`]
 ]);
}
