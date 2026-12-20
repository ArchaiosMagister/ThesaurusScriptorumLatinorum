# Lexicon Classicum portable 1.0.0

El paquete integra Lexicon Core 0.2.0, Lexicon Paradigms y el lector de Morpheus. Su contrato es `lexicon-classicum/1`. Cada aplicación instala y conserva sus propios recursos, sirve el código en su propio origen y puede funcionar con el diccionario, los motores o ambos.

```sh
node scripts/package-core.mjs build/lexicon-core --complete
```

Copia el directorio `lexicon-core` completo debajo de la ruta de la aplicación. El manifiesto `core-assets.json` fija la versión, las huellas SHA-256, la entrada y las rutas `shell` que debe precargar el service worker. Collatinus verifica y guarda sus archivos grandes al instalar el motor. El paquete contiene código, recursos públicos de Collatinus y atribuciones. Cada archivo original de Bailly, Gaffiot, Eulexis y Morpheus se instala por separado mediante una acción explícita.

```js
import { createLexiconClassicum } from './lexicon-core/lexicon-classicum.mjs';

const lexicon = createLexiconClassicum();
const result = await lexicon.search('ἔλαβον', { language: 'grc' });
const tables = await Promise.all(result.analysis.candidates.map(candidate =>
  lexicon.forCandidate(candidate, { limit: 40, generated: { limit: 5 } })
));
lexicon.close();
```

- `search(query,{language,analyze})` consulta primero el diccionario. Analiza automáticamente si falta la cabecera y acepta `analyze:true` para la consulta manual. Los candidatos y los resultados de diccionario conservan sus identificadores originales y el orden de las coincidencias directas.
- `core.analyze` y `core.analyzeMany` funcionan con los motores instalados. Las operaciones de consulta, extracción e instalación se describen en `docs/lexicon-core.md`. `readEntry` devuelve el registro íntegro y `entry` devuelve evidencia estructurada. `lookupMany` acepta hasta 128 cabeceras por llamada.
- `core.suggest(queries,{language,limit})` devuelve cabeceras e identificadores ordinales del diccionario local para sus prefijos, hasta 20 resultados. Las sugerencias conservan las grafías y los homógrafos de la fuente.
- `forCandidate` devuelve `original` de Eulexis o Collatinus y `generated` de Morpheus cuando procede. `paradigms` conserva paginación, identidades y catálogos. En griego, Morpheus corresponde por la grafía consultada y conserva separados sus grupos nativos. Los estados de disponibilidad son independientes por fuente.
- `morpheus.install(file,onProgress)`, `morpheus.status()` y `morpheus.remove()` gestionan el paquete local `.lcmorph`. Conserva las licencias y el aviso adjuntos al archivo.
- `close()` termina los workers de la instancia. Las aplicaciones pueden mantener una sola instancia activa y compartir el worker latino entre análisis y generación de formas.

Los datos de las instalaciones anteriores se conservan. La PWA usa las mismas bases IndexedDB y cachés verificadas. Las copias portátiles se aíslan por la ruta `lexicon-core` de cada aplicación.

## Contrato de integración añadido en rc.2

- `analyzeWords(words,options)` conserva el orden y las repeticiones y aísla los tokens inválidos (`invalid-input`), sin perder las demás lecturas. El método estricto `core.analyzeMany` no cambia. No segmenta textos ni interpreta perífrasis.
- `search` sigue devolviendo análisis morfológico si falla el diccionario instalado; el error se conserva en `dictionary.error` y no se confunde con una búsqueda sin coincidencias.
- `glosses(ordinal,{language,includeExampleGlosses:false})` extrae candidatos franceses identificados por fuente, ordinal e índice, con rutas/tramos cuando existen. Excluye las glosas de ejemplos de Gaffiot por defecto.
- `translateGlosses(records,{targetLanguage:'es'|'ca'|'ca-ES-valencia',mode:'local'|'online',nativeApi,localApi,onlineConsent:false,signal})` procesa hasta 120 acepciones por llamada. El host proporciona un motor local compatible ya disponible (p. ej. Bergamot o Translator). No descarga modelos ni envía datos por defecto; `mode:'online'` requiere `onlineConsent:true` y usa Apertium con solo las glosas seleccionadas. No traduce lemas, frases de examen ni artículos completos. Devuelve cada propuesta con fuente, proveedor, estado `candidate`, `partial`, `unchanged` o `unavailable`, y `verified:false`. No guardar automáticamente los estados no resueltos como traducciones. `ca-ES-valencia` usa el proveedor catalán y marca necesidad de revisión valenciana: no promete adaptación normativa automática.

