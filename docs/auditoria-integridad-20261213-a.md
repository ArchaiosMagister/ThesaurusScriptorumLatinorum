# Auditoría de integridad — paquete A · 13/12/2026

Base: `d76eeb17ba22d57e0651bdc41f120da208ddc48a`. No se modifica la fuente canónica PAU ni los motores incorporados.

## Tanda 1 — Examinator

- Se comprueba la correspondencia exacta de cada token con su texto, el orden sin solapamientos, la pertenencia de la identidad elegida a sus candidatos y la proyección visual de ligaduras. Se rechazan índices repetidos dentro de un mismo subrayado. Se conserva la compatibilidad con referencias Dropbox reducidas, análisis anteriores durante la escritura, y tokens proyectados por una edición contextual pendiente. Las cantidades de los paradigmas pueden desaparecer solo en el par que se liga. No se restringe la descripción morfológica a las cadenas de los candidatos porque el etiquetador contextual puede suministrar otra descripción. No se endurecen los límites de formato antiguos, que ya cuentan con valores de seguridad en el renderizador.
- Pruebas: 6 casos ejecutados en aislamiento usando las funciones reales y las pruebas de examen. La clonación local está bloqueada por DNS; no se ha ejecutado la compilación ni la matriz real de navegadores.

## Tanda 2 — Identidad documental PAU

- La importación nacional comparte la identidad documental de convocatoria con la agrupación posterior. Se conservan diferencias de puntuación, ligaduras, mayúsculas y cantidades; solo NFC y espacios se normalizan. Metadatos de convocatoria incompletos no acreditan identidad. La identidad del PDF exacto y del candidato original se mantiene. No hay deduplicación retrospectiva ni migración.
- Dos pruebas focalizadas ejecutadas en aislamiento: identidad estricta y alta de variantes. La segunda utiliza una implementación simulada de huella únicamente para distinguir PDFs sintéticos; se incorpora al archivo de pruebas Node para ejecutar con SHA-256 real en CI.

### Corrección de la regresión del catálogo histórico

CI detectó dos fallos en `pau-national-seed.test.mjs`: el catálogo necesita identificar modelos y fichas antiguas sin opción explícita. Se conserva exactamente la función histórica `nationalExamTextIdentity` para la instalación/reconciliación previa. La nueva `nationalDocumentaryKey` se usa exclusivamente para acreditar duplicados documentales durante la importación y la agrupación. No se modifican las pruebas preexistentes ni sus umbrales.

## Tanda 3 — Descarga de emergencia independiente

- Se añade una descarga JSON explícitamente no restaurable a Copias de seguridad. No llama al guardado previo del editor ni a la validación integral; lee los valores locales ya persistidos. No cambia la copia normal ni las reglas de sincronización.
- Conserva las preferencias autorizadas (incluidos originales brutos dañados y retiradas pendientes), las colecciones físicas de los almacenes habituales, ambas mitades PAU incluso si sus revisiones no coinciden, los originales docentes conservados y los puntos de control/diarios de sincronización y de borrador. No incluye credenciales Dropbox, otros datos del origen ni copias históricas ya descargables.
- Abre las bases existentes sin actualizar esquema; aborta la creación de bases ausentes. Lee cada colección por separado en modo readonly. Registra las incidencias y continúa con las demás. No garantiza una instantánea atómica entre bases ni la recuperación de valores no representables como JSON; no se presenta como copia validada. No descarga ediciones que aún solo existan en memoria.
- Se incorporan cinco pruebas focalizadas para conservación de originales, fallo parcial, exclusión de credenciales, apertura bloqueada/ausente y lectura física. Las cinco pasan en ejecución aislada con dobles de IndexedDB; pendientes de CI nativo y comprobación real en navegador. Se añade asimismo una prueba Playwright de extremo a extremo: registro dañado, bloqueo de copia normal, descarga de emergencia, exclusión de credenciales, conservación de retirada y original anterior y rechazo de importación automática.

## Tanda 4 — Parches obligatorios de integración

- Los parches de importación, archivo e historial de Examinator, biblioteca, repertorios, filtros léxicos y propuestas de evolución fonética fallan explícitamente cuando desaparece o se duplica un anclaje. Se elimina una comprobación anterior que solo detectaba que no hubiese cambiado absolutamente nada, insuficiente para detectar un parche omitido.
- Se comprueba también la reescritura de rutas de la política PAU compartida. La revisión de caché del Examinator integrado incorpora ahora el archivo de arranque final, incluidos todos sus validadores y guardas, no la versión intermedia.
- Equivalencia comprobada ejecutando los cinco bloques de transformación antes/después sobre los archivos reales de los motores incorporados: salida idéntica byte a byte para start, lists, library, lexico-filtros y propose. No se modifican los motores ni su comportamiento. Compilación y pruebas de actualización completas pendientes de CI.

## Tanda 5 — Originales de recuperación dentro de la copia integral

- Se incluye el almacén de originales docentes/borradores dañados conservados tras reparaciones verificadas. No se interpreta el contenido bruto ni se instala como registro activo. Se valida exclusivamente identidad, origen admitido, fecha y tipo del original.
- La recuperación es acumulativa, sin eliminar originales locales aunque se restaure una copia integral anterior. Las colisiones con el mismo UUID y contenido distinto se rechazan. El almacén solo se serializa cuando contiene originales, para preservar la huella de las copias anteriores en instalaciones que no tienen este archivo. Las copias históricas sin esta colección siguen siendo aceptadas. Las versiones antiguas de Scrinium no reconocerán la colección adicional si está presente; deben actualizarse antes de recuperar una copia nueva con originales.
- Se incorporan dos pruebas focalizadas y una prueba de navegador con recuperación exacta de una copia de otro dispositivo y de una versión anterior. Las dos pruebas focalizadas superadas en ejecución aislada; la prueba de navegador queda pendiente de CI. Los originales nunca vuelven automáticamente a registros activos. Las marcas de retirada y los diarios de Dropbox continúan en la descarga de emergencia; requieren una política independiente de reconciliación.

## Pendientes

- Confirmar todos los checks de la PR antes de publicar; reproducir apertura real A/B, edición pendiente, copias históricas y exportación con ligaduras.
- Unificar la política PAU con precaución: la clasificación física de IndexedDB forma parte de una representación existente. Cambiarla sin migración puede invalidar registros anteriores; no tocarla hasta diseñar compatibilidad de lectura y pruebas.
- Cobertura restante de la copia integral: restauración segura de marcas de retirada y diarios de sincronización, segunda revisión de otros parches de integración, seguridad y rendimiento.
- Reservar las migraciones de almacenamiento y el diario transaccional general para una fase separada.
