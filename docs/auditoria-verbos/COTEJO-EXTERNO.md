# Cotejo externo de paradigmas: fase 2 (no certificado)

Gaffiot es la autoridad preferente, siempre que la identidad del lema y su
enunciado sean inequívocos. PrinParLat v2 (Pellegrini, Passarotti, Mambrini y
Moretti, 2025, generado a partir de LEMLAT 3.0) proporciona contraste estructurado.
No es una segunda fuente lexicográfica independiente para todas las formas.

Fuentes fijadas: Gaffiot f88dc7480d44e6f3713e46770ef2c473fee77694 y
PrinParLat bf14f8315dc2a83f94036da6d74d03e21e0b4bcf. El workflow verifica los
hashes Git de las cuatro entradas. El README de PrinParLat declara CC BY-NC-SA
4.0, mientras que LICENSE declara CC BY-SA 4.0; hasta aclararlo, solo se
procesa para auditoría y no se incorpora ni redistribuye el dataset o su
resultado léxico derivado. El workflow publica únicamente estadísticas agregadas.

## Primera fase automática

- Une lexemas, flexemas y formas por sus IDs, no por una simple terminación.
- Solo acepta una entrada Gaffiot inequívoca y la cabecera de tres partes
  (perfecto, supino, infinitivo); verifica cantidad del infinitivo.
- Expande abreviaturas solo contra formas completas preexistentes y no mezcla
  variantes de diferentes flexemas. La terminación sola no certifica una forma.
- Si Gaffiot permite la lectura de PrinParLat pero no la de Collatinus, la
  marca como candidato preferente; si permite ambas, pasa a revisión.
- El participio neutro perfecto de PrinParLat NO demuestra por sí solo el
  supino. La posición del supino en la cabecera de Gaffiot sirve de evidencia
  lexicográfica para el candidato, que todavía no se certifica.
- Casos especiales, homógrafos, cabeceras alternativas, vacíos y discrepancias
  no resueltas quedan pendientes. No se convierte la ausencia en guion.
- Se conserva el registro manual, los dos motores, el banco PAU y los
  exportadores intactos. La normalización v/u y cantidades es exclusivamente
  para cotejo; los candidatos no son enunciados listos para mostrar.

## Reproducción local

Descargar los cuatro archivos de las revisiones fijadas indicadas en el
workflow y comprobar sus huellas. Ejecutar:

    node scripts/audit-verbal-paradigms.mjs /ruta/gaffiot.json /ruta/nueva-1
    python3 scripts/scrinium-lexico/crosscheck_verbs.py /ruta/nueva-1/records.jsonl /ruta/gaffiot.json /ruta/prinparlat /ruta/nueva-2
    python3 tests/scrinium-lexico/test_crosscheck_verbs.py

La salida local conserva IDs de las fuentes, identidad Collatinus y campos
discrepantes; no modificar reviewed-paradigms.json automáticamente.

Siguientes pasos: adaptar cabeceras abreviadas de dos partes y alternativas,
contrastar Lewis & Short para discrepancias y ausencias, deponentes,
semideponentes e impersonales, y solo después ratificar paradigmas y conectar
los editores. No es una autorización de publicación.

## Ampliación del cotejo

La fase inicial comprobó 9.673 registros: 2.006 candidatos concordantes, 7 propuestas favorables a Gaffiot y 7.660 pendientes (ejecución 48080483608). El intérprete ampliado conserva la diferencia entre coincidencia completa, coincidencia parcial, confirmación sin PrinParLat y revisión. Interpreta grupos `des` consecutivos con alternativas, enunciados de una y dos partes y perfectos perifrásticos de deponentes y semideponentes. Solo une las formas que pertenecen al mismo flexema; un prefijo omitido debe pertenecer también a la cabecera léxica. Las variantes deben estar todas justificadas, y un homógrafo nominal explícito no bloquea la única entrada verbal. Los casos con supino omitido no reciben guion. Los resultados siguen siendo candidatos, no certificación, y no se modifica el banco manual ni los editores. Se incluyen en el resumen las claves Collatinus de discrepancias para facilitar la revisión, sin reproducir paradigmas de los recursos externos.

