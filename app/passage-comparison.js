// Documentary comparison, not a morphological or difficulty analysis.
// Keep punctuation, ligatures, combining marks, case and whitespace verbatim.
const units=text=>text.match(/\s+|[\p{L}\p{M}\p{N}]+|[^\s\p{L}\p{M}\p{N}]/gu)??[];
const wordCount=text=>text.match(/[\p{L}\p{M}\p{N}]+/gu)?.length??0;
const maxCells=1000000;
const add=(runs,text,changed)=>{
  if(!text)return;
  const last=runs.at(-1);
  if(last?.changed===changed)last.text+=text;
  else runs.push({text,changed});
};
export function comparePassages(first,second) {
  if(typeof first!=='string'||typeof second!=='string')throw Error('Se necesitan dos pasajes.');
  const a=units(first),b=units(second),left=[],right=[];
  let start=0,endA=a.length,endB=b.length;
  while(start<endA&&start<endB&&a[start]===b[start])start++;
  while(endA>start&&endB>start&&a[endA-1]===b[endB-1]){endA--;endB--;}
  const prefix=a.slice(0,start).join(''),suffix=a.slice(endA).join('');
  add(left,prefix,false);add(right,prefix,false);
  const x=a.slice(start,endA),y=b.slice(start,endB),width=y.length+1;
  const detailed=(x.length+1)*width<=maxCells;
  if(!detailed){
    add(left,x.join(''),true);add(right,y.join(''),true);
  }else{
    const table=new Uint32Array((x.length+1)*width);
    for(let i=x.length-1;i>=0;i--)for(let j=y.length-1;j>=0;j--)
      table[i*width+j]=x[i]===y[j]?1+table[(i+1)*width+j+1]:Math.max(table[(i+1)*width+j],table[i*width+j+1]);
    let i=0,j=0;
    while(i<x.length||j<y.length){
      if(i<x.length&&j<y.length&&x[i]===y[j]){add(left,x[i++],false);add(right,y[j++],false);}
      else if(i<x.length&&(j===y.length||table[(i+1)*width+j]>=table[i*width+j+1]))add(left,x[i++],true);
      else add(right,y[j++],true);
    }
  }
  add(left,suffix,false);add(right,suffix,false);
  return {left,right,identical:first===second,detailed,words:[wordCount(first),wordCount(second)]};
}
const node=(tag,text)=>Object.assign(document.createElement(tag),text===undefined?{}:{textContent:text});
const fold=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('es');
export function comparisonPanel(first,candidates,{choose=true}={}) {
  const panel=node('div');panel.className='atl-passage-comparison';
  const notice=node('p','Selecciona el segundo pasaje.');
  notice.setAttribute('role','status');
  const columns=node('div');columns.className='atl-comparison-columns';
  function card(item,runs,words,label){
    const article=node('article');
    const heading=node('h3',label+' · '+(item.title||'Sin título'));
    const attribution=node('p',item.attribution||'');attribution.className='atl-comparison-meta';
    const count=node('p',words+' palabras');count.className='atl-comparison-meta';
    const latin=node('p');latin.lang='la';latin.className='atl-comparison-latin';
    for(const run of runs){
      if(run.changed)latin.append(node('mark',run.text));
      else latin.append(document.createTextNode(run.text));
    }
    article.append(heading,attribution,count,latin);
    return article;
  }
  function show(second){
    if(!second){
      columns.replaceChildren(card(first,[{text:first.latin}],wordCount(first.latin),'A'));
      notice.textContent='Selecciona el segundo pasaje.';
      return;
    }
    const result=comparePassages(first.latin,second.latin);
    columns.replaceChildren(card(first,result.left,result.words[0],'A'),card(second,result.right,result.words[1],'B'));
    notice.textContent=result.identical?'Los pasajes son literalmente idénticos.':
      result.detailed?'Se resaltan diferencias literales, incluidas grafías, signos y espacios.':
      'Pasajes extensos: se resalta el bloque divergente sin alineación interna. Se conservan íntegros.';
  }
  if(choose){
    const search=node('input');search.type='search';search.placeholder='Título, autor o palabras del texto';
    search.setAttribute('aria-label','Buscar segundo pasaje');
    const select=node('select');select.setAttribute('aria-label','Segundo pasaje');
    const rows=candidates.filter(item=>item.id!==first.id);
    const byId=new Map(rows.map(item=>[item.id,item]));
    const count=node('p');count.className='atl-comparison-meta';
    // Build the searchable strings once, not for each keystroke.
    const indexed=rows.map(item=>({item,needle:fold([item.title,item.attribution,item.latin].join(' '))}));
    function update(){
      const previous=select.value,query=fold(search.value.trim());
      const matches=indexed.filter(({needle})=>!query||needle.includes(query)).map(({item})=>item);
      select.replaceChildren(new Option('Selecciona un pasaje',''),...matches.slice(0,50).map(item=>
        new Option([item.title,item.attribution].filter(Boolean).join(' · '),item.id)));
      if([...select.options].some(option=>option.value===previous))select.value=previous;
      count.textContent=matches.length>50?'50 de '+matches.length+' coincidencias; afina la búsqueda.':matches.length+' coincidencias';
      show(byId.get(select.value));
    }
    search.addEventListener('input',update);
    select.addEventListener('change',()=>show(byId.get(select.value)));
    const label=node('label','Segundo pasaje');label.append(select);
    panel.append(search,label,count);update();
  }else show(candidates[0]);
  panel.append(notice,columns);
  return panel;
}
