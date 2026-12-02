# Thesaurus Scriptorum Latinorum · Fase 1

## Auditoría técnica

Base de la rama local `codex/fase-1-banco-selectividad` — `main` en `f206dad`, con el importador y el catálogo nacional integrados. La exportación del 28 de noviembre de 2026 se leyó localmente. Este informe contiene recuentos y referencias a identificadores del catálogo. Los casos de prueba usan fichas sintéticas.

### Arquitectura y flujo de datos

- **Portada y empaquetado.** `app/index.html`, `app/navigation.js` y la PWA coordinan Banco de textos, Cuadernos y Examinator. Las dos primeras secciones comparten el iframe de Cuaderno. Examinator tiene su propio iframe, estado y exportadores. `scripts/build.mjs` verifica el manifiesto de `vendor/`, compila Cuaderno y adapta el JavaScript generado, los estilos, el almacenamiento y los recursos sin conexión. Los parches con anclajes verificables en `scripts/adapt.mjs` permiten mantener las instantáneas de ambos motores. [`README.md`](../README.md) · [`build.mjs`](../scripts/build.mjs) · [`adapt.mjs`](../scripts/adapt.mjs)
- **Ficha y edición.** `CorpusV1` guarda textos por ID estable, título, latín, fuente bibliográfica, etiquetas y fechas. Admite notas, vocabulario, revisión, marcas, evidencias gramaticales ancladas, importación docente, procedencia, dificultad, cursos y datos PAU. El corpus histórico guarda `Notebook.textIds` en orden y puede retener revisiones de fichas referenciadas. El espacio editorial guarda ediciones, apariciones y su historial. La vista combina los corpus por ID. Los repositorios escriben con revisiones y la capa de integración coordina las escrituras. [`model.ts`](../vendor/cuaderno/src/core/model.ts) · [`workspace-backup.ts`](../vendor/cuaderno/src/storage/workspace-backup.ts) · [`workspace-repository.ts`](../vendor/cuaderno/src/storage/workspace-repository.ts) · [`bank-origin.mjs`](../scripts/bank-origin.mjs)
- **Cuadernos.** Una aparición guarda su copia de latín, marcas, preguntas, vocabulario, etiquetas y vínculo a la ficha. Al incorporar la fuente se reproducen los elementos docentes compatibles de Word, TXT o PAU. La actualización desde el banco es explícita, valida marcas y referencias y conserva el trabajo docente de la aparición. Un cuaderno antiguo con referencias se protege mediante las revisiones retenidas. [`notebook-editor.mjs`](../scripts/notebook-editor.mjs) · [`edition-model.ts`](../vendor/cuaderno/src/core/edition-model.ts) · [`docx-import-apply.ts`](../vendor/cuaderno/src/core/docx-import-apply.ts)
- **Examinator.** Su selector consulta el mismo corpus combinado. Copia el pasaje y su referencia, conserva el vínculo por ID y fecha en `.examen` y utiliza los datos docentes compatibles según la variante de importación. Los archivos anteriores se abren en su editor incluso sin vínculo. La actualización explícita recupera la ficha por ID y vuelve a analizar el latín si cambió. El historial de usos relaciona las apariciones por vínculo y por coincidencias textuales. [`exam-bank.js`](../scripts/exam-bank.js) · [`text-usage.js`](../scripts/text-usage.js)

### Catálogo y etiquetado automático

El catálogo en ejecución reúne 94 definiciones para esta exportación. El catálogo base aporta cuatro raíces y los árboles de construcciones, formas, pronombres y funciones. El adaptador añade las definiciones contextuales, entre ellas las combinaciones de tiempo, modo y voz de las formas personales. `allGrammarTags` da prioridad al catálogo incorporado en IDs compartidos y añade las definiciones persistidas restantes y las etiquetas propias. Al guardar se registran los antecesores de la etiqueta. Cada nodo tiene como máximo un `parentId`. El validador comprueba que la jerarquía carezca de ciclos. Los filtros recorren la ascendencia y aplican también relaciones especiales para voz, infinitivos y grupos históricos. Una búsqueda por padre incluye hijos. La forma de infinitivo admite tiempo y voz de una misma ocurrencia compatible. [`grammar-tags.ts`](../vendor/cuaderno/src/core/grammar-tags.ts) · [`bank-curriculum.js`](../scripts/bank-curriculum.js)

En la interfaz, los nodos estructurales sirven para agrupar o filtrar. Pasiva, deponente y subjuntivo general conservan sus IDs como agrupaciones consultables, incluidas las asignaciones históricas. Las nuevas asignaciones se hacen con las formas específicas. La compactación elimina determinadas redundancias en los flujos de guardado. Las etiquetas retiradas se conservan en los datos históricos aunque se oculten en las selecciones pertinentes. La ascendencia actual hace que el relativo de enlace pueda satisfacer un filtro por oración de relativo. Confirmar esa equivalencia como criterio didáctico requiere una decisión filológica. La forma de participio y el participio concertado son conceptos distintos, igual que la forma de infinitivo y la oración de infinitivo.

