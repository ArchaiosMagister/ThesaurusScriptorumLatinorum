// Experimental common document review. The language-specific sessions remain
// the only owners of confirmed phrase/name choices. No correction-store writes.
import {reviewGrammaticalContext} from './contextual-evidence.mjs';
import {createContextDecisionSession} from './context-decisions.mjs';
import {collectGreekElisionEvidence} from './greek-elision-context.mjs';
export const REVIEW_SCHEMA='lexicon-document-review/1';
export function createExperimentalDocumentReview({latin,greek}={}){
 const engines={la:latin,grc:greek};
 function engine(language){
  if(!Object.hasOwn(engines,language)||engines[language]?.language!==language||
   typeof engines[language].openDocument!=='function')throw TypeError('Expected language-specific lexical pilot');
  return engines[language];
 }
 return Object.freeze({schema:REVIEW_SCHEMA,
  lookup(language,query){return engine(language).lookup(query);},
  async openDocument({language,text,documentId,revision,core,protectedRanges=[],extended=true,discontinuous=false,elision=false,latinGrammar=null,...options}={}){
   if(typeof extended!=='boolean'||typeof discontinuous!=='boolean'||typeof elision!=='boolean'||typeof text!=='string')throw TypeError('Exact document and context policy required');
   const ranges=structuredClone(protectedRanges),base=await engine(language).openDocument({
    ...options,text,documentId,revision,core,protectedRanges:ranges});
   let closed=false;
   const alive=()=>{if(closed)throw Error('Closed experimental document review');};
   try{
    // Both pilots keep their occurrence evidence fixed for a document revision.
    // Reuse it instead of rerunning morphology when a word is tapped.
    if(base.language!==language||base.documentId!==documentId||base.revision!==revision)throw Error('Document pilot returned a different revision');
    const evidence=base.evidence(),elisionEvidence=language==='grc'&&extended&&elision?await collectGreekElisionEvidence({core,text,protectedRanges:ranges}):[];
    const grammar=reviewGrammaticalContext({language,text,evidence,protectedRanges:ranges,extended,discontinuous,latinGrammar,elisionEvidence});
    const decisions=createContextDecisionSession({language,documentId,revision,text,review:grammar});
    function grammaticalContext(){alive();return structuredClone(grammar);}
    function reviewAt(offset){
     alive();if(!Number.isInteger(offset)||offset<0||offset>=text.length)throw RangeError('Invalid document offset');
     const ev=evidence.find(e=>e.start<=offset&&offset<e.end)??null;
     const hints=grammar.hints.filter(h=>[h.governor,h.dependent,h.left,h.right].some(t=>t&&t.start<=offset&&offset<t.end));
     return {schema:REVIEW_SCHEMA,documentId,revision,language,offset,evidence:structuredClone(ev),
      elisionEvidence:structuredClone(elisionEvidence.find(e=>e.start<=offset&&offset<e.end)??null),lexical:base.contextAt(offset),hints:structuredClone(hints),contextProposals:decisions.list(offset),contextChoices:decisions.confirmed(offset),
      selected:null,requiresConfirmation:true};
    }
    // Existing phrase/name snapshots remain compatible. Contextual decisions
    // use a separate exact-revision snapshot; they never enter shared journals.
    return Object.freeze({...base,reviewSchema:REVIEW_SCHEMA,grammaticalContext,reviewAt,
     contextProposals:decisions.list,contextChoices:decisions.confirmed,confirmContext:decisions.confirm,revokeContext:decisions.revoke,
     contextSnapshot:decisions.snapshot,restoreContext:decisions.restore,
     close(){if(!closed){closed=true;decisions.close();base.close();}}
    });
   }catch(error){base.close();throw error;}
  }
 });
}
