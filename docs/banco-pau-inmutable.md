# Banco PAU y usos directos

Primera fase: navegación a Examinator y Cuadernos y lectura del PAU sin editor de ficha ni etiquetado. No certifica aún la inmutabilidad: falta separar las fuentes de IndexedDB/Dropbox, proteger las importaciones y eliminar modelos de forma compatible con cuadernos históricos. El estado docente Hecho sigue operativo hasta su migración a una capa separada.

## Inventario de modelos orientativos del catálogo nacional

- Aragón 2027 (`aragon-2027-modelo`): 1 pasajes.
- Canarias 2027 (`canarias-2027-modelo`): 2 pasajes.
- Castilla-La Mancha 2027 (`castilla-la-mancha-2027-modelo`): 2 pasajes.
- Extremadura 2027 (`extremadura-2027-modelo`): 1 pasajes.
- Galicia 2027 (`galicia-2027-modelo`): 1 pasajes.
- Comunidad de Madrid 2027 (`madrid-2027-modelo`): 2 pasajes.
- Aragón 2025 (`aragon-2025-modelo`): 1 pasajes.

No se eliminan aún registros almacenados hasta verificar referencias históricas y restauraciones. Las reservas CV requieren prueba de utilización efectiva.

## Segunda fase

El artefacto distribuido excluye modelos orientativos; la fuente de auditoría conserva los diez pasajes. Migración nacional v2 retira modelos sin dependencias históricas; los vinculados se conservan para lectura histórica, no se ofrecen para nuevos materiales. Se bloquea su importación nacional, y el borrado masivo de PAU. Pendientes: protección de escrituras de restauración/sincronización, separación de Hecho y corpus, validación de reservas CV y adaptación íntegra de E2E.

## Tercera fase

Se protege el intercambio de etiquetas y se impide que Dropbox sobrescriba o elimine una ficha PAU local. Es una protección transitoria y deliberadamente conservadora: una copia antigua incompatible puede bloquear la sincronización hasta que se complete la separación de datos. No equivale a la separación del corpus oficial. Se hace accesible el selector de cuadernos.

## Cuarta fase

El estado Hecho se conserva como preferencia docente independiente con migración no destructiva del campo legado, y se sincroniza como colección propia con reconciliación por ID. Los textos no se reescriben al marcar/desmarcar. La proyección de Dropbox omite el campo legado y preserva los estados explícitos. Falta aún excluir completamente las fuentes oficiales de la carga sincronizada y certificar restauración integral.

## Quinta fase

Dropbox proyecta únicamente las fichas personales/importadas y las dependencias históricas necesarias. Los registros de fábrica sin dependencias no se envían, sus etiquetas exclusivamente documentales y versiones de seed tampoco, y se rehidratan desde la instalación local al aplicar cambios. Las fuentes PAU importadas, sin equivalente de fábrica, conservan protección frente a sobrescritura. Una versión histórica distinta se rechaza antes de cambiar el cuaderno. La autoridad de los registros instalados aún requiere reparación canónica de ediciones anteriores y adaptación de restauraciones integrales; la proyección no implica todavía almacenamiento físico separado.

## Sexta fase

Las restauraciones integrales verifican la huella de la copia original y aplican un destino protegido que rehidrata el corpus oficial instalado y conserva fuentes PAU importadas ausentes. Los conflictos históricos o alteraciones de importaciones siguen bloqueados. La verificación posterior compara la huella del destino efectivo, no la huella del documento original si la protección cambia su contenido. Se actualiza la regresión de bajas antiguas y el paquete PWA de pruebas.

## Séptima fase

Ambos cargadores comprueban los registros documentales de fábrica contra el catálogo distribuido, incluso en instalaciones ya actualizadas. Las bajas se reconstruyen, las modificaciones anteriores se reparan y se guarda una copia integral de recuperación antes de modificar una ficha existente. Los cuadernos históricos vinculados conservan una revisión exacta. La marca docente legada se mantiene hasta su lectura por el registro independiente. La deduplicación de antiguas importaciones con identificadores distintos y la separación física de IndexedDB siguen pendientes; no se elimina información docente de forma automática.

## Octava fase: protección previa a la migración

La condición de copia de recuperación compara las fichas PAU realmente almacenadas antes de preparar el catálogo con las de la candidata final. Cubre modificaciones de etiquetas y retiradas de modelos incluso si falta el marcador de versión anterior. Las altas puramente aditivas no requieren copia adicional. Se incorpora una regresión unitaria; la certificación integral sigue pendiente.

