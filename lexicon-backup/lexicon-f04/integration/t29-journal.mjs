// Open the EXISTING T29 local store, not a second dataset. Network transport
// is injected by the existing host, and only explicit synchronization uses it.
import {HOSTS} from './host-adapter.mjs';
import {openIndexedDbCorrectionBackend} from '../engine/lexicon-core/experimental/corrections/local-backend.mjs';
import {createLocalCorrectionStore} from '../engine/lexicon-core/experimental/corrections/local-store.mjs';
import {createCorrectionSync} from '../engine/lexicon-core/experimental/corrections/sync.mjs';
export const T29_DATASET='ee72209a-1120-4062-8698-edf1d0f9f528';
export const T29_BINDING=Object.freeze({clientId:'t29-editores',accountId:'mac-privado'});
// T29 deployed three editors; Scrinium parent did not have its own diary.
// Its launcher must delegate to the active editor or use an explicitly passed
// existing store, never silently manufacture an empty fourth diary.
export function t29Namespace(host){if(!Object.hasOwn(HOSTS,host)||host==='scrinium')throw Error('Scrinium requiere el diario de su editor activo');return 't29-editores:'+host;}
export async function assertExistingT29(store){
 const r=await store.read();if(!r||r.state.envelope.datasetId!==T29_DATASET||r.state.binding?.clientId!==T29_BINDING.clientId||r.state.binding?.accountId!==T29_BINDING.accountId)throw Error('Diario T29 no inicializado o de otra procedencia; no crear, adoptar ni migrar automáticamente');return store;
}
export async function openExistingT29Journal({host,indexedDBImpl=globalThis.indexedDB}={}){
 const backend=await openIndexedDbCorrectionBackend({indexedDBImpl,namespace:t29Namespace(host)});
 try{const store=await assertExistingT29(createLocalCorrectionStore({backend}));return {store,close:()=>backend.close()};}catch(e){backend.close();throw e;}
}
export async function synchronizeT29({store,transport,requested=false}={}){
 if(requested!==true)throw Error('Sincronización expresa requerida');await assertExistingT29(store);if(!transport)throw Error('Transporte T29 autenticado no disponible');
 // The existing sync protocol retains conflicts and previous checkpoints.
 // Do not request adoption of a different dataset or recreation of a missing
 // remote history. The caller must handle recovery with the T29 UI.
 return createCorrectionSync({store,transport}).synchronize({allowCreate:false,resumePending:true});
}
