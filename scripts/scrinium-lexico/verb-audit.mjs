// Auditoría de candidatos; ninguna coincidencia automática certifica un paradigma.
const morphos=[121,123,139,141,187,188,265,303,327,375,399,225];

function unpackCollatinus(source){
 const data=Object.fromEntries([...source.matchAll(/^EXDATA\[(.+?)\]=("(?:[^"\\]|\\.)*");$/gm)].map(m=>[JSON.parse(m[1]),JSON.parse(m[2])]));
 for(const file of ["lexique.txt","modeles.txt","extra.json","regimen.txt","tags.txt"])if(typeof data["/app/data/latin/"+file]!=="string")throw Error("Falta "+file);
 return data;
}

function loadMotor(source,data){
 const sandbox={};
 const module=(name,requires)=>{const start=source.indexOf('defs["'+name+'"] = function (module, exports, require) {');if(start<0)throw Error(name);const first=source.indexOf("{",start)+1;const end=source.indexOf("\n};\ndefs[",first);if(end<0)throw Error("end "+name);const m={exports:{}};new Function("module","exports","require","window",source.slice(first,end))(m,m.exports,key=>{if(!Object.hasOwn(requires,key))throw Error(key);return requires[key]},sandbox);return m.exports};
 const core=module("engine/vendor/latin.js",{});return module("engine/lat.js",{fs:{readFileSync:path=>{if(!Object.hasOwn(data,path))throw Error(path);return data[path]}},path:{join:(...xs)=>xs.join("/")}, "./vendor/latin.js":core});
}

function readMotor(source,data){
 const X=loadMotor(source,data),core=X.lat("/app/data");const raw=new Map();let physical=0,rawVerbs=0;
 for(const [index,line] of data["/app/data/latin/lexique.txt"].split("\n").entries()){
   if(!line||line==="#EXT")continue;
   const r=line.split("|"),model=core.modeles.get(r[1]);if(!model)continue;
   physical++;
   const pos=r[8]||model.pos||"",cle=X.atone(X.deramise(r[0].split("=")[0]));
   if(pos.includes("v"))rawVerbs++;
   const list=raw.get(cle)||[];list.push({line:index+1,source:r.slice(0,5),pos});raw.set(cle,list);
 }
 const rows=[...core.lemmes.values()].filter(l=>(l.pos||"").includes("v")).map(l=>{
   const sources=raw.get(l.cle);if(!sources?.length||sources[0].source[1]!==l.modeleNom)throw Error("Fuente incompatible: "+l.cle);
   return {key:l.cle,uid:l.uid,model:l.modeleNom,head:X.headOf(l),source:sources[0].source,line:sources[0].line,duplicates:sources.slice(1),pos:l.pos,origin:l.origin,forms:Object.fromEntries(morphos.map(m=>[m,X.formsOf(l,m)])),irregularMorphos:[...l.irrExcl]};
 });
 return {rows,rawVerbs,physical,unique:core.lemmes.size};
}

function norm(s){return String(s??"").normalize("NFD").replace(/\p{M}/gu,"").replace(/æ/gi,"ae").replace(/œ/gi,"oe").toLowerCase().replace(/v/g,"u").replace(/j/g,"i").replace(/[^a-z]/g,"")}

function headTokens(french){
 const h=String(french||"").split(/\n|\\(?:pp|qq|cl|aut|par|rub|refch|latv|etyml|grec|gen|F|V)\b/u)[0].slice(0,600);
 const tokens=[];
 for(const m of h.matchAll(/\\des\{([^{}]*)\}/gu)){
   for(const chunk of m[1].split(/[,;]|\s+(?:ou|et)\s+/u)){
     const token=chunk.trim().replace(/^\s*[-–]/u,"");
     if(/^[\p{L}\p{M}]+(?:\s+(?:sum|est))?$/u.test(token))tokens.push(token);
   }
 }
 return tokens;
}

function matchForm(form,token,kind){
 const a=norm(form),b=norm(token);if(!a||!b)return false;
 if(kind==="periphrastic"&&!/\s(?:sum|est)$/u.test(token))return false;
 if(kind!=="periphrastic"&&/\s(?:sum|est)$/u.test(token))return false;
 return a===b||(b.length>=(kind==="infinitive"?2:kind==="supine"?3:kind==="periphrastic"?5:2)&&a.endsWith(b));
}

function infSignature(form){
 const s=String(form).normalize("NFC").toLowerCase().replace(/[̆̄]/gu,"");
 const m=s.match(/(ār[ĕeīi]|ēr[ĕeīi]|[ĕe]r[ĕe]|īr[ĕeīi]|ī|esse|essĕ|ferre|ferrĕ|velle|vellĕ|nolle|nollĕ|malle|mallĕ|posse|possĕ|isse|issĕ|fĭĕrī)$/u);
 return m?m[1].replace(/ĕ$/u,"e").replace(/ĭ$/u,"i"):null;
}

function evidence(row,entries){
 const fs=row.forms,deponent=["imitor","uereor","sequor","patior","morior","potior"].includes(row.model);
 const imp=row.model==="licet"||/\bimpers\b|3ème personne|3e personne/iu.test(row.source[4]);
 const perfect=fs[imp?141:139];
 const peri=(deponent?fs[375]:imp?fs[327]:fs[303]).map(f=>f+(imp?" est":" sum"));
 const hits=entries.map(g=>{
   const ts=headTokens(g.french);
   const p=perfect.some(f=>ts.some(t=>matchForm(f,t,"perfect")));
   const s=fs[265].some(f=>ts.some(t=>matchForm(f,t,"supine")));
   const pp=peri.some(f=>ts.some(t=>matchForm(f,t,"periphrastic")));
   const inf=fs[187].some(f=>ts.some(t=>{if(!matchForm(f,t,"infinitive"))return false;const a=infSignature(f),b=infSignature(t);return !(a&&b&&a!==b&&norm(a)===norm(b));}));
   const score=Number(p)*4+Number(s)*3+Number(pp)*5+Number(inf)*2;
   return {id:g.id,p,s,pp,inf,score,hasMorphology:ts.length>0,periphrasticMarker:ts.some(t=>/\s(?:sum|est)$/u.test(t))};
 });
 const max=Math.max(0,...hits.map(x=>x.score));
 const winners=hits.filter(x=>x.score===max&&max>=3);
 return {candidates:hits.map(x=>x.id),match:winners.length===1?winners[0]:null,ambiguous:winners.length>1,other:hits.filter(x=>x.score>=3).map(x=>x.id)};
}

function auditRecords(exam,notebook,gaffiot){
 const index=new Map();
 for(const g of gaffiot){const key=norm(g.latin_raw);if(!key)continue;const a=index.get(key)||[];a.push(g);index.set(key,a);}
 const nb=new Map(notebook.rows.map(r=>[r.key,r]));
 const counters={},models={},all=[];
 const add=(o,k)=>o[k]=(o[k]||0)+1;
 const deponents=new Set(["imitor","uereor","sequor","patior","morior","potior"]);
 const irregular=new Set(["aio","absum","edo","eo","fero","fio","malo","nolo","possum","prosum","sum","uolo"]);
 for(const r of exam.rows){
   const n=nb.get(r.key),flags=[];
   if(!n||r.uid!==n.uid||r.model!==n.model||JSON.stringify(r.forms)!==JSON.stringify(n.forms))flags.push("engine-parity-difference");
   const fs=r.forms,source=r.source[4],deponent=deponents.has(r.model),imp=r.model==="licet"||/\bimpers\b|3ème personne|3e personne/iu.test(source);
   const semi=!deponent&&/\p{L}+us\s+sum\b/iu.test(source);
   const e=evidence(r,index.get(norm(r.key))||[]);
   if(r.duplicates.length)flags.push("duplicate-source");
   if(imp)flags.push("impersonal");
   if(semi||r.model==="fio")flags.push("periphrastic-source");
   if(deponent)flags.push("deponent-model");
   if(irregular.has(r.model))flags.push("irregular-model");
   if(/\b(?:no perf|sans perf|défectif|defectiv|isse|impér\.|infin\. seul)\b/iu.test(source))flags.push("defective-or-restricted-source");
   if(fs[121].length&&norm(fs[121][0])!==norm(r.head))flags.push("generated-present-differs-from-head");
   if(fs[139].length&&!r.source[2])flags.push(r.model==="amo"?"first-conjugation-default-perfect":"nonfirst-default-perfect");
   if(fs[265].length&&!r.source[3])flags.push(r.model==="amo"?"first-conjugation-default-supine":deponent?"default-deponent-participle":"nonfirst-default-supine");
   if(!fs[imp?141:139].length&&!deponent)flags.push("no-generated-synthetic-perfect");
   if(!fs[265].length&&!deponent)flags.push("no-generated-supine");
   if(deponent&&!fs[375].length)flags.push("no-generated-deponent-participle");
   if(!e.candidates.length)flags.push("no-gaffiot-exact-head");
   else if(e.ambiguous)flags.push("gaffiot-homograph-unresolved");
   else if(!e.match)flags.push("gaffiot-no-strong-morphological-match");
   else {flags.push("gaffiot-morphological-candidate");for(const k of ["p","s","pp","inf"])if(e.match[k])flags.push("gaffiot-matches-"+k);if(e.match.periphrasticMarker&&!e.match.pp)flags.push("gaffiot-periphrastic-discrepancy");}
   for(const f of flags)add(counters,f);
   const by=models[r.model]??={records:0,flags:{}};by.records++;for(const f of flags)add(by.flags,f);
   all.push({...r,gaffiot:e,flags});
 }
 if(notebook.rows.length!==exam.rows.length||nb.size!==notebook.rows.length)throw Error("Motores: total distinto");
 return {summary:{records:all.length,physicalVerbRows:exam.rawVerbs,models:Object.keys(models).length,gaffiotEntries:gaffiot.length,counters,byModel:models},records:all};
}

export {unpackCollatinus,loadMotor,readMotor,auditRecords};
