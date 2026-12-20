/* Local, lazy Eulexis adapter. No dictionary glosses from the engine. */
importScripts('greek.js');
let engine=null,tail=Promise.resolve();
function getEngine(){
  if(!engine){
    const fetchText=async path=>{
      const url=new URL(path,self.location.href);
      if(url.origin!==self.location.origin)throw Error('Unexpected external Eulexis path');
      const response=await fetch(url,{credentials:'same-origin'});
      if(!response.ok)throw Error('Eulexis resource unavailable: '+path);
      return response.text();
    };
    engine=new self.GreekCore(fetchText).init().catch(error=>{engine=null;throw error;});
  }
  return engine;
}
self.addEventListener('message',({data:{id,method,args={}}})=>{
  tail=tail.then(async()=>{
    try{
      if(method!=='analyze')throw Error('Unknown operation');
      const word=String(args.query??'').normalize('NFC').trim();
      if(!word||/\s/u.test(word)){self.postMessage({id,result:[]});return;}
      const readings=await (await getEngine()).analyse(word);
      // Do not turn the lemmatizer's candidates into Bailly dictionary authority.
      const result=readings.map(c=>({lemma:c.lemme,base:c.base,sourceId:c.lid,homograph:c.homonyme,exact:c.exact,
        caseMatch:c.cm,prefixes:c.preverbes,readings:c.formes,source:'Eulexis'}));
      self.postMessage({id,result});
    }catch(error){engine=null;self.postMessage({id,error:String(error.message??error)});}
  });
});
