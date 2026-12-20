// Optional compact native DOM panel; a host injects an open document review.
// It does not initialize engines, call external services or write corrections.
const labels={'adjacent-preposition-case':'Régimen preposicional','adjacent-latin-nominal-agreement':'Concordancia nominal',
 'adjacent-greek-article-agreement':'Concordancia del artículo','adjacent-latin-perfect-construction':'Perfecto perifrástico',
 'gapped-preposition-case':'Régimen discontinuo','elided-preposition-case':'Régimen con elisión','gapped-latin-nominal-agreement':'Concordancia nominal discontinua','gapped-greek-article-agreement':'Concordancia discontinua del artículo','gapped-latin-perfect-construction':'Perfecto perifrástico discontinuo'};
const es={nominative:'nominativo',genitive:'genitivo',dative:'dativo',accusative:'acusativo',ablative:'ablativo',vocative:'vocativo',
 masculine:'masculino',feminine:'femenino',neuter:'neutro',singular:'singular',plural:'plural',dual:'dual',perfect:'perfecto',pluperfect:'pluscuamperfecto',
 'future-perfect':'futuro perfecto',indicative:'indicativo',subjunctive:'subjuntivo'};
const translate=v=>es[v]??v;
const riskLabels={'governor-category-ambiguous':'Hay otra categoría posible para la preposición.','multiple-regimes':'Varios regímenes posibles.','competing-governed-head':'Hay dos posibles núcleos del régimen; no se ha resuelto la dependencia.','competing-nominal-neighbour':'El modificador también puede concordar con otro término próximo.','gapped-nominal-attachment-unresolved':'La separación no demuestra dependencia sintáctica.','embedded-genitive-attachment-unresolved':'Genitivo interpuesto documentado; su dependencia concreta todavía es una hipótesis.','interposed-category-ambiguous':'El término interpuesto admite además otra categoría gramatical; no se ha seleccionado ninguna lectura.','quantity-homograph-unresolved':'La escritura sin cantidades permite el genitivo singular y formas plurales de otros lemas.','interposed-participle-attachment-unresolved':'Participio intercalado con rasgos distintos; su función y dependencia requieren confirmación.','coordinated-gerundive-attachment-unresolved':'Participio de perfecto y gerundivo del mismo verbo unidos por -ve; la concordancia es compatible y requiere confirmación.','postpositive-article-attachment-unresolved':'La partícula admite también un uso pronominal del artículo; la evidencia verbal no lo excluye.','personal-pronoun-attachment-unresolved':'Pronombre personal interpuesto con un caso compatible distinto; el verbo cercano no prueba su función.','demonstrative-pronominal-use-unresolved':'El demostrativo admite también un uso pronominal.','indefinite-determiner-attachment-unresolved':'El indefinido aporta concordancia, no una dependencia demostrada.','embedded-preposition-attachment-unresolved':'El sintagma preposicional interpuesto tiene régimen compatible; su dependencia concreta queda por confirmar.','embedded-elision-expansion':'La preposición interpuesta procede de una consulta separada de su forma plena, compatible con la elisión escrita.','postpositive-nominal-head-unresolved':'La cadena tras la partícula es compatible; las etiquetas no distinguen siempre adjetivo y sustantivo.','editorial-morphology-evidence':'Esta relación usa una enmienda morfológica documentada de Lexicon Classicum; se conserva la etiqueta original.','genitive-nominal-role-unresolved':'El genitivo plural puede presentar lecturas nominales o participiales; no se ha resuelto su función.'};
function traits(t){
 if(t.case)return translate(t.case);
 if(t.possibleTense)return [t.possibleTense,t.mood,t.number].map(translate).join(' · ');
 return [t.gender,t.number,...(t.cases??[])].filter(Boolean).map(translate).join(' · ');
}
function optionLabel(p){return p.leftReading.lemma+' ['+p.leftReading.sourceId+':'+p.leftReading.sourceTagId+'] + '+p.rightReading.lemma+' ['+p.rightReading.sourceId+':'+p.rightReading.sourceTagId+'] · '+traits(p.traits);}
export function mountContextReviewPanel({root,review,text,onChange=()=>{},onOpenCorrections=null,persistence=null}={}){
 if(!root?.ownerDocument||typeof review?.reviewAt!=='function'||typeof review?.contextSnapshot!=='function'||typeof text!=='string'||
  review.contextSnapshot().text!==text||typeof onChange!=='function'||persistence!==null&&(!['inspect','save','restore'].every(k=>typeof persistence[k]==='function'))||onOpenCorrections!==null&&typeof onOpenCorrections!=='function')throw TypeError('Open document review and exact text required');
 const doc=root.ownerDocument,lang=review.language==='la'?'la':'el';
 const el=(tag,value,cls)=>{const n=doc.createElement(tag);if(value!==undefined)n.textContent=value;if(cls)n.className=cls;return n;};
 const button=(label,action,id)=>{const b=el('button',label);b.type='button';if(id)b.dataset.action=id;b.addEventListener('click',action);return b;};
 const frame=el('section',undefined,'lc-context-review');frame.dataset.language=review.language;frame.setAttribute('aria-label','Revisión léxica contextual');
 const nav=el('nav',undefined,'lc-context-tabs'),passage=el('div',undefined,'lc-context-passage'),body=el('div',undefined,'lc-context-body'),status=el('p',undefined,'lc-context-status');
 status.setAttribute('role','status');status.setAttribute('aria-live','polite');passage.lang=lang;
 const tokens=review.evidence();let offset=tokens[0]?.start??null,mode='context',disposed=false,renderSerial=0;
 const modes=[['lemmas','Lemas'],['context','Contexto'],['phrases','Locuciones'],['review','Revisión']];
 const tabs=new Map(modes.map(([k,label])=>[k,button(label,()=>{mode=k;render();},'tab-'+k)]));
 nav.setAttribute('aria-label','Secciones de revisión');nav.append(...tabs.values());
 if(onOpenCorrections)nav.append(button('Correcciones',()=>onOpenCorrections(),'open-corrections'));
 const tokenButtons=new Map();let cursor=0;
 for(const t of tokens){
  if(!Number.isInteger(t.start)||t.start<cursor||t.end<=t.start||text.slice(t.start,t.end)!==t.exact)continue;
  passage.append(doc.createTextNode(text.slice(cursor,t.start)));
  const b=button(t.exact,()=>{offset=t.start;status.textContent='';render();},'token');b.lang=lang;b.dataset.offset=String(t.start);tokenButtons.set(t.start,b);passage.append(b);cursor=t.end;
 }
 passage.append(doc.createTextNode(text.slice(cursor)));frame.append(nav,passage,body,status);root.replaceChildren(frame);
 function notify(message){
  status.textContent=message;
  try{onChange({language:review.language,contextChoices:review.contextChoices(),contextSnapshot:review.contextSnapshot()});}
  catch{status.textContent=message+' No se ha actualizado el anfitrión.';}
 }
 function action(work,message){try{work();notify(message);render();}catch(e){status.textContent=String(e?.message??e);}}
 function header(t){body.append(el('h3',t));}
 function latinSpan(value){const n=el('span',value,'lc-context-lemma');n.lang=lang;return n;}
 function renderLemmas(r){
  header(r.evidence?.exact??'Forma');
  const a=r.evidence?.analysis;
  if(r.elisionEvidence){const v=r.elisionEvidence;body.append(el('p','Consulta separada por elisión: '+v.query+' · '+v.status,'lc-context-note'));}
  if(!a?.candidates?.length){body.append(el('p','Sin análisis morfológico directo disponible.'));return;}
  for(const c of a.candidates){
   const d=el('details'),s=el('summary');s.append(latinSpan(c.lemma??c.rawLemma??'Sin lema'),doc.createTextNode(' · '+c.source+' '+(c.sourceId??'sin ID')));d.append(s);
   const ul=el('ul');for(const v of c.readings??[]){
    const original=(v.raw||v.sourceTag||'Lectura sin etiqueta')+' ['+(v.sourceTagId??'—')+']';
    ul.append(el('li',v.editorialCorrection?v.effectiveMorphology+' · Enmienda '+v.editorialCorrection.id+' (original: '+(v.editorialCorrection.originalSurface?v.editorialCorrection.originalSurface+' · ':'')+original+') · '+v.editorialCorrection.authority:original+(v.sourceOrthography?' · Grafía de origen: '+v.sourceOrthography.originalSurface+' → '+v.sourceOrthography.normalizedSurface:'')));
   }d.append(ul);body.append(d);
  }
 }
 function renderContext(r){
  header('Evidencias de '+(r.evidence?.exact??'la forma'));
  if(!r.contextProposals.length){body.append(el('p','Sin propuesta contextual en esta aparición.'));return;}
  const groups=new Map();
  for(const p of r.contextProposals){if(!groups.has(p.scope))groups.set(p.scope,[]);groups.get(p.scope).push(p);}
  for(const options of groups.values()){
   const p=options[0],current=options.find(v=>v.confirmed),card=el('section',undefined,'lc-context-relation');
   card.append(el('h4',labels[p.rule]??p.rule),latinSpan(text.slice(p.left.start,p.right.end)),el('p',p.note,'lc-context-note'));
   if(p.risks?.length)card.append(el('p',p.risks.map(v=>riskLabels[v]??v).join(' '),'lc-context-note'));
   const select=el('select');select.setAttribute('aria-label','Lectura de '+(labels[p.rule]??p.rule));
   const empty=el('option','Elegir lectura…');empty.value='';select.append(empty);
   for(const [i,v] of options.entries()){const o=el('option',(i+1)+' · '+traits(v.traits));o.value=String(i);select.append(o);}
   select.value=current?String(options.indexOf(current)):'';
   const chosen=()=>select.value===''?null:options[Number(select.value)];
   const reading=el('p',undefined,'lc-context-note');reading.dataset.contextReading='true';
   const conflicts=el('p',undefined,'lc-context-note');conflicts.dataset.contextConflicts='true';
   const confirm=button('Confirmar relación',()=>{
    const v=chosen();if(!v)return;
    action(()=>review.confirmContext({proposalId:v.proposalId,confirmed:true,replace:Boolean(current&&v.proposalId!==current.proposalId)}),'Confirmación anotada en esta sesión.');
   },'confirm-context');
   function state(){const v=chosen();reading.hidden=!v;reading.textContent=v?optionLabel(v)+(v.traits.orthography?' · Forma consultada por elisión: '+v.traits.orthography.query:'')+ (v.traits.embeddedElision?' · Preposición elidida: '+v.traits.embeddedElision.original+' → '+v.traits.embeddedElision.query:'')+(v.traits.gap?' · Entre ambas: '+v.traits.gap.map(t=>t.exact+' ['+t.readings.map(r=>r.sourceId+':'+r.sourceTagId+(r.encliticEvidence?' ('+r.encliticEvidence.surface+')':'')).join(', ')+']'+(t.competingReadings?.length?' (otras lecturas: '+t.competingReadings.map(r=>r.sourceId+':'+r.sourceTagId).join(', ')+')':'')).join(' '):'')+(v.traits.precedingGovernor?' · Preposición anterior: '+v.traits.precedingGovernor.exact+' ['+v.traits.precedingGovernor.readings.map(r=>r.sourceId+':'+r.sourceTagId).join(', ')+']':'')+(v.traits.contextWitness?' · Contexto verbal: '+v.traits.contextWitness.exact+' ['+v.traits.contextWitness.readings.map(r=>r.sourceId+':'+r.sourceTagId).join(', ')+']':''):'';if(v){const fixes=[v.leftReading,v.rightReading,...(v.traits.gap??[]).flatMap(g=>g.readings),...(v.traits.contextWitness?.readings??[])].filter(r=>r?.editorialCorrection);if(fixes.length)reading.textContent+=' · '+[...new Set(fixes.map(r=>r.editorialCorrection.id+': '+r.effectiveMorphology+' (original: '+r.sourceTag+')'))].join(' · ');}const competing=v?.conflictsWithConfirmed??[];conflicts.hidden=!competing.length;conflicts.textContent=competing.length?'Retira primero en Revisión las confirmaciones incompatibles: '+competing.map(c=>text.slice(c.left.start,c.right.end)).join(' · '):'';confirm.disabled=!v||v.confirmed||competing.length>0;confirm.textContent=current&&v&&!v.confirmed?'Sustituir confirmación':'Confirmar relación';}
   select.addEventListener('change',state);state();card.append(select,reading,conflicts,confirm);
   if(current)card.append(el('p','Confirmada en esta aparición.','lc-context-note'));
   body.append(card);
  }
  body.append(el('p','Estas decisiones no modifican el diccionario ni eliminan otras lecturas.','lc-context-note'));
 }
 function renderPhrases(r){
  header('Locuciones y nombres propios');
  const l=r.lexical??{},items=l.suggestions??[];
  if(l.confirmed){
   const h=l.confirmed,card=el('section',undefined,'lc-context-relation');card.append(latinSpan(h.headword??h.lemma),el('p',h.meaning??''),button('Separar',()=>action(()=>review.separate(h.occurrenceId),'Agrupación separada.'),'separate-phrase'));body.append(card);
  }
  for(const h of items){
   const card=el('section',undefined,'lc-context-relation');card.append(latinSpan(h.headword??h.lemma??h.exact),el('p',h.meaning??''));
   if(typeof review.accept==='function')card.append(button('Confirmar agrupación',()=>action(()=>review.accept(h.occurrenceId),'Agrupación confirmada.'),'confirm-phrase'));body.append(card);
  }
  const n=l.properName;
  if(n)for(const c of n.candidates??[]){
   const card=el('section',undefined,'lc-context-relation');card.append(latinSpan(c.citation?.headword??c.lemma),el('p',c.translations?.es??'Sin traducción'));
   if(typeof review.acceptName==='function'&&!n.suppressedByGroup&&c.citation?.headword&&c.translations?.es)
    card.append(button('Confirmar nombre',()=>action(()=>review.acceptName({occurrenceId:n.occurrenceId,entryId:c.entryId,locale:'es'}),'Nombre confirmado.'),'confirm-name'));
   body.append(card);
  }
  if(!items.length&&!l.confirmed&&!n)body.append(el('p','Sin locuciones o nombres propuestos.'));
 }
 function renderLocalPersistence(){
  if(!persistence)return;
  const section=el('section',undefined,'lc-context-relation'),summary=el('p','Consultando revisión guardada…','lc-context-note');
  const ticket=renderSerial;
  const active=()=>!disposed&&ticket===renderSerial;
  let state=null,busy=false;
  const save=button('Guardar revisión',()=>void execute('save'),'save-context-local');
  const restore=button('Recuperar revisión',()=>void execute('restore'),'restore-context-local');
  function controls(){save.disabled=busy||!state||state.status==='stale-text';restore.disabled=busy||state?.status!=='stored';}
  function show(next){state=next;summary.textContent=next.status==='stale-text'?'El texto guardado pertenece a otra revisión.':next.status==='stored'?'Confirmaciones guardadas: '+next.count+'. Recuperar sustituye la revisión contextual de esta sesión.':'No hay una revisión guardada.';controls();}
  async function inspect(){
   try{const next=await persistence.inspect();if(active())show(next);}catch(e){if(active()){summary.textContent=String(e?.message??e);state=null;controls();}}
  }
  async function execute(kind){
   if(busy||!state||!active())return;
   const version=state.version;busy=true;controls();
   try{
    const result=await persistence[kind]({expectedVersion:version,confirmed:true});
    if(active()){
     if(kind==='restore'){notify('Revisión recuperada.');render();}
     else{status.textContent='Revisión guardada localmente ('+result.count+').';show(result);}
    }
   }catch(e){if(active()){status.textContent=String(e?.message??e);state=null;await inspect();}}
   finally{busy=false;if(active())controls();}
  }
  section.append(el('h4','Almacenamiento local'),summary,save,restore);body.append(section);controls();void inspect();
 }
 function renderReview(){
  header('Confirmaciones locales');
  const values=review.contextChoices();
  if(!values.length)body.append(el('p','No hay relaciones contextuales confirmadas.'));
  for(const p of values){
   const c=el('section',undefined,'lc-context-relation');c.append(el('h4',labels[p.rule]??p.rule),latinSpan(text.slice(p.left.start,p.right.end)),el('p',optionLabel(p)),
    button('Retirar confirmación',()=>action(()=>review.revokeContext({proposalId:p.proposalId,confirmed:true}),'Confirmación retirada.'),'revoke-context'));body.append(c);
  }
  renderLocalPersistence();
  if(!persistence)body.append(el('p','El anfitrión puede guardar el estado exacto del documento. No se sincroniza como corrección global.','lc-context-note'));
 }
 function render(){
  if(disposed)return;renderSerial++;body.replaceChildren();
  for(const [k,b] of tabs)b.setAttribute('aria-pressed',String(k===mode));
  for(const [k,b] of tokenButtons)b.setAttribute('aria-pressed',String(k===offset));
  if(mode==='review'){renderReview();return;}
  if(offset===null){body.append(el('p','Selecciona una forma del texto.'));return;}
  const r=review.reviewAt(offset);if(mode==='lemmas')renderLemmas(r);else if(mode==='phrases')renderPhrases(r);else renderContext(r);
 }
 render();
 return Object.freeze({refresh:render,dispose(){disposed=true;frame.remove();}});
}
