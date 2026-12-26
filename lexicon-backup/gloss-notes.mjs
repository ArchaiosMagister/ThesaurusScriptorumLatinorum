// Only unambiguous appositions. Other commas may separate synonyms.
export function glossNote(trad, note = '') {
  if (note || !trad) return {trad, note};
  const match = /^(\p{Lu}[^,;()]*),\s*((?:(?:emperador|rey|reina|cónsul|general|poeta|historiador|orador|filósofo|escritor|político|militar|dios|diosa|hijo|hija|padre|madre|esposa|hermano|hermana|fundador|discípulo|descendiente|río|afluente|ciudad|isla|monte|región|provincia|capital|puerto|pueblo|tribu|actual|hoy|llamada también|nombre romano|prenombre romano|topónimo)(?:\s+[^,;()]+)?))$/u.exec(trad);
  return match ? {trad:match[1].trim(), note:match[2]} : {trad, note};
}
