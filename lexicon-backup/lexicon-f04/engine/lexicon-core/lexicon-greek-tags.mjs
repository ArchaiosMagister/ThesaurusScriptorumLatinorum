// Source-token decoder, not a reconstruction from translated descriptions.
const tables={
 grammaticalCases:{nom:'nominative',gen:'genitive',dat:'dative',acc:'accusative',voc:'vocative'},
 genders:{masc:'masculine',fem:'feminine',neut:'neuter'},
 numbers:{sg:'singular',pl:'plural',dual:'dual'},
 persons:{'1st':1,'2nd':2,'3rd':3},
 tenses:{pres:'present',imperf:'imperfect',fut:'future',aor:'aorist',perf:'perfect',plup:'pluperfect',futperf:'future-perfect'},
 moods:{ind:'indicative',subj:'subjunctive',opt:'optative',imperat:'imperative',inf:'infinitive',part:'participle'},
 voices:{act:'active',mid:'middle',pass:'passive',mp:'medio-passive'},
 degrees:{comp:'comparative',superl:'superlative',irreg_comp:'comparative',irreg_superl:'superlative'},
 dialects:{attic:'attic',epic:'epic',doric:'doric',aeolic:'aeolic',ionic:'ionic',homeric:'homeric',parad_form:'paradigm',prose:'prose',poetic:'poetic'},
 partsOfSpeech:{adverb:'adverb',prep:'preposition',conj:'conjunction',exclam:'interjection',particle:'particle',interrog:'interrogative',numeral:'numeral',alphabetic:'letter'}
};
const flags=new Set(['proclitic','indeclform','adverbial','nu_movable','expletive','indecl','contr','a_priv','irreg_superl','irreg_comp','iota_intens','geog_name','enclitic']);
export function decodeGreekTag(tag){
 if(typeof tag!=='string')throw TypeError('Expected raw Eulexis tag');
 const tokens=tag.replace(/[()]/gu,' ').split(/[\s/]+/u).filter(Boolean);
 const result={sourceTag:tag,tagFlags:[],unknownTagTokens:[]};
 for(const field of Object.keys(tables))result[field]=[];
 for(const token of tokens){
   let used=false;
   for(const [field,map] of Object.entries(tables))if(Object.hasOwn(map,token)){
     if(!result[field].includes(map[token]))result[field].push(map[token]);used=true;
   }
   if(flags.has(token)){if(!result.tagFlags.includes(token))result.tagFlags.push(token);used=true;}
   if(!used&&!result.unknownTagTokens.includes(token))result.unknownTagTokens.push(token);
 }
 return result;
}
