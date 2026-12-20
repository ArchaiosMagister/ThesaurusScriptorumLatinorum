// Orthographic proposals for decomposed Eulexis readings. No proposal is a lemma
// until it is matched against the installed Bailly index; all matches remain candidates.
import {greekLookupKeys} from './lexicon-normalizers.mjs';
const accents=/[\u0300\u0301\u0342]/gu,breathings=/[\u0313\u0314]/gu;
const chars=s=>String(s).normalize('NFD').match(/\P{M}\p{M}*/gu)??[];
const bare=s=>String(s).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('ϐ','β').replaceAll('ϲ','σ').replaceAll('ς','σ');
const known=new Set(['αμφι','ανα','αντι','απο','δια','εισ','εκ','εξ','εν','επι','κατα','μετα','παρα','περι','προ','προσ','συν','υπερ','υπο']);
const elidable=new Set(['αμφι','ανα','αντι','απο','δια','επι','κατα','μετα','παρα','υπο']);
function combine(prefix,root){
  const p=chars(prefix),r=chars(root);
  if(!p.length||!r.length)return [];
  const key=bare(prefix);if(!known.has(key))return [];
  const first=bare(r[0]),vowel=/^[αεηιουω]$/u.test(first),rough=/\u0314/u.test(r.slice(0,2).join(''));
  const rootText=r.join('').replace(breathings,'').replaceAll('ϐ','β').replaceAll('ϲ','σ');
  const pre=p.map(g=>g.replace(accents,'').replaceAll('ς','σ')).join('');
  const out=new Set();
  function add(value){if(value)out.add((value+rootText).normalize('NFC'));}
  add(pre);
  // Before initial rho, a vowel-final preverb may produce medial double rho.
  // Keep the unassimilated candidate too; the dictionary decides the spelling.
  if(first==='ρ'&&/^[αεηιουω]$/u.test(bare(p.at(-1))))add(pre+'ρ');
  if(key==='εκ'&&vowel)add(pre.replace(/κ$/u,'ξ'));
  if(key==='εξ'&&!vowel)add(pre.replace(/ξ$/u,'κ'));
  if(elidable.has(key)&&vowel){
    const shortened=chars(pre).slice(0,-1).join('');
    add(shortened);
    if(rough)add(shortened.replace(/[πτκ]$/u,c=>({π:'φ',τ:'θ',κ:'χ'}[c])));
  }
  if(key==='συν'||key==='εν'){
    const variants=({β:'μ',π:'μ',φ:'μ',μ:'μ',γ:'γ',κ:'γ',χ:'γ',λ:'λ',ρ:'ρ',σ:'σ'})[first];
    if(variants)add(pre.replace(/ν$/u,variants));
    if(key==='συν'&&/[σζξψ]/u.test(first))add(pre.replace(/ν$/u,''));
  }
  return [...out];
}
export function compoundProposals(base,prefixes){
  if(typeof base!=='string'||!Array.isArray(prefixes)||!prefixes.length||prefixes.length>3)return [];
  if(!/^[\p{Script=Greek}\p{M}]+$/u.test(base)||prefixes.some(p=>typeof p!=='string'||!/^[\p{Script=Greek}\p{M}]+$/u.test(p)))return [];
  let current=[base];
  for(let i=prefixes.length-1;i>=0;i--){
    current=[...new Set(current.flatMap(root=>combine(prefixes[i],root)))];
    if(current.length>32)return [];
  }
  return current.filter(q=>greekLookupKeys(q).editorial!==greekLookupKeys(base).editorial);
}