El worker local de Collatinus devuelve tokens con offsets, análisis candidatos y lectura seleccionada. Cuaderno cachea análisis recientes en memoria. `contextualBankAnalysis` usa la lectura seleccionada y las alternativas para proponer morfología y aplicar heurísticas locales de concordancia, compuestos con *sum* y construcciones. Una lectura suficientemente unívoca puede aparecer como automática. Las ambigüedades y propuestas que requieren revisión sintáctica aparecen como pendientes. Cada propuesta lleva `start`, `end`, fragmento, evidencias, alternativas, proveedor y versión de reglas. Las reglas vigentes tienen versión 4, que identifica el analizador y sus heurísticas. [`bank-context.js`](../scripts/bank-context.js) · [`bank-review.js`](../scripts/bank-review.js) · [`etiquetado-contextual.md`](etiquetado-contextual.md)

Las decisiones se guardan por ID y SHA-256 del latín exacto. La cola trabaja de forma incremental y descarta resultados de versiones obsoletas del pasaje. Aceptar o corregir puede consolidar la asignación en la ficha. Rechazar conserva una decisión sobre la ocurrencia. La edición contextual guarda `grammaticalSpans`, con fragmento y estado de revisión. Al cambiar el latín se intentan trasladar los anclajes inequívocos y se señalan los dudosos. La vista usa etiquetas directas, anclajes confirmados y automáticas vigentes. El banco ofrece incluir pendientes de forma explícita. El planificador combina `tagIds` y automáticas vigentes. Un anclaje verificado guardado únicamente en `grammaticalSpans` puede aparecer en el filtro del banco y quedar fuera del cálculo del planificador. Las reglas heurísticas y los textos sin análisis oportuno limitan cualquier afirmación de ausencia gramatical.

### Selección y ordenación vigentes

El formulario en `showBankPlanner` configura un número de textos ordinarios y de refuerzo y una lista de etiquetas por cada trimestre. Aplica el origen PAU, el filtro de cursos y, opcionalmente, los resultados visibles del banco. Combina etiquetas directas con automáticas vigentes. Agrega los alias que satisfacen las etiquetas solicitadas y calcula dificultad. El detector de equivalencias excluye textos idénticos o solapamientos sustanciales. [`bank-planner.js`](../scripts/bank-planner.js) · [`bank-difficulty.js`](../scripts/bank-difficulty.js) · [`text-duplicates.ts`](../vendor/cuaderno/src/core/text-duplicates.ts)

`planCurriculum` crea hasta seis grupos, tres ordinarios y tres de refuerzo. En modo específico aplica las etiquetas del trimestre. En modo acumulativo incorpora las ya introducidas. Para entrar en un grupo basta con que el pasaje coincida con alguna etiqueta aplicable. Un grupo sin etiquetas acepta cualquier candidato del universo filtrado. Los grupos más escasos se llenan primero por puntuación voraz y sin retroceso global. Dentro del grupo domina la cobertura nueva, seguida por la preferencia contra adelantos, coincidencias con las etiquetas del trimestre, dificultad y diversidad. Al terminar se ordena por la primera etiqueta aplicable que coincida y después por dificultad, título e ID. Se puede mover y sustituir textos en la previsualización. La sustitución reutiliza `choose` y conserva el resto de las posiciones. El generador comprueba que las fichas coinciden con lo previsualizado antes de crear el cuaderno. [`planCurriculum`](../scripts/bank-curriculum.js) · [`showBankPlanner`](../scripts/bank-planner.js)

El módulo también conserva `buildCurriculum`, con una búsqueda de cobertura para el reparto anterior por dificultad. El formulario actual invoca `planCurriculum`.

### Causa concreta del adelanto

**La posición actual es una preferencia de ordenación, y la prohibición de adelantar tampoco forma parte de la admisión de candidatos.** `candidates` acepta cualquiera de las etiquetas aplicables y `choose` añade 100 puntos por cada etiqueta solicitada aún sin cubrir y 50 por no llevar etiquetas de trimestres posteriores. Una ganancia de cobertura o la falta de alternativas puede hacer que se elija un texto adelantado. `coverage` muestra después el aviso y la interfaz permite crear el cuaderno si el docente lo acepta. Dentro de un mismo trimestre, `later` solo mira los trimestres siguientes. El orden por la **primera** coincidencia deja, por ejemplo, relativo y ablativo absoluto juntos en las primeras posiciones si la ficha lleva ambos. La coincidencia heredada por jerarquía puede ampliar aún más la cobertura asignada.