La traducción local puede reutilizar lexicon.localTranslation (Bergamot para castellano; francés→inglés→castellano). El paquete incluye código y atribuciones del adaptador, no sus modelos. El host debe ofrecer los archivos opcionales y la ruta de caché descrita abajo. La capa de traducción no modifica las preferencias ni las traducciones del profesor. Véase `docs/consumer-compatibility.md` antes de sustituir un lector existente.

## Proveedor local Bergamot: instalación opcional

Preparar los recursos verificados desde el repositorio de origen con:

    node scripts/prepare-bergamot.mjs build/bergamot

Copiar la salida íntegra (incluidas las licencias) a lexicon-translation/bergamot, directorio hermano de lexicon-core. No incluirla dentro de lexicon-core, ni en la precaché del shell, ni en la distribución ZIP de código. Ejemplo: vendor/lexicon-core y vendor/lexicon-translation/bergamot. Los datos se descargan del propio origen solo al instalar expresamente; una vez verificados, permanecen en la caché aislada por ruta. La versión normal de Lexicon conserva su ruta y caché anteriores.

La interfaz del host puede consultar await lexicon.localTranslation.status(), llamar a lexicon.localTranslation.install({signal,onProgress}) desde un control explícito, o remove() para desinstalar únicamente su copia. Después, translateGlosses(records,{localApi:lexicon.localTranslation.createApi(),targetLanguage:'es'}) usa el modelo local; no necesita conexión. Si no está instalado, el host conserva la opción nativa o marca la traducción como no disponible.

Integración del service worker: lexicon.localTranslation.locations devuelve cache, base, marker y workerUrls. Para las tres URLs exactas de worker (sin ?install=1), buscar primero en esa caché si existe el marcador assets.json; si falta el recurso, usar fetch. No interceptar otras rutas ni borrar otras cachés. El host puede calcular esas constantes durante su build mediante bergamotLocations(urlCompletaDelModulo) de bergamot.mjs, o derivarlas de su propio scope/ruta. Ejemplo para un SW de tipo módulo:

    import {bergamotLocations} from './lexicon-core/bergamot.mjs';
    const model = bergamotLocations(new URL('./lexicon-core/bergamot.mjs', self.registration.scope));
    // Dentro del único manejador fetch del host, antes de su fallback:
    if (event.request.method === 'GET' && model.workerUrls.includes(event.request.url)) {
      event.respondWith(caches.open(model.cache).then(async cache => {
        if (await cache.match(model.marker)) {
          const hit = await cache.match(event.request);
          if (hit) return hit;
        }
        return fetch(event.request);
      }));
      return;
    }

Adaptar el path de importación si se usa vendor. No hace falta convertir un SW clásico a módulo: reproducir el mismo filtro a partir de las constantes generadas al compilar. El modelo no garantiza acepciones filológicamente correctas, ni ofrece valenciano offline; conservar estados, original y edición docente.

## Enunciados escolares sin diccionario (rc.3)

