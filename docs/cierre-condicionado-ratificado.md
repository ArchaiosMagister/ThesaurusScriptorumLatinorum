# ThesaurusScriptorumLatinorum · integración ratificada en pruebas

`productionCertified=false`. La compilación de pruebas enlaza el banco ratificado, el planificador y la guía en un origen local separado. El ZIP, los facsímiles, el banco y los resultados por ocurrencia se guardan fuera de Git. Los datos originales permanecen en el ZIP y en la copia de seguridad.

## Autoridad y punto de partida

La solicitud del docente está en el texto pegado. Del ZIP se aplican las decisiones D01–D25 y D27–D28, el contrato ratificado y la adenda de `entrega-revision-verbal-2`. D26 permanece pendiente. Los prompts, entregas anteriores y demás materiales adjuntos sirven como antecedentes. Se partió de `f206dad29179fada05bd034424a18d671c34797a`, base de la PR #56 y de la fase 1 preparada en el árbol local. Se conservó el trabajo previo de navegación, filtros, catálogo y progreso de Selectividad. [PR #56](https://github.com/ArchaiosMagister/ThesaurusScriptorumLatinorum/pull/56) · [Informe de fase 1](fase-1-banco-selectividad.md)

Se verificaron los 505 archivos del manifiesto final y los 500 del cierre interno, byte a byte.

| Manifiesto | SHA-256 |
| --- | --- |
| Entrega Codex | `85110709ee2c3354f6dfa11b34e7d4b7193353d00aecbb61da521744f0eb26c3` |
| Cierre interno | `157c01cdf6909b7ee659c7f19f3ecb9d7e3e00fe2cc0f76d1795dfb6e3f82b80` |

En una extracción separada, Python 3.12.14, NumPy 2.3.5 y SciPy 1.16.3 reprodujeron `recalcular.py`, la guía del banco, la guía de los 27 IDs y las 49 regresiones. El archivo `recalcular.py` verifica por su cuenta las 473 entradas históricas que necesita. Este resultado verifica integridad y consistencia del modelo.

## Migración y programación

- El importador enlaza por identificador y SHA-256 del latín UTF-8. Comprueba anclas UTF-16 con final exclusivo, evidencias, referencia de ausencias, estados, disposiciones y la matriz recalculada. La proyección activa se guarda aparte de las etiquetas históricas, con 1.707 pares únicos de ficha y concepto respaldados por evidencia. El sobre conserva todos los metadatos y subrayados de la copia ratificada. La diferencia de 346 a 350 fichas corresponde a los cuatro suplementos ya autorizados en D25. El informe antes/después identifica por ID las tres lecturas ya enmendadas en la entrega y el cambio de `teacherDocx` asociado.
- Los 30.450 estados comprenden 3.938 presencias, 26.180 ausencias, 332 indeterminaciones y cero sin auditar. Se verifican 87 conceptos, 9.293 evidencias, 2.252 disposiciones, 6.650 posiciones, los 67 pares incompatibles y los seis bloqueos D26.
- El planificador recompone los vetos de los 19 bloques. Consume los estados explícitos que incorporan las relaciones del catálogo. Preserva la dirección y condición, sin inferir relaciones inversas o transitivas ni transferir dimensión morfológica a función sintáctica. HiGHS 1.16.0 resuelve el modelo entero en un worker. Optimiza cobertura trimestral, número de rescates PAU y número de fichas, en ese orden. Primero calcula la solución sin PAU y solo ofrece el rescate cuando lo habilita el docente y mejora la cobertura.
- El modelo de pruebas obtuvo 48/57 con 22 fichas sin rescate y 56/57 con 27 fichas y 7 rescates. El déficit con rescate es la relativa sustantivada en T2. Puede elegir testigos distintos entre soluciones de igual coste.
- La guía se descarga desde el banco, la selección del cuaderno o una lista JSON de IDs. Mantiene el fondo, incluidos numerales, y ordena los contenidos por bloque. Usa las presencias vinculadas a evidencias y indica qué conceptos carecen de un ejemplo confirmado. Los consejos requieren un ancla compatible y evidencia afirmativa.

## Contraste morfológico

Se ejecutó sobre el latín exacto de las 350 fichas, con SHA-256 del banco ratificado `0fdbc3c6bf6b6ef68cfeb8918fda537fe7b6b0be964cf0963ba9398074c35877`.