En la exportación, 47 fichas llevan directamente tanto relativo como participio concertado, 77 relativo y ablativo absoluto y 41 participio concertado y ablativo absoluto. Al ejecutar el planificador con las etiquetas guardadas, 14 plazas en un solo trimestre y las etiquetas en el orden relativo → participio concertado → ablativo absoluto → oración de infinitivo, el primer texto ya llevaba participio concertado y ablativo absoluto. Al excluir Selectividad, el primero llevaba las cuatro. Para aislar la otra causa, se ejecutó un plan específico de 24, 20 y 20 plazas, con relativo, participio y ablativo respectivamente, excluyendo Selectividad. En el primer trimestre aparecieron etiquetas posteriores en las posiciones 6, 7 y 23, y el plan emitió el aviso. Son reproducciones sobre etiquetas registradas, sin volver a etiquetar ni certificar filológicamente el banco. `gram.infinitivo` significa oración de infinitivo en el catálogo actual. El ejemplo docente «infinitivo no concertado» queda pendiente de la definición filológica.

## Inventario de la exportación real

**Integridad.** El lector de copias parciales verificó versión y SHA-256 del sobre y las 346 huellas del latín. La comparación por campo comprobó que `validateCorpus` preserva los valores de las 346 fichas y las 60 definiciones, incluidos IDs, latín, datos de importación, notas y marcas. Se contaron 226 registros de revisión, todos de la versión 4 de reglas. La exportación parcial incluye cero cuadernos, por diseño de ese alcance. Las dependencias de cuadernos y Examinator se verificaron por código y con fixtures.

| Dato | Fichas o definiciones |
| --- | ---: |
| Fichas totales, todas con `origin.kind = own` | 346 |
| Con metadatos `selectividad` | 208 |
| Sin evidencia de Selectividad | 138 |
| `teacherDocx` | 225 |
| `teacherDocx.pauCv` | 88 |
| `pauCv` en la raíz, también presente en `teacherDocx` | 16 |
| Notas / cursos / dificultad docente | 143 / 218 / 5 |
| `editorialUnderlines` / `vocabulary` en la raíz | 9 / 1 |
| Definiciones gramaticales exportadas / IDs asignados directamente | 60 / 48 |
| Fichas con alguna etiqueta directa / con `grammaticalSpans` | 346 / 0 |

Las 208 fichas PAU tienen año (2006–2027) y comunidad. En `selectividad` se registran 110 convocatorias, 120 modelos, 90 opciones, 6 series, 98 URL y 3 estados «Hecho». Las 120 fichas con modelo tienen datos estructurados nacionales. Las otras 88 tienen una identidad valenciana histórica con convocatoria y opción, incluida la reserva cuando figura en la clave. En la vista resultan 96 ordinarias, 102 extraordinarias y 10 sin convocatoria registrada. Los modelos son 110 exámenes oficiales, 10 orientativos y 88 sin modelo registrado. Convocatoria y modelo son facetas independientes. El año se muestra tal como consta en la fuente, incluidos los modelos de 2027. Los recuentos cuentan fichas, incluidas las distintas opciones, y sirven para medir disponibilidad en el banco local.

| Comunidad o ciudad autónoma | Fichas | Comunidad o ciudad autónoma | Fichas |
| --- | ---: | --- | ---: |
| Andalucía | 8 | Aragón | 10 |
| Asturias | 4 | Canarias | 10 |
| Cantabria | 8 | Castilla-La Mancha | 10 |
| Castilla y León | 8 | Cataluña | 6 |
| Ceuta | 0 | Comunidad de Madrid | 10 |
| Comunidad Valenciana | 88 | Extremadura | 5 |
| Galicia | 5 | Islas Baleares | 8 |
| La Rioja | 4 | Melilla | 0 |
| Navarra | 8 | País Vasco | 8 |
| Región de Murcia | 8 | Comunidad sin indicar | 0 |

### Etiquetas guardadas

Los recuentos de esta tabla corresponden a asignaciones directas por ID. Un padre con cero puede seguir dando resultados por descendencia. El catálogo restante se puede consultar en el catálogo incorporado y en las definiciones contextuales. [`grammar-tags.ts`](../vendor/cuaderno/src/core/grammar-tags.ts) · [`bank-context.js`](../scripts/bank-context.js)

