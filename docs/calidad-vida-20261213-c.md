# Paquete C — Calidad de vida · 13/12/2026

Base publicada: `61bcb005dad8f4cacc515b2b3967322a7afee5be` (paquetes A y B). No se modifican corpus, reglas académicas, datos de examen ni esquemas de sincronización.

## C1 — Continuidad de navegación

El banco ya recordaba filtros, sección, vista, paginación y desplazamiento en sessionStorage; se corrige la captura al pasar a otra sección antes de ocultar el iframe y se impide registrar posiciones de un panel oculto. Se conserva el mecanismo existente de búsquedas guardadas. Se mantiene la coordinación de guardado y diálogos de la navegación.

Historial guarda solo filtros, vista, desplegable avanzado, número de registros desplegados, identificadores de lecturas abiertas y posición. La posición usa el registro visible y su desplazamiento relativo, con respaldo de píxeles. Al regresar se restaura inmediatamente la lista anterior y la recarga conserva la posición que tenga el docente en ese momento. Un cambio explícito de filtro inicia una lista nueva. Se vuelven a consultar los datos activos, no se conserva una instantánea del historial. Los IDs de registros se usan únicamente para reconocer la posición y desplegables. No se persisten selecciones de eliminación ni formularios de edición, no se escribe localStorage ni Dropbox. Estado por pestaña (sessionStorage); 1000 registros renderizados al recuperar una sesión y hasta 256 desplegables guardados. Las colecciones y búsquedas docentes permanentes quedan separadas.

Pruebas: normalización de sesión ejecutada aisladamente con las funciones reales; análisis sintáctico de módulos editados. Se añaden casos Playwright para continuidad de Historial con filtros, paginación, lectura abierta, cambio de sección y recarga, y para el retorno del Banco PAU desde Historial. No se ha ejecutado una compilación completa ni navegadores locales; validar en CI antes de publicar.

### Ajuste de las pruebas de navegación

El primer CI supera unitarias, compilación, PWA, WebKit prioritario y las candidatas docentes. En WebKit iPhone falla la localización exacta del selector Vista con `getByLabel` (timeout); se emplea el mismo selector accesible de combobox que ya usa la prueba preexistente de Historial, también para curso y orden. Se conservan todas las aserciones y no se aumenta el tiempo de espera. Las restantes suites del commit anterior se cancelaron al actualizar la rama. Se exige repetir las matrices en la nueva cabecera.

## C2 — Mantenimiento y diagnóstico

Nuevo desplegable dentro del diálogo existente de Copias de seguridad; no añade controles a la cabecera. Consulta revisión del trabajador activo, conexión según el navegador, inventario de la caché de esa revisión, cuota/uso estimados del origen compartido, concesión de persistencia, última copia de recuperación local verificada, última copia integral preparada, estado/última sincronización confirmada de Dropbox y diario local pendiente.

El trabajador devuelve solo recuentos y si la marca de finalización corresponde a las huellas de su revisión; comprueba la presencia de las entradas, no recalcula hashes de todos los archivos. No descarga, repara ni actualiza recursos al consultar. La ausencia de una entrada se presenta como caché parcial incluso si queda una marca de finalización; los trabajadores antiguos o las APIs no disponibles se indican como tales. La estimación de almacenamiento incluye todo el origen (no solo Scrinium). La consulta de copias no crea el almacén si no existía y no revalida sus contenidos completos. No se inicia sincronización ni se modifica un documento.

Se guardan solo dos constancias auxiliares locales (fecha de preparación de una copia integral y fecha de confirmación de sincronización vinculada a la identidad de conexión). No incluyen credenciales, no son parte de copias ni Dropbox, no se usan para autorizar operaciones y no acreditan que una copia se haya guardado externamente o que los datos actuales estén sincronizados. Las constancias comienzan a registrarse con C2, no se inventan fechas anteriores. Los fallos de almacenamiento de las constancias no convierten una operación exitosa en un fallo.

Pruebas: normalización, estado parcial con marca, ausencia de API/worker y constancias; pruebas del trabajador simulado y Chromium/WebKit, incluida la expulsión de una entrada; recorrido integrado del desplegable. Tres pruebas puras superadas en ejecución aislada y sintaxis comprobada. El primer CI confirma el fallo de una aserción del escenario sintético: faltan ambas entradas de portada (la lectura alternativa no recrea la entrada ausente), no una sola. Se corrige el recuento esperado de forma exacta, manteniendo las pruebas de expulsión y de no acceso a red. Pendientes de validación completa en CI.

### Ajuste de validaciones de C2

CI confirma que C1 supera su recorrido de Historial en WebKit iPhone. La prueba de diagnóstico necesita instalar su API de almacenamiento simulada incluso en navegadores que no la ofrecen; se verifica también el estado real no disponible. Para la prueba de expulsión de caché se usa el contexto limpio que emplea el caso preexistente de expulsión en WebKit, en lugar del perfil persistente de la batería de instalación/actualización cuyo CacheStorage puede resultar ilegible en el runner. Se mantienen los recuentos exactos, la marca de descarga y se exige además que la expulsión haya ocurrido.