| Fuente | Cobertura | Ambigüedad |
| --- | --- | --- |
| Adaptación local de Collatinus 11 desde Cuaderno `fe722985b482c442fd94b854796b4d092bdebfed` y Examinator `7fecd1c2c52d2c4d67d997393615d69643e7a28d` | 11.928/11.964 ocurrencias y 4.399/4.423 formas | 6.762 ocurrencias y 2.632 formas |
| UniMorph lat, revisión `050924c9f013e6aba4d7c87be243a1d79b6c5b10` | 5.929/11.964 ocurrencias y 2.676/4.397 formas bajo su normalización de consulta | 4.082 ocurrencias y 1.850 formas |

Collatinus conserva candidatos de lema y análisis. La consulta a UniMorph pliega caja, ligaduras y cantidad vocálica. El fichero de paradigmas tiene SHA-256 `7aed5a2fd17c29474e85e315d42654d1794a3d3efc956b387714ca601a608a2b`. Hay 5.194 apariciones con algún lema normalizado en común, 735 con candidatos de ambas fuentes sin coincidencia literal de lema, 5.999 solo con Collatinus y 36 sin candidatos. La diferencia literal de lemas incluye variantes gráficas y entradas agrupadas. Los JSONL conservan identificador, huella, texto de cada token, intervalo exacto, consulta, candidatos y paradigmas para revisión. [Collatinus en Biblissima](https://outils.biblissima.fr/en/collatinus/) · [UniMorph lat fijado](https://github.com/unimorph/lat/tree/050924c9f013e6aba4d7c87be243a1d79b6c5b10)

| Archivo de Collatinus | SHA-256 de los bytes usados |
| --- | --- |
| datos.js | `e84d35069df0cebbdddf6675c0b910b3219f8ec3c7aea589880f82b56fc73198` |
| incluidos.js | `42b9dc4c01e70586f8d41ccf26c0673e69a35261d1129fd87802cfdf8ab2fe24` |
| shim.js | `f793dadbfe0ea8af66ce77e4d2d87c7ce25d3297c0b82de245bf34db9502b7ce` |
| motor.js | `a217c33e0a220f13f29cada6ac99a838e6a8359c9e03d4cc89988b846b0e8b8b` |
| worker.js | `234ccb4e11660042f186e4f0412219f0ada144004dddbbabf8f8702781ea83da` |

Se revisaron los siguientes casos en su contexto.

- **311, _Dumque ea mirantur_.** Ambos motores dan el presente de tercera plural de _miror_. Su salida rotula activo el valor deponente. Se conserva la clase léxica deponente y la evidencia de _dum_ temporal. _Ea_ es el acusativo neutro plural que funciona como objeto de _mirantur_. UniMorph carece de entrada coincidente para el pronombre.
- **311, _furcas subiere columnae_.** Collatinus da perfecto de indicativo activo de tercera plural de _subeo_. El nominativo plural _columnae_ y el acusativo plural _furcas_ apoyan la lectura del banco. UniMorph carece del paradigma consultado.
- **311, _aurataque tecta videntur_.** _Videntur_ admite «se ven» con _aurata_ adnominal y «parecen dorados» con predicación y posible _esse_ elíptico. Se mantiene la alternativa NCI de E01753 y CTX-0049 y la forma pasiva de E04047. La decisión de certificar una función requiere criterio filológico contextual.
- **334, _ne sperne meum_ y _cede deae_.** Collatinus confirma ambos imperativos. El contexto sostiene la prohibición independiente y el mandato. D26 sigue siendo una decisión de programación pendiente.
- **Ficha 1, _in Treveros_.** Los dos candidatos pertinentes concuerdan en el acusativo plural. Collatinus agrupa dos grafías de lema y UniMorph registra una sola. La dirección con _in_ concuerda con el contexto. _Arrentino_, en _in agro Arrentino_, queda como laguna léxica de ambas fuentes y se conserva la grafía.

El cotejo contextual anterior cubre casos seleccionados. La revisión humana de los restantes candidatos divergentes y las lagunas queda abierta. Las lecturas del banco conservan su estado.

## Cotejo PAU

Se incorporan once coincidencias visuales de esta ejecución a las once de la entrega. Las fichas 310 y 311 se verificaron en la página 1 de Murcia ordinaria de junio de 2025, Latín II, código 308, opciones A y B. Las fichas 333 y 334 se cotejaron en la extraordinaria de julio del mismo año. La copia de Murcia muestra los encabezados institucionales y los subrayados del examen. Para junio la URL de la UMU devolvió error al solicitar el PDF. Se usaron copias locales de los facsímiles identificadas por URL y hash. Las fichas 213 y 214 concuerdan con la convocatoria valenciana de junio de 2024, textos 1 y 2, página 1. También coinciden las opciones A y B de junio de 2006 y 2009 en la Universitat de València y el texto único de la extraordinaria aragonesa de 2026. El cotejo de pasajes excluye llamadas de nota, saltos de línea y maquetación. [Registro de páginas, procedencias y huellas](cotejos-facsimiles-ratificados.json) · [Horario oficial de Murcia](https://www.carm.es/web/servlet/descarga?ALIAS=ARCH&ARCHIVO=CO-PAU2025-3+Doc+3+Horario+de+ex%C3%A1menes.pdf&IDCONTENIDO=196769)

De las 208 fichas quedan **186 pendientes**. La cola contiene 155 coincidencias en la capa textual con páginas candidatas y 31 con PDF del territorio y año cuya capa textual carece de coincidencia literal normalizada. Se recuperaron 13 PDF para las regiones y convocatorias que todavía carecían de candidatos locales. La cola conserva el estado de las 11 coincidencias previas, cada URL consultada, las huellas y el alcance de cada contraste nuevo. Un PDF del año y territorio permite investigar la ficha, aunque aún haya que confirmar su contenido y convocatoria. [Archivo histórico de Latín de la Universitat de València](https://www.uv.es/uvweb/departament-filologia-classica/ca/departament/recursos/proves-acces-universitat-1285866872702.html) · [Universidad de Zaragoza](https://academico.unizar.es/pau/examenes-pau-convocatoria-extraordinaria-2026) · [Distrito Único Andaluz](https://www.juntadeandalucia.es/economiaconocimientoempresasyuniversidad/sguit/?d=g_b_examenes_anteriores.php)

## Reproducción y recuperación

Desde la raíz del repositorio, con Node 22 o posterior, se definen `ENTREGA` como la ruta del ZIP extraído y `PRUEBAS` como una carpeta local de trabajo. La copia aislada se sirve en `http://127.0.0.1:8124/ThesaurusScriptorumLatinorum/`, con almacenamiento separado de la aplicación normal. En Banco se abre **Programación ratificada · Pruebas** y se carga el archivo generado. El cuaderno se guarda en ese origen de pruebas. Conviene exportar cualquier cuaderno de prueba de interés antes de limpiar el almacenamiento de ese origen.

```sh
npm ci
node scripts/ratified-stage.mjs dry-run "$ENTREGA" "$PRUEBAS"
node scripts/ratified-stage.mjs stage "$ENTREGA" "$PRUEBAS"
THESAURUS_RATIFIED_TEST=1 npm run build
THESAURUS_RATIFIED_TEST=1 node scripts/serve.mjs
```

`dry-run` no crea archivos. `stage` conserva `banco-original.json` byte a byte y produce `entrega-ratificada-pruebas.json`. Una repetición mantiene ambos archivos y un desajuste de huellas aborta. `rollback` verifica la copia original y retira la entrega preparada. Los cuadernos de prueba se administran desde la aplicación en el puerto 8124.

```sh
node scripts/ratified-stage.mjs rollback "$ENTREGA" "$PRUEBAS"
node scripts/ratified-collatinus.mjs "$ENTREGA/entrega-revision-verbal-2/21-banco-ratificado.json" \
  dist/modulos/cuaderno-integrado/examinator-cuadernos/collatinus "$PRUEBAS/contraste-collatinus"
python3 scripts/ratified-unimorph.py "$UNIMORPH_TSV" "$PRUEBAS/contraste-collatinus.jsonl" \
  "$ENTREGA/entrega-revision-verbal-2/21-banco-ratificado.json" "$PRUEBAS/contraste-unimorph"
python3 scripts/ratified-pau-queue.py "$ENTREGA" "$ARCHIVO_PAU" "$PRUEBAS/cola-pau.json" \
  --visual docs/cotejos-facsimiles-ratificados.json --downloaded "$PRUEBAS/fuentes-recuperadas.json"
```

La búsqueda de candidatos de PDF adicionales usa pypdf 6.21.4. Para probar la aplicación, se exportan `THESAURUS_DELIVERY="$ENTREGA"` y `THESAURUS_STAGED_BANK="$PRUEBAS/entrega-ratificada-pruebas.json"`. Se ejecutan `npm test`, `node --test tests/*.integration.mjs` y `THESAURUS_RATIFIED_TEST=1 npm run test:webkit -- tests/ratified-planner.spec.mjs tests/bank-selectividad.spec.mjs`. La compilación normal excluye el módulo de programación ratificada. Se ejecutaron 87 unitarias, 20 pruebas de integración y 12 pruebas WebKit dirigidas a Selectividad y al flujo docente en escritorio, iPad e iPhone. Una prueba de integración se omitió porque requiere un adjunto histórico de 16 facsímiles que no se localizó.