| ID actual | Nombre | Padre registrado | Fichas |
| --- | --- | --- | ---: |
| `gram.ablativo.absoluto` | Ablativo absoluto | `gram.oracion` | 142 |
| `gram.acus.ext` | Acusativo de extensión | `gram.funciones` | 18 |
| `gram.agente` | Complemento agente | `gram.funciones` | 55 |
| `gram.concordancia.nominal` | Concordancia nominal | `gram.formas` | 141 |
| `gram.condicional` | Oración condicional | `gram.oracion` | 10 |
| `gram.cum.historico` | Cum histórico | `gram.oracion` | 60 |
| `gram.dativo.aprox` | Dativo de aproximación | `gram.funciones` | 6 |
| `gram.deponente` | Verbo deponente | `gram.formas` | 135 |
| `gram.doble.dativo` | Doble dativo | `gram.funciones` | 8 |
| `gram.formas` | Formas verbales y voz | — | 0 |
| `gram.funciones` | Funciones sintácticas | — | 0 |
| `gram.genitivo.partitivo` | Genitivo partitivo | `gram.funciones` | 57 |
| `gram.inf.forma` | Forma del infinitivo | `gram.formas` | 0 |
| `gram.inf.futuro` | Infinitivo de futuro | `gram.inf.forma` | 0 |
| `gram.inf.futuro.activo` | Infinitivo de futuro activo | `gram.inf.futuro` | 3 |
| `gram.inf.futuro.deponente` | Infinitivo de futuro deponente | `gram.inf.futuro` | 2 |
| `gram.inf.perfecto` | Infinitivo de perfecto | `gram.inf.forma` | 0 |
| `gram.inf.perfecto.activo` | Infinitivo de perfecto activo | `gram.inf.perfecto` | 4 |
| `gram.inf.perfecto.pasivo` | Infinitivo de perfecto pasivo | `gram.inf.perfecto` | 1 |
| `gram.inf.presente` | Infinitivo de presente | `gram.inf.forma` | 0 |
| `gram.inf.presente.activo` | Infinitivo de presente activo | `gram.inf.presente` | 109 |
| `gram.inf.presente.deponente` | Infinitivo de presente deponente | `gram.inf.presente` | 24 |
| `gram.inf.presente.pasivo` | Infinitivo de presente pasivo | `gram.inf.presente` | 36 |
| `gram.infinitivo` | Oración de infinitivo | `gram.oracion` | 66 |
| `gram.ne.completiva` | Ne + subjuntivo (completiva) | `gram.oracion` | 16 |
| `gram.ne.final` | Ne + subjuntivo (final negativa) | `gram.oracion` | 8 |
| `gram.oracion` | Oraciones y construcciones | — | 0 |
| `gram.part.forma` | Forma del participio | `gram.formas` | 0 |
| `gram.part.futuro.activo` | Participio de futuro activo | `gram.part.forma` | 3 |
| `gram.part.perfecto.deponente` | Participio de perfecto deponente | `gram.part.forma` | 57 |
| `gram.part.perfecto.pasivo` | Participio de perfecto pasivo | `gram.part.forma` | 163 |
| `gram.part.presente.activo` | Participio de presente activo | `gram.part.forma` | 50 |
| `gram.participio` | Participio concertado | `gram.oracion` | 99 |
| `gram.pron.demostrativo` | Demostrativo | `gram.pronombres` | 0 |
| `gram.pron.enfatico` | Pronombre enfático (ipse) | `gram.pronombres` | 51 |
| `gram.pron.identidad` | Identidad (idem) | `gram.pronombres` | 26 |
| `gram.pron.lejano` | Demostrativo ille | `gram.pron.demostrativo` | 20 |
| `gram.pron.medio` | Demostrativo iste | `gram.pron.demostrativo` | 1 |
| `gram.pron.posesivo` | Posesivos | `gram.pronombres` | 86 |
| `gram.pron.proximo` | Demostrativo hic | `gram.pron.demostrativo` | 111 |
| `gram.pron.relativo` | Pronombre relativo | `gram.pronombres` | 134 |
| `gram.pronombres` | Pronombres y determinantes | — | 0 |
| `gram.relativo` | Oración de relativo | `gram.oracion` | 182 |
| `gram.relativo.enlace` | Relativo de enlace (falso relativo) | `gram.relativo` | 32 |
| `gram.subjuntivo` | Subjuntivo | `gram.formas` | 112 |
| `gram.ut` | Oración con ut | `gram.oracion` | 0 |
| `gram.ut.completiva` | Ut completivo | `gram.ut` | 28 |
| `gram.ut.consecutiva` | Ut consecutivo | `gram.ut` | 14 |
| `gram.ut.final` | Ut final | `gram.ut` | 14 |
| `gram.verbo` | Formas verbales personales | `gram.formas` | 0 |
| `gram.verbo.futuro.indicativo.activo` | Futuro de indicativo activo | `gram.verbo` | 2 |
| `gram.verbo.imperfecto.indicativo.activo` | Imperfecto de indicativo activo | `gram.verbo` | 1 |
| `gram.verbo.imperfecto.indicativo.pasivo` | Imperfecto de indicativo pasivo | `gram.verbo` | 4 |
| `gram.verbo.perfecto.indicativo.activo` | Perfecto de indicativo activo | `gram.verbo` | 3 |
| `gram.verbo.perfecto.indicativo.pasivo` | Perfecto de indicativo pasivo | `gram.verbo` | 32 |
| `gram.verbo.pluscuamperfecto.indicativo.pasivo` | Pluscuamperfecto de indicativo pasivo | `gram.verbo` | 6 |
| `gram.verbo.pluscuamperfecto.subjuntivo.pasivo` | Pluscuamperfecto de subjuntivo pasivo | `gram.subjuntivo` | 1 |
| `gram.verbo.presente.imperativo.activo` | Presente de imperativo activo | `gram.verbo` | 2 |
| `gram.verbo.presente.indicativo.pasivo` | Presente de indicativo pasivo | `gram.verbo` | 1 |
| `gram.voz.pasiva` | Voz pasiva | `gram.formas` | 116 |

