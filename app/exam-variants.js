import { validateExamStructure } from './exam-file-validation.js';

// B is a passage, not a second document. Only document-level fields cross
// from the original A when B becomes the single main passage.
const documentFields=Object.freeze(['v','tipo','asig','trimestre','documento','tamano','fuente',
  'interlineado','interlineadoPuntos','espacioVocabularioPuntos','espacioPreguntas','hueco','atlNationalPau']);
const blankLiterature=()=>({texto:'',traduccion:'',autor:'',obra:'',cita:'',urn:''});
const emptyQuestion=(kind,entry)=>kind==='evol'?{w:'',g:''}:kind==='prev'?{txt:'',n:entry?.n??3,rows:[],lplain:''}:'';
const attachedPreverb=entry=>Boolean(entry?.lplain || Number.isSafeInteger(entry?.i) || entry?.rows?.length);

export function createExamVariant(snapshot,{passages='both',literature=true}={},id) {
  validateExamStructure(snapshot);
  if(!['both','a','b'].includes(passages) || typeof literature!=='boolean' ||
    typeof id!=='string' || !id || id===snapshot.atlArchiveId) throw Error('Selección de variante inválida.');
  if(passages==='b' && !snapshot.textoB?.texto.trim())throw Error('El documento no contiene un texto B utilizable.');
  if(passages==='a' && !snapshot.texto.trim())throw Error('El documento no contiene un texto A utilizable.');
  const source=structuredClone(snapshot);
  let result=source;
  if(passages==='a')delete result.textoB;
  if(passages==='b') {
    const {textoB:B}=source;
    result={...B};
    for(const key of documentFields) {
      if(Object.hasOwn(source,key))result[key]=source[key];
      else delete result[key];
    }
    delete result.textoB;
    if(!B.atlPauLexical) {
      // Common questions in a two-option exam are stored on A. Keep only
      // independent exercises; never reuse an A token index or text anchor.
      const sourceSpecific=Boolean(source.atlPauLexical || source.atlNationalPau);
      for(const kind of ['prev','evol','pref','latin']){
        const original=source[kind]??[];
        result[kind]=original.map((entry,index)=>
          sourceSpecific || (kind==='prev'?attachedPreverb(entry):
            source.atlQuestionAnchors?.some(mark=>mark.kind===kind&&mark.index===index))
            ? emptyQuestion(kind,entry) : entry);
      }
      delete result.atlQuestionAnchors;
    }
    for(const kind of ['prev','evol','pref','latin'])result[kind]??=[];
    for(const key of ['titulo','refAutor','refObra','refCita','urn'])result[key]??='';
    result.source??='own';
  }
  result.literatura=literature ? source.literatura??blankLiterature() : blankLiterature();
  result.atlArchiveId=id;
  delete result.atlArchiveRevision;
  return validateExamStructure(result);
}