## Contraste adicional Lewis & Short

Fuente: Charlton T. Lewis y Charles Short, *A Latin Dictionary*, Oxford,
Clarendon Press, 1879. Edición electrónica de Perseus Digital Library, Tufts
University, CC BY-SA ([Perseus](https://www.perseus.tufts.edu/),
[XML TEI Unicode fijado](https://github.com/PerseusDL/lexica/blob/1c34cdf756c63cf37db61bd366d733431dbd7aa0/CTS_XML_TEI/perseus/pdllex/lat/ls/lat.ls.perseus-eng2.xml)).
Se extraen solo cabeceras gramaticales, no ejemplos ni definiciones. No se
redistribuye el XML ni los candidatos derivados. La fuente puede completar
una omisión inequívoca de Gaffiot, pero no sustituir una forma explícita de
Gaffiot. Se exige respaldo de Collatinus y, cuando existe, de un mismo flexema
de PrinParLat; los resultados son candidatos y no certificación. Se distinguen
la cobertura de una cabecera y la corroboración de un paradigma completo.
No se infiere inexistencia de supino a partir de dos omisiones. Los homógrafos,
variantes complejas y paradigmas especiales no se resuelven por fuerza.

La segunda pasada (ejecución 48082208316, 20 pruebas correctas) obtuvo 2.314 candidatos de tres fuentes, 10 propuestas completas favorables a Gaffiot, 237 candidatos Gaffiot–Collatinus, 531 candidatos parciales, 3.350 con solo infinitivo y 3.231 pendientes. Las 22 claves con discrepancias de algún campo no equivalen a 22 errores confirmados. Lewis & Short contrasta todas las variantes Gaffiot registradas; no sustituye la forma principal por una secundaria para completar un paradigma.

## Resultado del contraste de cuatro fuentes

Ejecución [48083064083](https://github.com/ArchaiosMagister/ThesaurusScriptorumLatinorum/actions/runs/48083064083), commit 0969e5eeac43976ba115fa5ca95372241c87eb4e: 20 pruebas del cotejo Gaffiot–PrinParLat y 12 de Lewis & Short correctas. Las huellas de las cinco entradas externas se verificaron. El diccionario Lewis & Short tiene cabeceras identificadas para 7.397 registros de Collatinus; confirma ambos componentes principales en 1.501 candidatos ya completos y aporta 107 candidatos completos adicionales a partir de omisiones inequívocas de Gaffiot (90 con solo infinitivo y 17 parciales), más 22 sin entrada Gaffiot. Se registran 6 discrepancias con Gaffiot, que conserva su prioridad, y una variante secundaria corroborada que no sustituye la principal. De los 9.673 registros, 2.690 tienen ahora propuesta completa, 3.774 corroboración parcial y 3.209 siguen sin propuesta suficiente. Son categorías de cribado, no aprobación filológica ni autorización de uso en producción. Los 22 desacuerdos iniciales de campo con Collatinus quedan identificados en el informe de la ejecución; requieren examen individual. Se excluyen de la resolución automática los homógrafos no identificados, los casos especiales y las omisiones que no prueban ausencia.

## Prioridad de revisión según PAU

Se lee el banco docente sin modificarlo. Se excluyen los alias de opciones comunes y se exige el censo de 1.194 textos PAU. Se consulta el núcleo real de Collatinus para cada forma distinta con la misma expresión de tokenización de Examinator. Se cuentan las identidades verbales candidatas por UID, separando las lecturas léxicas únicas de las que compiten con otros verbos o con nombres. No se afirma que todas las lecturas posibles sean verbos en contexto; la frecuencia de candidatos es una cota superior para priorización. No se infiere presencia de un paradigma por una sola forma. El informe local ordena por frecuencia de lecturas únicas y posibles, incluye hasta tres anclas para revisar en su contexto y conserva el estado de cada cotejo. Solo se sube el resumen con claves y frecuencias, no los datos derivados de los diccionarios ni las citas del corpus. Los paradigmas revisados solo cuentan como formateables si pasan la regla conservadora del prototipo.

## Primera tanda de revisión de uso prioritario

La ejecución 48083905420 examinó 1.194 textos, 43.348 tokens y 1.632 identidades verbales candidatas (1.151 con al menos una lectura única). El censo de partida en el corpus fue: 40 revisados formateables, 956 candidatos completos, 136 parciales, 8 discrepancias y 492 sin resolución. Los candidatos léxicos no son lecturas contextuales certificadas.

Se revisaron individualmente 41 registros de alta prioridad y discrepancias: 33 enunciados completos y 8 registros parciales. Se cotejaron las formas reales de Collatinus y las cabeceras Gaffiot identificadas por ID, incluidas las identidades de dico, occido, paro, appello, educo y moror. Las variantes principales se seleccionan según Gaffiot, incluso cuando el motor devuelve otra primero. Cada fila conserva nota de decisión y su identidad exacta; no se cambia el motor ni se certifica una ausencia por omisión. Las correcciones de perfecto de resto, calleo, congruo, niteo y puteo siguen bloqueadas para el nuevo formato mientras el supino sea indeterminado. Fugio tampoco se confunde con un supino por su participio futuro. Coepio queda pendiente por la distinción entre presente arcaico y paradigma de perfecto defectivo. Se añadieron pruebas de representación exacta y de bloqueo de los registros parciales, ejecutadas sobre los dos motores.

## Cola de evidencia para revisión manual

La siguiente tanda se prepara automáticamente con hasta 40 identidades pendientes de resolución y 40 candidatos completos aún no revisados, ordenados por frecuencia en PAU. Se muestran en el registro de la ejecución los identificadores, las formas de Collatinus, los temas explícitos y exclusivamente los grupos gramaticales iniciales de la edición Gaffiot fijada, con sus abreviaturas y orden originales. No se incluyen definiciones, citas, texto PAU ni paradigmas derivados de PrinParLat. El informe no incorpora automáticamente ninguna entrada, ni convierte la omisión de un componente en ausencia. Las filas ya revisadas, aunque parciales, no se vuelven a incorporar a esta cola inicial.

## Segunda tanda de revisión individual

La ejecución 48087503794 proporcionó 80 fichas de evidencia de los motores y las cabeceras Gaffiot. Se corrigió previamente el extractor porque el JSON contiene IDs duplicados; la cola conserva todas las entradas asociadas y señala la duplicidad. Se revisaron 70 identidades: 63 enunciados formateables y 7 parciales, con 1806 lecturas léxicas únicas potencialmente cubiertas en PAU por los nuevos enunciados. El registro contiene identificadores exactos y decisiones particulares. Se antepone tentum a tensum en tendo; pansum a passum en pando; se documenta discitum en disco; se corrige la cantidad de colui según Gaffiot. Se mantienen bloqueados los casos de supino no establecido y los defectivos sin convención de presentación ratificada. No se han modificado los motores ni los editores.

## Tercera tanda de revisión individual

La ejecución 48088054553 terminó correctamente y confirmó 136 paradigmas revisados formateables, correspondientes a 3.917 de las 7.382 lecturas léxicas únicas potencialmente verbales del corpus (no certificación sintáctica contextual). Sobre la nueva cola se han revisado 54 identidades adicionales: 53 enunciados completos y 1 parcial. Las nuevas formas completas cubren 626 lecturas únicas adicionales. Gaffiot determina altum antes que alitum, sepelivi antes que sepelii, y distingue las identidades de deligo. No se convierte una mera omisión en ausencia de supino. La grafía y las cantidades del motor se mantienen salvo discrepancia filológica explícita.

## Ampliación de evidencia para casos difíciles

La cola preserva los grupos editoriales iniciales des, desv, es y refch/refchp sin inferir su significado ni seguir automáticamente referencias. Se añade un máximo de 20 revisitas de registros parciales y el cotejo manual con cabeceras TEI de Lewis & Short para la cola completa. Se conservan todos los homógrafos de la fuente y no se copian definiciones, ejemplos ni datos derivados de PrinParLat. El procedimiento no modifica el registro de paradigmas ni convierte una omisión en una ausencia.

## Cuarta tanda de revisión individual

La ejecución 48088861880, completada con éxito, confirmó 189 enunciados formateables en PAU, equivalentes a 4.543 de 7.382 lecturas léxicas únicas potencialmente verbales. Sobre sus 100 fichas de evidencia se revisaron 63 identidades: 58 nuevas completas, 4 revisitas completadas con Lewis & Short y 1 nueva parcial. Los enunciados completos cubren 509 lecturas únicas adicionales. Gaffiot conserva la prioridad en variantes (cupivi, reppuli, rutum, redemptum); se distinguen los homógrafos de sono y scribo y las variantes de grafía. Lewis & Short aporta el supino explícito en ardeo, concurro, iaceo y sto, corroborado por Collatinus sin deducirlo de un participio futuro. Se guarda el identificador de la entrada suplementaria en cada registro. Exsisto sigue parcial porque falta corroboración del supino en el motor. Los registros de perfecto defectivo e impersonales siguen bloqueados. No se cambia el banco PAU, los motores ni los editores.

## Quinta tanda: cierre de registros parciales y 100 nuevas identidades

La cuarta tanda (ejecución 48089636743) terminó correctamente. La ejecución 48090050422 produjo las 183 fichas de evidencia antes de fallar por el límite anterior de 100 del extractor Lewis & Short; se eleva el límite coherentemente a 250. Se cotejan individualmente 100 candidatos completos nuevos de Gaffiot y Collatinus (598 lecturas léxicas únicas potencialmente verbales). Se cierran también las 23 fichas anteriores no formateables (99 lecturas únicas adicionales): 12 ausencias explícitas según gramáticas o lexicografía; siete supinos documentados como partes principales por fuentes complementarias; cuatro defectivos de perfecto con formato provisional de cita `memini – (irr.)` sin inventar presente ni supino. Se conservan las fuentes por registro y la prioridad de Gaffiot en los perfectos. Prisciano documenta fugitum y confugitum expresamente; los enunciados con supino de fuente externa pero no generado por Collatinus se distinguen con evidencia específica, y no se afirman ocurrencias clásicas no cotejadas. Para licet y piget se conservan los perfectos alternativos perifrásticos en metadatos, sin convertirlos en supino. El registro queda sin valores desconocidos en sus fichas revisadas; no se confunde esto con la certificación de todo el léxico. El motor y los editores permanecen intactos. Se añaden pruebas de los 123 resultados y de la convención defectiva.

## Sexta tanda: 200 nuevos paradigmas completos

Sobre las 240 identidades candidatas de la ejecución 48091279997 se cotejaron 200 nuevas cabeceras explícitas de Gaffiot con sus correspondientes formas Collatinus, por identidad léxica, cantidad del infinitivo y posición de las partes principales. Se mantiene la prioridad de las variantes expresamente registradas en Gaffiot. Se dejan fuera persuadeo (grafía de la u consonántica en el motor), includo y custodio (cantidad vocálica que requiere cotejo adicional), y aegroto (cabecera sin partes principales explícitas). No se promueven candidatos parciales por analogía. Se distinguen los homógrafos verbero, spargo, satio, tutor, ligo y lustro. Los 200 enunciados añaden 588 lecturas léxicas únicas potencialmente verbales y 1118 asignaciones posibles en PAU; el registro pasa de 379 a 579 identidades revisadas, sin componentes indeterminados en las fichas admitidas. Se añaden pruebas exactas de los 200 formatos y de las decisiones de variante. No se modifican motores, corpus ni editores.