### Selectividad, procedencias y almacenamiento

El lector de metadatos toma los campos de `selectividad` como autoridad cuando existen. Reconoce también la clave `pauCv` de la raíz o de `teacherDocx` y la anotación normalizada histórica `PAU CV · …` en fichas ya identificadas. Usa datos legados compatibles para completar la presentación a partir de la evidencia disponible. Con claves o procedencias incompletas muestra los campos faltantes como sin indicar. La relación de junio con ordinaria y de julio o septiembre con extraordinaria se aplica únicamente a la clave valenciana. El ámbito nacional se toma del campo estructurado. Las marcas de importación hacen visible la procedencia incluso en una ficha antigua que carece de `selectividad`. La edición conserva esas identidades. En fichas con marcador de importación, la clasificación se muestra activa y se conserva al editar metadatos. [`bank-curriculum.js`](../scripts/bank-curriculum.js) · [`bank-origin.mjs`](../scripts/bank-origin.mjs)

El importador valenciano deduplica por su clave histórica, que incluye año, convocatoria, reserva y opción. El nacional genera IDs estables por huella del PDF y candidato, y coteja las fichas instaladas por metadatos y latín normalizado. `teacherDocx.nationalPau`, `teacherDocx.pauCv` y la variante de plantilla TXT identifican contratos de datos docentes distintos. Los importadores y sus reglas de reconocimiento continúan en los módulos de PDF y almacenamiento existentes. [`pau-cv-seed.js`](../scripts/pau-cv-seed.js) · [`pau-national-storage.js`](../scripts/pau-national-storage.js)

La aplicación guarda los corpus y las ediciones en IndexedDB. Usa almacenamiento local para preferencias, revisiones y plantillas, además de los almacenes propios de los motores y el historial de usos. Dropbox sincroniza el espacio editorial y los usos con detección de conflictos, referencia común y copias de recuperación. Las copias integrales v2 tienen un límite de 128 MiB. El importador verifica su huella, muestra una vista previa y protege el estado previo antes de una sustitución explícita. Siguen existiendo rutas para copias históricas de Cuaderno y archivos individuales de cuadernos y exámenes. Las copias parciales v1 tienen alcance completo, filtrado o seleccionado. Las de banco transportan fichas, ascendencia, decisiones y hashes del latín. [`backup-store.js`](../app/backup-store.js) · [`copias-parciales.md`](copias-parciales.md)

**Límite comprobado con el archivo real.** Hay 336 claves distintas de latín normalizado para 346 fichas. Al simular `mergeBank` contra un corpus vacío, el importador parcial vigente propuso 307 altas y detectó 39 coincidencias de pasaje exactas o solapadas. La operación completa queda bloqueada por esos conflictos y conserva el corpus destino. La lectura y validación del archivo por el formato sí son compatibles. Para admitir un traslado fiel de una copia parcial que ya contiene duplicados se necesita decidir qué hacer con ediciones y variantes intencionadas. Esta fase conserva la regla existente de fusiones.

## Rediseño entregado

| Apartado | Flujo |
| --- | --- |
| Banco general | Consulta de todo el catálogo y filtros previos, incluidas las opciones de solo Selectividad y excluirla. Conserva atajos para pegar y consultar la biblioteca. |
| Selectividad | Listado propio sobre el mismo corpus. Orden por año ascendente o descendente, comunidad o autor. Búsqueda por título, latín, autor, obra o referencia y filtros combinables por comunidad, año, convocatoria, modelo, autor y gramática. |
| Importación y administración | Word y TXT, plantilla TXT, los dos importadores PDF, auditoría de duplicados, estado de Selectividad y acceso al diálogo común de copias JSON. |

Las tarjetas muestran año y comunidad aunque falten datos, además de convocatoria, modelo, opción o serie cuando constan. El archivo desplegable y el selector muestran cuántas fichas hay por comunidad antes de aplicar filtros. El contador de resultados refleja la selección activa. Se incluyen Ceuta, Melilla y las procedencias sin indicar. Al cerrar el lector, editor o etiquetador se recuperan los filtros y la posición del listado mientras el contenido permita ese desplazamiento. Las fichas pueden salir del resultado si se edita el campo filtrado. El filtro se conserva. La paginación y la ordenación se guardan en memoria por apartado durante la sesión de la página.