## C3 — Perfiles de formato de Examinator

Desplegable en Ajustes del editor. Permite guardar, aplicar, actualizar (incluido el nombre) y retirar perfiles con confirmación. Solo se guardan siete propiedades del formato del documento: fuente, tamaño, multiplicador histórico y puntos exactos de interlineado, separación de vocabulario (null automática o puntos, incluido cero), espacio de preguntas y apartados de pregunta 4. No se toca la apariencia, el tipo de documento, el contenido ni los ajustes globales por defecto de futuros documentos al aplicar. Se usa el guardado del borrador existente y una única actualización de vista previa; no se llama a análisis ni regeneraciones.

Los perfiles son registros docentes independientes `format`, con identificador propio, título y fecha de actualización. Se validan estrictamente y usan el bloqueo de espacio de trabajo, la comprobación de revisión y las marcas de baja existentes. Las copias integrales y Dropbox los incluyen mediante el protocolo docente actual. La ausencia de perfiles en una copia histórica no elimina los locales; una baja conocida sí prevalece. Un cliente antiguo no reconoce el nuevo tipo de registro: actualizar todos los dispositivos antes de sincronizar una vez creados perfiles. Sin migración de esquema IndexedDB ni cambios del motor vendorizado. No se guarda ningún perfil automáticamente. Sin Web Locks, las escrituras reutilizan la cola de la portada que coordina copias y sincronización; la edición del registro sigue comprobando la revisión seleccionada.

Se añaden pruebas unitarias de formato, aislamiento del contenido, integración con los registros docentes y reconciliación de Dropbox; recorrido de creación, aplicación, recarga y eliminación con dos textos y vocabulario manual. Se añade una regresión específica que verifica exportación/lectura de copia integral, proyección real de Dropbox, conservación ante restauración histórica y protección de la retirada frente a una copia anterior. Dos pruebas focalizadas del modelo y registros docentes superadas en aislamiento; se comprobó la transformación y sintaxis del arranque nativo. Se mantiene la validación en CI como requisito de publicación.

### Ajuste de validaciones de C3

El commit `b3699e53` supera unitarias, compilación, PWA (Chromium/WebKit) y WebKit prioritario. La batería WebKit iPhone detecta un fallo de la nueva prueba de perfiles: `locator.evaluate` recibe primero el elemento y después los parámetros, no directamente el array de propiedades. Se corrigen todas las llamadas de esa prueba que pasan parámetros; no se modifican las aserciones. La misma batería confirma el recorrido de diagnóstico, navegación y restauración histórica.

## C4 — Colecciones personales del banco

Se incorpora un filtro Colección dentro de Características del texto y el acceso Gestionar colecciones. Desde el menú de cada ficha se abre el mismo gestor en contexto para crear una colección con esa ficha, añadirla o retirarla de una colección existente. Se puede renombrar o eliminar la colección sin tocar ningún texto. Una colección guarda solo título, fecha e identificadores exactos de fichas; no copia latín, etiquetas ni metadatos. Si hay un representante PAU agrupado, se consultan exclusivamente los alias documentales ya reconocidos por el banco. Un pasaje de texto idéntico con identidad distinta no se incorpora automáticamente. No se eliminan referencias temporalmente no disponibles; se indica su número. Límite por colección: 4096 referencias.

El filtro se combina con los anteriores, se conserva en sesión y puede formar parte de una búsqueda guardada. Si la colección desaparece, el filtro no se amplía silenciosamente a todo el banco: devuelve cero resultados y permite quitarlo con la ficha de filtro. Las búsquedas sin colección no incorporan el nuevo campo al guardarse. La lectura tolera registros de colección dañados sin modificar sus originales.

Las colecciones se integran como registros docentes `collection` independientes, usando la misma validación, bloqueo, revisión y bajas que los perfiles de formato. Se incluyen en copias integrales y Dropbox; una copia anterior no elimina una colección nueva por ausencia y una baja conocida impide su reaparición. También se exige actualizar todos los dispositivos antes de sincronizar una vez creadas colecciones. Las escrituras del gestor se limitan a un registro cada vez. Al cambiar una colección activa, se recupera la posición después de reconstruir los resultados, incluso si el gestor todavía está abierto; al regresar al banco sin cambios no se reconstruye la lista por este motivo.

Se añaden pruebas unitarias de identidad, alias, referencias ausentes, registro dañado, búsqueda y reconciliación; pruebas de interfaz de creación, filtrado combinado con el banco, recarga, alta/baja de miembros, renombrado y eliminación, comprobando la ficha PAU original. Se amplía la prueba de copia histórica del perfil de formato para incluir colecciones. Cuatro pruebas focalizadas superadas en ejecución aislada; sintaxis comprobada. No se cambia el corpus firmado ni se activa ningún contenido académico. Falta la validación completa en CI.

## C5a — Variantes de examen