## Novena fase: separación física y prevención de nuevas duplicidades

La versión 2 de las dos bases IndexedDB integradas incorpora el almacén `pau-sources`. La actualización mueve las fichas PAU (incluidas las importadas) dentro de la misma transacción de cambio de versión, conserva orden e identificadores y verifica la reconstrucción exacta antes de confirmar. Las capas de edición y copia siguen recibiendo el formato lógico CorpusV1; no se cambia el formato portátil ni se toca el motor vendorizado. Se integra el nuevo recurso en el paquete offline y se añade una prueba WebKit de migración, escritura y reversión. No se purgan duplicados históricos en esta fase. El importador nacional compara también importaciones existentes y las altas del mismo lote cuando hay identidad documental completa; las coincidencias dudosas se conservan. Se requieren las validaciones completas antes de autorizar publicación.

La prueba de migración se incluye en el grupo PAU nacional, que se ejecuta en escritorio, iPad e iPhone. La lectura de claves usa directamente el almacén personal y evita duplicar la lectura del contenido oficial; la lectura de valores verifica ambas partes.

La auditoría de textos repetidos ofrece «Consultar ficha» para fuentes PAU y abre el lector de solo lectura, con sus usos directos. Las fichas propias mantienen el editor. Una regresión comprueba que no se ofrece editar PAU desde la auditoría y que se conserva su filtro al volver.

## Décima fase: depuración lógica de duplicados históricos

Se agrupan exclusivamente fuentes PAU con identidad documental suficiente y texto latino coincidente (NFC y espacios; sin eliminar puntuación ni variantes ortográficas). En CV se distingue la reserva y se exige la identidad de convocatoria/opción; en el corpus nacional se exige convocatoria, comunidad, año, opción y coincidencia de serie. La ficha de fábrica tiene prioridad; si no existe, se elige de manera determinista la más antigua. No se elimina ninguna ficha, ni se cambian identificadores, anotaciones, etiquetas ratificadas, referencias de cuadernos o exámenes ni el formato de copia/Dropbox. Las importaciones anteriores se consultan desde el lector principal y la auditoría sigue viendo todos los originales. Las listas de selección para nuevos materiales y sus contadores usan representantes únicos. Los estados docentes anteriores permanecen intactos; se considera hecho un grupo si alguno de sus miembros está hecho y una nueva acción explícita se aplica a todos. Los vínculos antiguos se reconocen también cuando se consulta el representante. Los casos con metadatos insuficientes o variantes textuales se conservan separados. No es una purga física de duplicados: es una agrupación reversible que protege el material del docente.

El selector «Añadir textos → Texto del banco» de Cuadernos utiliza también la proyección única, permite localizar el representante por los títulos de importaciones anteriores y reconoce como ya incorporados todos los identificadores equivalentes. Antes de guardar una selección se relee el corpus y se comprueba que las fichas sigan activas. La regresión incluye un cuaderno histórico ligado a una copia anterior y comprueba su consulta desde la ficha principal.

## Cierre: reservas CV y restauración integral

Decisión docente del 2 de diciembre de 2026: conservar los cuatro pasajes de junio y julio de 2025 de reserva en la Comunidad Valenciana, por la convocatoria adicional para afectados por la DANA. No son modelos orientativos. Se mantiene la identidad diferenciada de reserva, sin alterar los textos ni el etiquetado.

La restauración integral ya no emplea la proyección reductora de Dropbox. Conserva los originales de fábrica de copias antiguas incluso si el dispositivo aún no tiene el catálogo instalado; si existe una fuente instalada, las modificaciones anteriores se conservan como revisión histórica y los cuadernos afectados mantienen su referencia exacta. La reparación canónica conserva también revisiones modificadas sin cuaderno asociado. Los estados docentes locales de IDs ausentes de la copia se conservan, salvo que la copia contenga un estado explícito. Se incorporan regresiones específicas; Dropbox mantiene su política independiente y conservadora.

### Regresiones detectadas en la validación 198

La navegación consecutiva del etiquetador capturaba la proyección inicial del banco y podía reabrir fichas con etiquetas obsoletas tras guardar. La búsqueda de candidatos de navegación se hace ahora sobre la proyección vigente. La prueba de agrupación usaba incorrectamente el primer argumento de Locator.evaluate como identificador (es el elemento DOM); se corrige la firma y se verifica mediante espera de persistencia, incluida la referencia al cuaderno histórico. No se suprimen pruebas ni se relajan las comprobaciones.
