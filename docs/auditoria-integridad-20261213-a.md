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

## Tanda 6 — Clasificación documental PAU compartida

- Centralizada la identificación documental (`isPauSource` e `isOfficialPauSource`) en la política compartida. Los filtros y metadatos de presentación, progreso docente, agrupación/auditoría, protección de restauraciones y comprobación de recuperación canónica usan el mismo criterio. Un modelo conserva su procedencia documental, pero no se trata como examen oficial disponible. Los testigos históricos sin fecha, convocatoria o comunidad no reciben datos inventados.
- El prefijo de fábrica y los indicadores históricos de importación/procedencia se reconocen de modo uniforme. La distribución mediante Dropbox sigue distinguiendo las fuentes de fábrica acreditadas por su diario, de las importaciones personales.
- No se cambia el reparto físico v2 de IndexedDB: el clasificador anterior se conserva expresamente como regla del esquema persistido. Una migración que lo cambie queda reservada al bloque transaccional posterior.
- Se añade una prueba transversal con fuentes incompletas, modelo histórico y texto propio, incluyendo el round-trip exacto de IndexedDB v2. Prueba superada en ejecución aislada; pendiente de CI completo. La revisión de caché incorpora la política PAU compartida y la reconciliación canónica. No hay modificación de los datos canónicos.

## Tanda 7 — Protección de scripts en la cabecera y recuperación

- Se añade una política CSP en ambas páginas raíz: denegación por defecto, scripts del mismo origen, frames y workers locales, sin objetos ni cambio de base. Se autorizan las conexiones a los dos hosts API de Dropbox, los recursos locales y las imágenes de datos/blob. Las hojas de estilo locales y los estilos en línea siguen admitidos para los ajustes y el teclado virtual.
- El arranque independiente sigue incrustado; su SHA-256 CSP se calcula sobre los bytes efectivos de cada compilación (normalizando CRLF). No se utiliza `unsafe-inline` ni `unsafe-eval` para scripts. Una política ausente, duplicada o ambigua interrumpe la compilación. Se mantienen los módulos incorporados y sus políticas propias.
- Prueba de compilación con verificación de ambas huellas y rechazo de política ausente, y prueba Chromium/WebKit que exige ejecutar el arranque autorizado y bloquear un script y un manejador de eventos no autorizados. Transformación de las dos páginas y normalización de saltos verificadas en aislamiento; Node verificará la huella real y la matriz de navegadores en CI.
- Alcance: defensa adicional para las dos páginas raíz, no aislamiento de los iframes del mismo origen ni protección completa frente a XSS en módulos incorporados o cualquier otra aplicación que comparta origen. GitHub Pages no permite configurar aquí cabeceras HTTP de CSP/frame-ancestors. Se mantienen las credenciales OAuth fuera de las copias.

## Tanda 8 — Inventario y auditoría de dependencias

Revisión de los dos lockfiles versionados:

| Ámbito | Dependencias directas | Tipo |
| --- | --- | --- |
| Scrinium | pdfjs-dist 5.4.624, highs 1.16.0 | Distribuidas en el producto |
| Scrinium | @playwright/test 1.56.1 | Desarrollo y pruebas |
| Cuaderno | @playwright/test 1.56.1, @types/node 22.15.30, @xmldom/xmldom 0.8.15, fake-indexeddb 6.2.8, TypeScript 5.8.3 | Desarrollo y pruebas |

El lockfile raíz contiene también paquetes opcionales de Canvas para plataformas nativas y las dependencias transitivas de Playwright. Examinator no contiene un lockfile npm propio: conserva `lib/html2pdf.bundle.min.js` y `lib/jszip.min.js` en el motor incorporado (el aviso de licencia del primero identifica html2pdf.js 0.14.0 y html2canvas 1.4.1). La revisión de npm **no cubre** esas bibliotecas incrustadas ni certifica sus licencias. Se deben inventariar todas las versiones del bundle y consultar sus avisos antes de sustituirlo; hacerlo en la fase de Codex, con comparación PDF/Word y sellado del motor si cambia.

- Se añade un workflow de auditoría de ambos lockfiles, de solo lectura y sin instalaciones ni `npm audit fix`. Conserva informes JSON, marca fallos de nivel alto/crítico o fallos de la consulta. Se ejecuta al cambiar manifiestos/lockfiles, bajo demanda y semanalmente tras la fusión. No modifica la ruta de despliegue existente ni actualiza versiones automáticamente.
- Estado real de avisos: no se ha consultado aún el registro npm desde este entorno; la API disponible rechaza los endpoints de alertas Dependabot. No se afirma que las dependencias estén libres de vulnerabilidades.
- Protección de `main`: comprobado que el ruleset Default (29135713) está activo, pero solo impide eliminación y non-fast-forward. La compilación de producción exige actualmente el check `verify`, y el flujo de PR exige `integrated`. Se recomienda configurar la rama para exigir PR y ambos checks con resultados satisfactorios antes de fusionar. La integración disponible no tiene acceso a los ajustes de protección (403) y no ofrece herramientas de edición de rulesets. No se han alterado los permisos ni la configuración de GitHub.

## Estabilización de la prueba de copias manuales

- La comparación directa del almacén se ejecuta en una página del mismo origen con un perfil nuevo y sin editores. Antes, el banco del perfil de destino podía escribir durante el arranque y cambiar la versión que se comparaba o acababa de restaurar, fuera de la coordinación que aplica el diálogo de copias. Se mantienen las aserciones de igualdad, anterioridad, sucesión, divergencia, retirada de una ficha y verificación de la huella.
- La repetición de esta prueba pasó en Chromium y WebKit, en escritorio y en el perfil iPad. Los casos separados de restauración desde la interfaz continúan comprobando el diálogo, el arranque posterior y la recuperación de los datos.

## Pendientes

- Confirmar todos los checks de la PR antes de publicar; reproducir apertura real A/B, edición pendiente, copias históricas y exportación con ligaduras.
- Clasificación física PAU: no modificar el esquema IndexedDB v2 sin migración compatible y pruebas; la clasificación documental lógica ya está centralizada.
- Cobertura restante de la copia integral: restauración segura de marcas de retirada y diarios de sincronización, segunda revisión de otros parches de integración y rendimiento. Seguridad restante: resultados de auditoría npm, inventario de las bibliotecas incorporadas y activación de la protección de rama desde una sesión con permiso administrativo.
- Reservar las migraciones de almacenamiento y el diario transaccional general para una fase separada.