Se mantiene Duplicar como borrador sin cambios. Crear variante desde el historial permite conservar A y B, A solo o B solo y excluir literatura expresamente. Siempre crea una identidad independiente, sin revisar ni alterar la copia histórica ni sus usos. B se promueve conservando sus propias decisiones, anclajes y procedencia, con las propiedades documentales de la raíz. Si B no tiene léxico propio, se conservan las preguntas comunes independientes y se vacían las bases o ejercicios ligados a A (o las preguntas propias de un A PAU). Se informa antes de crear; no se inventan ejercicios ni se copian anclajes entre textos. El borrador activo se comprueba y guarda antes de sustituirlo; la nueva variante se valida y persiste mediante el mecanismo existente.

Se añaden pruebas unitarias de variantes completas y selectivas, anclajes y léxico común/propio, y un recorrido real desde Historial con el original intacto. Dos pruebas focalizadas superadas en aislamiento (clonado JSON equivalente para los datos de prueba), sintaxis comprobada. Pendiente validación integral de CI.

## C5b — Comparación de pasajes

Comparación de dos fichas del banco, de A/B del historial y del editor activo: solo lectura; alineación de unidades literales mediante LCS acotada a un millón de celdas, sin plegar ligaduras, mayúsculas, diacríticos, puntuación ni espacios. Para textos muy extensos se indica que el bloque central no se alinea internamente; ambos textos permanecen completos. No calcula dificultad ni equivalencia documental. Búsqueda del segundo pasaje (máximo 50 resultados mostrados por consulta), usa los representantes visibles del banco. No crea registros, cambia fichas ni realiza consultas léxicas. Las columnas se apilan en pantallas estrechas.

Pruebas de diferencias exactas, adiciones y omisiones, caracteres compuestos, y límite de complejidad. Se amplían los recorridos de duplicación/variante de Examinator e Historial con la comparación y se añade la del Banco, verificando el corpus original. Dos pruebas focalizadas y 256 pares sintéticos superados en aislamiento, sintaxis comprobada. Pendiente validación integral de CI.

## C6 — Búsqueda global

La cabecera ofrece Buscar en Scrinium (dentro de Ajustes en pantallas compactas). Un único diálogo consulta el banco, cuadernos y registros de Historial, por título, autor, latín, referencia y metadatos. Los términos pueden coincidir con distintas partes del mismo documento; la búsqueda pliega caja, diacríticos y ligaduras únicamente para localizar, nunca para mostrar, modificar ni identificar testigos. Se buscan también los títulos/referencias de alias PAU reconocidos por la proyección activa, mostrando el representante. Se respetan los snapshots de cuadernos históricos y registros docentes, sin sustituir el latín por la ficha vigente. Se omiten los cuadernos históricos ya migrados a una edición.

Se reutiliza la proyección PAU autenticada del banco, extraída sin cambiar su lógica a projectActiveBankTexts. Si está abierto el motor de Cuadernos, se usa su lector de datos; en otro caso se consultan los repositorios locales y, cuando existe un diario activo, su paquete ratificado. No se instala ningún banco ni se activa ningún contenido por buscar. Si el banco público aún no se ha preparado o una fuente no puede leerse, se comunica la limitación; las otras fuentes siguen disponibles. Las consultas son de lectura (la apertura normal de IndexedDB puede inicializar su esquema vacío). No se crean índices persistentes, ni se guardan búsquedas, ni se leen diccionarios; el índice normalizado está acotado a 4 Mi caracteres y se descarta al cerrar. Las filas se muestran por sección, de 20 en 20 hasta 200; se pide afinar consultas más amplias.

Abrir ficha usa su identificador y exige latín idéntico al resultado consultado; reutiliza el lector habitual en modo solo lectura, con acceso a usos anteriores, sin modificar filtros. Abrir cuaderno usa el identificador de la edición actual o del histórico. Ver registro localiza el registro exacto encima del listado de Historial sin alterar sus filtros; se retira al cerrar la localización, cambiar filtro o sección, restaurando la posición habitual. Se preserva la navegación y guardado de borradores existente. La búsqueda no sincroniza ni modifica registros.

Validación anterior C1–C5 en `74b44244`: superadas todas las comprobaciones (integrated, verify, PWA, compilación, unitarias, WebKit y doce suites docentes). El despliegue fue omitido por tratarse de una PR en borrador. C6 añade pruebas unitarias de plegado, identidad, alias, límite de índice, cuadernos migrados, snapshots históricos y un recorrido real con apertura de las tres fuentes preservando filtros. Tres pruebas focalizadas superadas en ejecución aislada; sintaxis comprobada. Pendiente matriz completa.

## Siguientes bloques

- C7: deshacer y rehacer, diseño transaccional y separación A/B.
- C8: historial de versiones, sin confundir versiones de documentos con registros de uso.
- Mantener separados los pendientes técnicos de B (actualización de bibliotecas de PDF, migración gradual del resto de localStorage y puntos de integración restantes).
