const cases=['nominativo','vocativo','acusativo','genitivo','dativo','ablativo','locativo']
const genders=['masculino','femenino','neutro']
const short=['nom.','voc.','ac.','gen.','dat.','abl.','loc.']

// Only merge cases with identical gender sets. Keep all other fields,
// including number, dialect, tense, voice and enclitics, in the group key.
export function compact(lines){
 const groups=new Map()
 for(const {text,exact} of lines){
  const fields=text.split(', ')
  const i=fields.findIndex(f=>cases.includes(f))
  const hasGender=fields[i+1]?.split(' / ').every(g=>genders.includes(g))
  const n=i+(hasGender?2:1)
  if(i<0||! /^(singular|plural|dual)( · |$)/u.test(fields[n])){
   groups.set(text,{text})
   continue
  }
  const before=fields.slice(0,i),after=fields.slice(n)
  const key=JSON.stringify([before,after,exact,hasGender])
  if(!groups.has(key))groups.set(key,{before,after,byCase:new Map()})
  const map=groups.get(key).byCase
  const label=fields[i]
  if(!map.has(label))map.set(label,new Set())
  if(hasGender)for(const g of fields[i+1].split(' / '))map.get(label).add(g)
 }
 const out=[]
 for(const group of groups.values()){
  if(group.text){out.push(group.text);continue}
  const rows=new Map()
  cases.forEach((c,i)=>{
   const set=group.byCase.get(c)
   if(!set)return
   const gs=genders.filter(g=>set.has(g))
   const gender=gs.length>1?gs.map(g=>g[0]+'.').join(' / '):gs[0]||''
   if(!rows.has(gender))rows.set(gender,[])
   rows.get(gender).push(i)
  })
  for(const [gender,ids] of rows){
   const label=ids.length===1?cases[ids[0]]:ids.map(i=>short[i]).join(' / ')
   out.push([...group.before,label,gender,...group.after].filter(Boolean).join(', '))
  }
 }
 return out
}

// Collatinus también devuelve grupos sin comas en los lectores antiguos.
export function compactRaw(values){
 const lines=values.map(value=>({text:value.replace(
  /\b(nominativo|vocativo|acusativo|genitivo|dativo|ablativo|locativo) (?:(masculino|femenino|neutro) )?(singular|plural|dual)(?= · |$)/u,
  (_,c,g,n,index)=> (index?', ':'')+[c,g,n].filter(Boolean).join(', ')
 )}))
 return compact(lines).map(s=>s.replace(/ , /gu,' '))
}
