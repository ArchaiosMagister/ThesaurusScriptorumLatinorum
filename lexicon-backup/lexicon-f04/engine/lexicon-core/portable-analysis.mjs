import {normalizeWord,requireLanguage,makeAnalysis} from './lexicon-contract.mjs';

// The strict analyzeMany contract remains unchanged. This host helper lets
// punctuation, malformed tokens and unsupported inputs coexist with valid words
// without losing other analyses. It never rewrites an elision or a compound.
export async function analyzeWords(core,words,{language='la',notation='unicode',resolveDictionary=false}={}){
  requireLanguage(language);
  if(!Array.isArray(words)||words.length>500)throw TypeError('Expected at most 500 words');
  if(!['unicode','beta-code'].includes(notation)||(notation==='beta-code'&&language!=='grc'))
    throw TypeError('Unsupported notation');
  const valid=[],positions=[],out=Array(words.length);
  for(let i=0;i<words.length;i++){
    try{valid.push(normalizeWord(words[i],language,notation));positions.push(i);}
    catch(error){out[i]=makeAnalysis({language,word:typeof words[i]==='string'?words[i]:null,notation,status:'invalid-input',error:error.message});}
  }
  if(valid.length){
    const results=await core.analyzeMany(valid,{language,notation,resolveDictionary});
    if(!Array.isArray(results)||results.length!==valid.length)throw Error('Invalid batch alignment');
    positions.forEach((position,index)=>{out[position]=results[index];});
  }
  return out;
}
