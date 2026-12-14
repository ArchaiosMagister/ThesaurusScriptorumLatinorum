import { historyRows, historyKindLabel, historyStates, labelOf, documentPassageSignature } from './usage-history-model.js';

export const searchKinds = Object.freeze([['bank','Banco de textos'],['notebook','Cuadernos'],['history','Historial']]);
export const foldSearch = value => String(value??'').toLocaleLowerCase('es').replace(/æ/g,'ae').replace(/œ/g,'oe')
  .normalize('NFD').replace(/\p{M}/gu,'').replace(/\s+/gu,' ').trim();
const termsOf = query => [...new Set(foldSearch(query).split(' ').filter(Boolean))].slice(0,32);
const bibliographyText = value => value ? [value.title,value.author,value.work,value.reference] : [];
export function projectNotebookSearchRows(editions,historical=[]) {
  const migrated=new Set(editions.map(({edition})=>edition.legacyNotebookId).filter(Boolean));
  return [...editions.map(({edition})=>({
    kind:'notebook',id:edition.id,title:edition.title,
    meta:[edition.notebookCourse,edition.academicYear,edition.academicStatus].filter(Boolean).join(' · '),
    passages:edition.placements.map(placement=>({
      latin:placement.text.latin,position:placement.text.title,
      bibliography:{title:placement.text.title,author:placement.text.author,work:placement.text.work,reference:placement.text.reference},
      sourceId:placement.source?.sourceId
    })),reference:{id:edition.id,type:'cuaderno'}
  })),...historical.filter(row=>!migrated.has(row.legacyId))];
}
export function projectHistorySearchRows(records,documents,sources=new Map()) {
  const archives=new Map(documents.map(entry=>[entry.archive.id,entry]));
  return historyRows(records,documents.map(entry=>entry.archive)).map(row=>{
    const entry=archives.get(row.documentId);
    return {kind:'history',id:row.key||'archive:'+row.documentId,title:row.title,
      meta:[historyKindLabel(row),labelOf(historyStates,row.status),row.year,row.date||row.recordedAt?.slice(0,10)].filter(Boolean).join(' · '),
      passages:row.passages.map(p=>{
        const signature=documentPassageSignature([p]);
        const index=entry?.archive.passages.findIndex(value=>documentPassageSignature([value])===signature)??-1;
        return {...p,bibliography:p.bibliography??(index>=0?entry.bibliography?.[index]:undefined)??sources.get(p.sourceId)};
      }),reference:{identity:row.key||'archive:'+row.documentId}};
  });
}
const searchString=row=>foldSearch([row.title,row.meta,row.id,...(row.aliases??[]),
  ...row.passages.flatMap(p=>[p.position,p.sourceId,p.latin,...bibliographyText(p.bibliography)])].join(' '));
const rank=(title,query,terms)=>title===query?0:title.startsWith(query)?1:
  terms.every(term=>title.includes(term))?2:3;
const collator=new Intl.Collator('es',{sensitivity:'base',numeric:true});
export function createGlobalSearch(rows,{maxIndexChars=4*1024*1024}={}) {
  const cache=new WeakMap();
  let remaining=maxIndexChars;
  const entries=rows.filter(row=>searchKinds.some(([kind])=>kind===row.kind)&&typeof row.title==='string'&&Array.isArray(row.passages))
    .map(row=>({row,title:foldSearch(row.title)}));
  return (query,scope='all')=>{
    const folded=foldSearch(query),terms=termsOf(query);
    const result=Object.fromEntries(searchKinds.map(([kind])=>[kind,[]]));
    if(folded.length<2||!terms.length)return result;
    for(const entry of entries){
      const {row,title}=entry;
      if(scope!=='all'&&scope!==row.kind)continue;
      let text=cache.get(row);
      if(text===undefined){
        text=searchString(row);
        if(text.length<=remaining){cache.set(row,text);remaining-=text.length;}
      }
      if(terms.every(term=>text.includes(term)))result[row.kind].push({row,rank:rank(title,folded,terms)});
    }
    for(const [kind] of searchKinds)result[kind]=result[kind].sort((a,b)=>a.rank-b.rank||
      collator.compare(a.row.title,b.row.title)||a.row.id.localeCompare(b.row.id)).map(value=>value.row);
    return result;
  };
}
export function matchingExcerpt(row,query,max=260) {
  const terms=termsOf(query);
  const relevant=row.passages.find(p=>terms.some(term=>foldSearch(p.latin).includes(term)))??row.passages[0];
  const latin=String(relevant?.latin??'');
  if(latin.length<=max)return latin;
  // Offsets are deliberately from the original string, not a folded string
  // whose ligatures or combining marks may have changed length.
  const chunks=latin.match(/\S+\s*/gu)??[];
  if(!chunks.length)return latin.slice(0,max)+'…';
  let at=chunks.findIndex(chunk=>terms.some(term=>foldSearch(chunk).includes(term)));
  if(at<0)at=0;
  let start=at,end=at+1,size=chunks[at].length;
  if(size>max)return (at?'…':'')+chunks[at].slice(0,max)+'…';
  while(start>0&&at-start<8&&size+chunks[start-1].length<=max)size+=chunks[--start].length;
  while(end<chunks.length&&size+chunks[end].length<=max)size+=chunks[end++].length;
  const excerpt=chunks.slice(start,end).join('').trim();
  return (start?'…':'')+excerpt+(end<chunks.length?'…':'');
}
