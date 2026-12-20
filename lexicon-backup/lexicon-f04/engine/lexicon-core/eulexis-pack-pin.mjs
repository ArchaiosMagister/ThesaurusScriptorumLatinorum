// Pin of the local-only morphology package. Never fetch data from the worker.
export const EULEXIS_SOURCE='e3ca505b0e028af68a800673f5dc4565b0b05104';
export const EULEXIS_PACK_PIN=Object.freeze({size:28770984,sha256:'df91d6022de006f005babf6ca25411fbd3feb3dc9f9e71492206d3d4dc7178b9'});
export const EULEXIS_SCHEMA='lexicon-classicum/eulexis-data-1';
export const EULEXIS_PATHS=Object.freeze([...Array.from({length:128},(_,i)=>'data/f/'+i+'.txt'),...Array.from({length:32},(_,i)=>'data/l/'+i+'.txt'),'data/meta.json','data/morph.json'].sort());