**Vistas.** Las tarjetas mantienen contexto, marcas de dificultad, lectura, etiquetado y progreso. El archivo por comunidades ofrece una entrada por territorio, con censo y acceso a sus resultados en tarjetas. Una futura tabla compacta puede compartir consulta, orden, selección por ID, recuentos y editor. En escritorio e iPad caben columnas de año, comunidad, convocatoria, modelo, autor y título. En iPhone conviene priorizar título y procedencia con el resto visible en una segunda línea o en la ficha. Usar los mismos resultados evita divergencias en navegación y exportación. Queda por aprobar qué columnas merecen una vista adicional y si conviene recordar la vista entre recargas.

## Propuesta para el creador trimestral

### Modelo versionado y reglas de admisión

Una programación contendría `schemaVersion`, `catalogVersion`, curso y trimestres ordenados. Cada trimestre llevaría `backgroundTagIds`, política de herencia, `excludedTagIds` y `blocks`. Un bloque tendría ID estable, título editable, `count`, `requiredTagIds` y tipo introducción o repaso. El orden de los bloques se deriva del array. Un movimiento conserva el ID del bloque y actualiza los intervalos en origen y destino. El trimestre puede optar por usar como fondo las etiquetas enseñadas antes. El fondo heredado se puede desactivar. El sistema debe detectar las intersecciones semánticas entre fondo, exclusiones y progresión que otorguen papeles incompatibles al mismo contenido. La configuración léxica vive en un objeto independiente, con referencia a las configuraciones existentes del editor.

Para cada plaza del bloque se evalúan las siguientes condiciones sobre hechos gramaticales, según una política de evidencia aprobada.

1. El texto satisface **todos** los requisitos de ese bloque. En repaso puede haber requisitos simultáneos de contenidos ya introducidos o una lista vacía definida por el docente.
2. Se descartan contenidos excluidos durante todo el trimestre. También se descartan los de primera introducción en bloques posteriores. Los anteriores pueden reaparecer. Una aparición de repaso de un contenido ya introducido no genera una nueva prohibición.
3. Las etiquetas de fondo están permitidas desde el principio. Se puntúa su diversidad y reparto sin cuotas. Las etiquetas sin papel asignado quedan permitidas salvo que una regla explícita de catálogo determine que pertenecen a una exclusión o a una introducción posterior.
4. Las reglas semánticas compiladas para cada etiqueta deben distinguir coincidencia exacta, pertenencia a un grupo y equivalencias aprobadas. Un padre general y un descendiente excluido pueden solaparse sin hacer inviable un bloque si hay otros descendientes elegibles. Una obligación cuya interpretación entera esté prohibida es una contradicción.

En el ejemplo de cuatro bloques los intervalos se calculan como 1–3, 4–6, 7–10 y 11–14. Una ficha con relativo y ablativo absoluto queda excluida de los dos primeros bloques aun cuando cumpla sus requisitos. El sistema debe distinguir ausencia comprobada, falta de revisión y detección dudosa. Con política estricta, un dato desconocido para una construcción obligatoria, excluida o futura impide garantizar elegibilidad y se informa como tal. La política de evidencia debe quedar registrada en cada plan generado.

### Resolución global

- Indexar etiquetas y evidencias por ficha y versión del catálogo. Construir el conjunto de candidatos admisibles para todos los bloques y computar un resumen de descartes por regla, incluidas las evaluaciones inciertas.
- Resolver primero la viabilidad mediante flujo máximo o emparejamiento bipartito capacitado entre fichas y bloques. Cada ficha se usa una vez en el ámbito aprobado. El coste de dificultad, uso previo y preferencias puede añadirse con flujo de coste mínimo cuando es aditivo. Comparar el resultado con un fixture donde la elección voraz consume el único candidato de otro bloque.
- Si los solapamientos de pasaje son una relación no transitiva, representarlos como incompatibilidades por pares. Para un reparto exacto del fondo que dependa de lo ya elegido, usar variables auxiliares. Probar en un worker local un solver de restricciones o un modelo entero con una variable binaria por pareja ficha–bloque, y medirlo con el tamaño del corpus actual antes de comprometer una biblioteca. Conservar un orden determinista para desempates. Un límite de tiempo debe informar que el cálculo quedó inconcluso y distinguirlo de una inviabilidad demostrada.
- Si faltan candidatos, mostrar simultáneamente plazas por bloque, candidatos individuales y cuellos de botella compartidos. Cuando sea posible, explicar un conjunto de bloques cuya demanda total supera los candidatos distintos que pueden atenderla. Mostrar posibles cambios como decisiones explícitas de la programación, que se vuelven a validar. El generador solo aplica una solución válida.
- En la revisión emitir cobertura por posición y bloque, distribución de fondo, recuentos de evidencia, exclusiones comprobadas, cambios desde la previsualización y motivo de los avisos. Guardar las referencias y la huella de la entrada resuelta. Validar de nuevo el plan antes de crear las apariciones, con revisión de los datos si han cambiado durante la sesión.
- Un bloqueo fija la asignación de una plaza. Una sustitución mantiene fijas todas las demás y filtra con las mismas reglas, incluidas las incompatibilidades, el ámbito de uso y la revisión de la ficha. Si no hay alternativa, muestra el motivo. Hay que validar cualquier reordenación en la vista final conforme a las restricciones de las dos posiciones implicadas.