`schoolCitation(candidate)` recibe una identidad original de Collatinus obtenida de `core.analyze` o `analyzeWords`. Reutiliza el algoritmo escolar de [GeneradorExamenes](https://github.com/ArchaiosMagister/GeneradorExamenes/blob/3835dbc755ce3688483caa8b4039fbfa3d351641/morphology-engine.js) en el motor nativo verificado; solo se indexan los irregulares propios de cada lema para evitar barridos repetidos. Devuelve `citation` con `entry`, `complete` y, cuando existen, `short`, `shortComplete` y categoría. `candidate`, `incomplete`, `not-found` y `unavailable` son estados distintos. Una cita completa es una propuesta de formato escolar del motor, no una certificación filológica (`certified:false`, `selected:null`). No inventar componentes que falten ni elegir homógrafos. No exige Gaffiot ni cambia `forCandidate` o las consultas existentes. El host debe preservar su vocabulario y correcciones y verificar discrepancias con su lector actual. En griego se mantienen las partes principales y genitivos originales de `forCandidate` sin ensamblar un paradigma no confirmado.

`schoolCitations(candidates)` admite hasta 100 identidades seleccionadas por el host, elimina consultas repetidas y conserva el orden original. Cada resultado sigue siendo independiente y no certificado. Los lotes nativos evitan la latencia por llamada del shim de Collatinus; no generan ni incorporan palabras a ningún banco.

## Evidencia griega e identidades persistentes (rc.4)

- `greekCitation(candidate,{includeGenerated:false,dictionaryOrdinal:null})`: resumen compacto por identidad original de Eulexis, con seis ranuras de partes principales, variantes agrupadas por forma Unicode, lecturas originales y genitivos. Las ranuras sin evidencia permanecen vacías. La cobertura de seis ranuras no certifica que el paradigma sea escolar ni ático. Las descomposiciones mantienen lema nulo. Por defecto no se consulta Morpheus ni Bailly; `includeGenerated:true` conserva las variantes de Morpheus agrupadas por grafía, nunca las mezcla con Eulexis. Bailly se consulta solo si el host elige expresamente un ordinal de `candidate.dictionaryMatches`; conserva las formas explícitas, las abreviaciones y las propuestas de reglas por separado. Un fallo del diccionario no elimina las lecturas morfológicas. No selecciona automáticamente un enunciado griego.
- `identity.candidateKey(candidate)`, `identity.dictionaryKey(entryOrHit)`, `identity.glossKey(record)` devuelven referencias opacas y estables con esquema, fuente, revisión de datos e identidad original, no con el índice transitorio del candidato ni la grafía. Las claves de glosa incluyen la extracción francesa y su posición para evitar aplicar una edición a otra acepción. Los homógrafos, descomposiciones y lenguas permanecen separados. Una nueva revisión de datos o una extracción modificada requiere cotejo explícito; no migrar por coincidencia de lema. El almacenamiento, idioma de traducción, curso y decisiones del profesor son del host, no de Lexicon. No guardar datos docentes en los índices del motor.

## Integración sin interferencias y buscador ligero (rc.5)

La fachada no importa el script global de Eulexis en el hilo del host. Los workers conservan sus propios lectores; `window.GreekCore` y `window.GreekUtil` de otras aplicaciones no se sustituyen. `search` devuelve en cada coincidencia `language`, `source` e `identity` (igual a `identity.dictionaryKey(hit)`), tanto directa como flexionada. La API anterior del Core se conserva.

`suggest(queries,{language,limit})` ofrece sugerencias por prefijo del diccionario local con las mismas claves de identidad. Devuelve `{language,source,status,hits,dictionary}`; distingue `ok`, `not-found`, `not-installed`, `unavailable` y `empty`. No activa el motor morfológico ni descarga recursos. Es la vía propuesta para un buscador de vocabulario exigible: el host conserva la selección de unidad, la revisión de homógrafos y la confirmación explícita de altas. El resultado no es un banco ni contiene autorización docente.

## Calidad de traducción y conservación del host (rc.6)

Para castellano, si el host ofrece ambos proveedores locales, las respuestas parciales o idénticas al francés de Bergamot se contrastan con el proveedor nativo suministrado por el host. Se conservan en `attempts` todos los resultados recibidos; una propuesta alternativa no equivale a verificación. Si no mejora el estado, se mantiene la anterior. No se realiza petición online por este mecanismo. El host debe suministrar únicamente un proveedor local que esté listo y autorizado (no uno que descargue modelos sin autorización). Las traducciones legítimamente iguales en ambas lenguas, como `animal`, permanecen marcadas para revisión, no se califican como erróneas. El host sigue dando prioridad a la traducción docente. La salida catalana para valenciano continúa identificada como propuesta pendiente de revisión normativa.

La prueba de Bergamot incorpora 24 glosas francesas breves redactadas para el ensayo, con alternativas castellanas/valencianas de referencia. Se publican diagnósticos por caso y coincidencias orientativas, no exactitud filológica certificada. Los modelos reales se ejecutan sin conexión; los resultados no se incorporan al vocabulario. El ensayo no contiene artículos de los diccionarios originales.

## Salida valenciana explícita (rc.7)

Apertium ofrece `fra|cat` directamente, pero no `fra|cat_valencia`. Su inventario público (`https://www.apertium.org/apy/listPairs`, consultado 10/12/2026) anuncia `fra|spa` y `spa|cat_valencia`. El código fuente de [apertium-spa-cat](https://github.com/apertium/apertium-spa-cat/blob/master/modes.xml) también contiene el modo valenciano. Se añade una opción deliberada `translateGlosses(records,{targetLanguage:'ca-ES-valencia',mode:'online',onlineConsent:true,valencianPivot:true})`: glosa francesa → castellano → modo valenciano. Requiere ambos pares anunciados por el mismo servidor; APy puede hacer fallback silencioso si un par no está instalado, por lo que se comprueba `/listPairs` antes de enviar glosas. No se usa un servidor distinto entre etapas. No se pasa al segundo traductor un intermedio vacío o marcado como desconocido. Devuelve `pivot.intermediateSpanish`, `pivot.pairs` y `pivot.status` por glosa. Si falta la segunda etapa, `translated` queda nulo; nunca presentar castellano como valenciano. Se conserva `verified:false` y `localeReviewRequired:true`: el doble paso puede alterar sentidos y no sustituye la revisión docente. El modo directo francés–catalán anterior se conserva al omitir la opción. No se activa una traducción online por defecto ni se envían correcciones docentes.

La prueba pública opcional `Valencian Apertium diagnostic` consulta solo las 24 glosas artificiales de ensayo; informa de cobertura y alternativas, no constituye una certificación ni una condición de disponibilidad del motor offline. Los ensayos unitarios del nuevo flujo no dependen de Internet. Una aplicación consumidora debe comprobar además CORS en navegador antes de habilitar la opción.

## Ensayo de glosas verbales en infinitivo (rc.8)

La auditoría inicial de 24 fragmentos de Bergamot (Chromium/WebKit, ejecución 48629421637) obtuvo 24 respuestas, con 14 coincidencias de al menos una alternativa de referencia y 10 casos para revisión. El diagnóstico no mide exactitud certificada: encontró problemas de categoría gramatical, imperativos, gerundios y sentidos desplazados. Por eso se añade `verbContext:true` opcional para castellano local, y únicamente para glosas que el host identifica expresamente con `lexicalClass:'verb'`. El motor prueba un contexto gramatical francés fijo (Il faut ...), extrae una propuesta solo si reconoce la construcción española y un posible infinitivo, y conserva `contextual.carrier`, `rawOutput`, `provider`, `proposal`, `status` y `verified:false`. La propuesta contextual nunca sustituye `translated` ni se guarda automáticamente. No se convierte una glosa nominal en verbo ni se envía el contexto a un proveedor online. El test real compara el subconjunto verbal con el resultado directo sin usar una coincidencia de referencia como autorización docente. Antes de habilitar en un host, revisar las propuestas y preservar la traducción del profesor.

## Cierre de regresiones y diagnóstico de traducción (rc.9)

La rc.8 superó las seis pruebas de coexistencia de Scrinium por navegador (Examinator y Cuadernos), y el editor de Generador en Chromium y WebKit. Son ensayos comparativos, no una sustitución de sus lectores. El mecanismo experimental de contexto verbal se restringe a listas sencillas: traduce cada alternativa por separado y conserva su evidencia bajo `contextual.segments`. Rechaza restos de frases, pronombres personales aportados por el contexto y duplicaciones; no propone una glosa conjunta si una alternativa está sin resolver o se han colapsado alternativas. `translated` permanece intacto y `verified:false`. No se activa por defecto. Se conserva la compatibilidad con los registros de una sola glosa. Apertium comunica fallos parciales (campo `errors` cuando existe), conserva resultados alineados y no presenta una respuesta marcada por completo como traducción. El diagnóstico externo compara ahora castellano directo y valenciano por dos etapas, usando solo los fragmentos artificiales de prueba. La salida requiere revisión editorial; ningún índice de coincidencia parcial certifica la equivalencia semántica. En un consumidor, una corrección docente válida nunca debe pasar por traducción automática ni ser reemplazada.

## Disponibilidad del modo valenciano (rc.10)

El diagnóstico 48631361015 obtuvo 21/24 coincidencias orientativas en castellano directo de Apertium (21 propuestas, una igual al original y dos parciales), frente a 14/24 con Bergamot local. No es una tasa de exactitud. La ruta valenciana volvió a sufrir HTTP 500 tras anunciar sus pares. Se corrige el fallo: si un lote completo queda sin salida por error del proveedor, se puede intentar el otro servidor oficial de Apertium tras verificar allí ambos pares exactos. Ambas etapas se ejecutan en el mismo servidor; nunca se combina el intermedio de un servidor con el resultado de otro. Se preserva un lote con salida parcial, no se reenvía entero. Si ambos fallan se conservan, cuando existen, los intermedios sin etiquetarlos como valenciano. `pivot.endpoint` y `pivot.attemptedEndpoints` son evidencia adicional de la consulta, `errors` conserva los fallos incluso si se recuperan. No se convierte en dependencia del motor local. Se recomienda, por ahora, Apertium directo como opción online para propuestas castellanas breves y Bergamot como respaldo offline, siempre con revisión y prioridad docente. La recomendación depende de este ensayo reducido y no sustituye una evaluación filológica de entradas reales.

## Glosas de Collatinus (rc.11)

Los candidatos latinos incluyen `gloss` con la identidad y el código de la
fuente, el texto íntegro del lema, las remisiones con sus identidades, el texto
resuelto, la abreviación escolar y su nota. `scrinium` reproduce la glosa de
`vocabEntries` con su abreviación exacta. La versión escolar resuelve una
remisión textual antes de abreviar para evitar presentar dos idiomas como uno.
El código `ia` se conserva sin atribuirle idioma. El griego mantiene su
contrato anterior sin glosas fabricadas.

El catálogo `collatinus-school-glosses.json` del paquete completo contiene
solo glosas inequívocas de idioma declarado `es`, con su texto íntegro y
breve. La clave combina la clave de origen, el modelo y la cabecera con
cantidad. El catálogo deriva del mismo motor y datos fijados y sirve para
consumidores con un lector contextual propio, incluida la edición HTML
autónoma. Se distribuye con las fuentes y licencia GPL de Collatinus.

La API opcional `translateSpanishValencianOnline` requiere consentimiento
explícito, comprueba el par `spa|cat_valencia` y devuelve una propuesta sin
verificar. Se conserva la API local y online para Gaffiot y Bailly.
