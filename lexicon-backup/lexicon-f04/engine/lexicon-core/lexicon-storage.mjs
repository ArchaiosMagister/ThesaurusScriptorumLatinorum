// A copied core lives in a directory called lexicon-core. Keep the existing
// MagisterGaffiot root stores untouched; copies under other app paths are isolated.
export function storageName(base,href){
  const folder=new URL('.',href).pathname;
  return folder.endsWith('/lexicon-core/')?base+':'+folder:base;
}