### Asistente editable de cinco pasos

| Paso | Contenido y acciones |
| --- | --- |
| 1. Configuración general | Curso, título, trimestres, filtros de banco, fuente del borrador o plantilla y ámbito de repetición. |
| 2. Fondo y exclusiones | Catálogo jerárquico buscable, categorías plegables, etiquetas heredadas marcadas y conflictos por etiqueta o grupo. |
| 3. Programación secuencial | Catálogo y programación en paneles paralelos en ordenador e iPad. En iPhone, selector de catálogo y programación en una columna. Tarjetas compactas, arrastre con ratón y táctil, flechas y selector de posición. Cambio de trimestre con confirmación solamente si hay conflicto que exige una decisión. Recuento e intervalos actualizados, vista anual y resumen por trimestre. |
| 4. Configuración léxica | Opciones y repertorios existentes, independientes de la gramática, con sus vistas previas y ajustes. |
| 5. Revisión y generación | Contradicciones, viabilidad global, detalle de la distribución, bloqueos, sustitución individual y creación transaccional del cuaderno. |

Guardar borradores con ID y revisión en IndexedDB, recuperación tras recarga y copia defensiva antes de migrar. Mantener las plantillas como programaciones reutilizables, vinculadas a su versión de catálogo y sin pasajes asignados. Los cuadernos generados conservan las apariciones editoriales actuales. Su relación con el plan puede añadirse mediante una referencia opcional o un registro lateral versionado. Mantener la lectura de plantillas y cuadernos antiguos con sus validadores actuales. Una plantilla trimestral v1 puede abrirse como programación histórica. La traducción a obligaciones y exclusiones exige revisión docente porque la semántica antigua era preferencial. Incorporar borradores y plantillas nuevas a la copia parcial de plantillas y a las copias integrales mediante versiones explícitas. [`curriculum-templates.js`](../app/curriculum-templates.js) · [`edition-model.ts`](../vendor/cuaderno/src/core/edition-model.ts)

## Contrato propuesto para el intercambio filológico

| Entidad | Campos y significado |
| --- | --- |
| Catálogo | `catalogVersion`, definiciones por `id` estable y opaco, etiqueta preferida, alias, definición, ejemplos, eje morfológico o sintáctico, rasgos, estado e historial. Mantener IDs ya publicados cuando conservan significado. Los cambios que dividan o fusionen conceptos llevan un mapa de correspondencia versionado. |
| Relación | Tipo explícito y origen/destino, con validación de ciclos. Usar jerarquía conceptual cuando el hijo satisfaga realmente al padre. Usar agrupaciones no jerárquicas para infectum/perfectum, voz, modo y tiempo. Modelar las subordinadas como construcciones sintácticas con rasgos acordados. Relacionar una construcción con indicios morfológicos usando un tipo de relación distinto de la equivalencia. |
| Afirmación | `textId`, `latinSha256`, `tagId`, `catalogVersion`, `status` (`automatic`, `verified`, `uncertain`), proveedor, versión de reglas o revisor, fecha y evidencias. Permitir ámbito de ficha u ocurrencia. Registrar rechazos y correcciones como decisiones con historial. Las confirmaciones docentes tienen precedencia sobre cualquier proveedor automático. |
| Evidencia | `[start,end)` en unidades UTF-16 del latín exacto, `quote`, tipo de evidencia, lectura y alternativas opcionales. En una construcción discontinua se admiten varios intervalos con roles. `quote` debe coincidir con la subcadena original. Un cambio del latín requiere validar o revisar los anclajes. La aplicación conserva la evidencia previa en el historial hasta resolver el traslado. |
| Paquete | Sobre versionado con catálogo y copia de referencia protegidos por el mecanismo actual de huella de integridad, IDs de fichas, latín y SHA-256, afirmaciones de partida y propuestas en una zona editable. Cada propuesta referencia versión de catálogo, ID, huella base y evidencia o ámbito de ficha. Una propuesta externa arranca como automática o dudosa. Una acción docente explícita puede verificarla o rechazarla. |

El intercambio actual v1 permite editar `proposals[].tagIds` de `tag-exchange`. Contrasta el latín, etiquetas y revisión local con la partida y mantiene las etiquetas propias salvo autorización. El futuro formato admitiría operaciones explícitas de adición y propuesta de retirada con motivo y evidencias. El importador debería rechazar IDs fuera del catálogo de partida, huellas desactualizadas, intervalos incorrectos y cambios de afirmaciones verificadas sin confirmación. Mostrar diferencias por ficha y aplicar solo la selección docente. Las propuestas se validan antes de escribir y una discrepancia concurrente devuelve la ficha a revisión. [`partial-backup.js`](../app/partial-backup.js) · [`copias-parciales.md`](copias-parciales.md)

### Ejemplo de propuesta con evidencia

Sobre el pasaje sintético `Urbe capta, milites discesserunt.`, una propuesta tendría esta forma. Se usa un identificador gramatical que ya existe.

```json
{
  "operation": "propose-add",
  "textId": "doc.ejemplo",
  "latinSha256": "e0603c578ba5590f25a8f7ff01f8d886e6c0d5451f73d2d9aa65de30d0e507a4",
  "catalogVersion": "pendiente-de-aprobacion",
  "tagId": "gram.ablativo.absoluto",
  "status": "uncertain",
  "provider": "revision-externa",
  "evidence": [{ "start": 0, "end": 10, "quote": "Urbe capta", "type": "syntax" }]
}
```

### Migración propuesta

Mantener `tagIds` legados y su lectura durante la transición para que los cuadernos y las copias anteriores sigan siendo utilizables. Proyectar automáticamente las definiciones con equivalencia inequívoca. Los IDs generales y de significado cambiado se conservan con su contexto histórico. Las divisiones y correspondencias inciertas se presentan para revisión. Derivar las etiquetas de compatibilidad del mismo conjunto de afirmaciones cuando proceda y comprobar la ida y vuelta. Los adaptadores para copias v1 no deben inventar evidencias ni el estado manual cuando la procedencia se desconoce. El catálogo definitivo, sus IDs nuevos y cualquier reetiquetado quedan fuera de esta fase.

## Decisiones que requieren aprobación docente

1. Catálogo definitivo, criterios de equivalencia jerárquica y definiciones de subordinación, participio e infinitivo. Acordar si el relativo de enlace satisface el requisito de oración de relativo y cómo interpretar agrupaciones históricas sin forma específica.
2. Qué evidencia cuenta para confirmar una presencia o una ausencia a efectos de requisitos y exclusiones, y cómo tratar ambigüedad, revisión pendiente y reanclajes sin confirmar.
3. Cómo heredar fondo entre trimestres, alcance de las exclusiones, relación entre repaso y primera introducción, y qué combinaciones requieren revisión explícita.
4. En qué ámbito evitar repeticiones exactas o parciales, cuánto pesan dificultad, variedad, fondo y usos previos, y si un plan anual debe resolver los tres trimestres juntos por defecto.
5. Conversión de plantillas v1, puntos de guardado de borradores y cómo presentar restricciones incumplibles o datos sin verificar.
6. Política para recuperar copias parciales con variantes intencionadas y tratamiento de datos PAU ausentes o contradictorios. La tabla compacta requiere acordar sus columnas y su comportamiento en iPhone.

## Informe de pruebas

### Compilación y pruebas unitarias

Compilación integrada y comprobación de tipos correctas. Pasaron las 83 pruebas unitarias de la aplicación y las 311 pruebas del motor Cuaderno. Los casos nuevos verifican la clasificación por los dos formatos PAU, el orden cronológico, las reservas, los datos incompletos y la prioridad de campos estructurados cuando hay contradicciones.

### Integración

Pasaron las 19 pruebas de integración ejecutadas en Node, incluidas las de PDF nacional, copia de cuadernos, variantes y reconciliación de Dropbox. Dos casos opcionales que dependen de directorios externos de PDF quedaron omitidos. También pasó el caso de selección táctil de Cuaderno y la comprobación directa de Collatinus (42 tokens y 28 propuestas), junto con la lectura y comprobación de integridad de la copia real. Las cuentas de Dropbox y los dispositivos físicos quedan fuera de la validación local.

### Navegadores

La pasada completa de WebKit en escritorio, iPad e iPhone emulados terminó con 217 casos aprobados al primer intento y 3 aprobados al repetirlos. Los tres tiempos de espera ocurrieron en dos cargas iniciales de página y en un cierre de contexto de navegador. Se omitieron dos casos por diseño de la suite, ya que la exportación PDF equivalente se verifica en escritorio. En la compilación final, después de corregir el ajuste de línea de los metadatos y la edición concurrente de «Hecho», pasaron 21 casos dirigidos en WebKit y los 3 casos nuevos en Chromium de escritorio.

Las regresiones nuevas cubren cambio de apartado, filtros combinados, recuentos con comunidades vacías, convocatoria y modelo, fichas antiguas o incompletas, ajuste de texto en pantalla estrecha, temas claro, oscuro y OLED, paginación, guardado, navegación y recuperación del desplazamiento. También comprueban la protección del latín legado y del progreso modificado en otra sesión. Las comprobaciones de compatibilidad usan los importadores Word, TXT y PDF existentes, Cuadernos, Examinator, copias, sincronización simulada y PWA sin conexión.
