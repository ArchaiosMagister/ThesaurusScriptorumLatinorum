# Correcciones de la auditoría final de Scrinium

Base: main c63eeb5373f3b217d3bcefc58d913983ddf72950, versión publicada e6463311b18b83c4c7d8.

## Primera intervención

- Cancelar la advertencia de un duplicado devuelve un resultado explícito de cancelación. Pegar texto conserva íntegro el formulario.
- Los formularios de pegado e importación Word/TXT no se cierran ni se pueden modificar durante una escritura pendiente. Cancelar, cruz, Escape y fondo respetan el guardado; los controles vuelven a activarse al terminar o fallar.
- Escape cierra exclusivamente el diálogo visible superior, respetando los diálogos nativos y los menús contextuales. Las fichas léxicas tienen prioridad sobre la ventana que las abrió.
- Un aviso vigente se traslada al diálogo activo al abrir o cerrar ventanas, conserva su vencimiento y vuelve a la zona reservada únicamente si no quedan diálogos visibles.
- Ajustes se cierra tras un clic dentro de cualquiera de los módulos, sin interceptar la acción ni desplazar el foco.
- Las fichas de Collatinus/Gaffiot en Cuadernos recalculan su posición al redimensionar, incluyendo el paso entre hoja inferior y ficha flotante.

## Evidencia preventiva de esta intervención

Se han utilizado las funciones y estilos de la compilación docente publicada, con adaptaciones de fuente comprobadas mediante anclajes exactos. El entorno local permite probar componentes aislados en Chromium, no la navegación integral de la aplicación ni WebKit. Se simulan las operaciones externas de almacenamiento en las pruebas de componentes; no se emplean datos personales.

- 40 escenarios de incorporación y escritura Word/TXT en cuatro dimensiones y dos tipos de puntero: cancelación, aceptación posterior, importación al banco y al cuaderno, Escape/fondo/doble clic durante escritura, error de escritura y desbloqueo.
- 39 escenarios de apilamiento, avisos y ficha léxica: ambos editores, diálogos nativos y personalizados, cambio de anchura y cierre exclusivo.
- 16 escenarios de interacción con el marco integrado: pulsación de un botón y enfoque de un buscador, cuatro anchuras compactas con y sin interacción táctil.
- Se incorporan pruebas de regresión a las suites existentes, sin eliminar ni relajar su cobertura.

## Segunda intervención

- Retirada de fichas de dos almacenes: protección local verificada antes de las escrituras, bloqueo compartido con Dropbox, restauraciones, actualizaciones y exportación de copias; comprobación CAS en cada escritura. Si falla la segunda, se restaura la primera únicamente contra la revisión que acaba de escribirse. Si también falla la compensación, se evita sobrescribir la revisión posterior y se identifica la copia recuperable. IndexedDB no permite una transacción atómica entre dos bases; un cierre brusco entre escrituras aún exige recurrir a la copia de recuperación. No se modifica el esquema ni se fusionan almacenes.
- Los borradores suspendidos entre pestañas siguen conservándose (comportamiento expresamente cubierto por una prueba anterior). Solo se impide cambiar de sección durante una escritura marcada como activa. Una actualización, copia o sincronización manual que encuentre un formulario pendiente muestra la sección correspondiente y pide resolverlo, conservando el borrador. Una ficha de lectura sin campos editables no impide recargar. La sincronización automática continúa aplazándose cuando existe un formulario pendiente e informa de ello en su propio diálogo.
- Foco: prioridad del diálogo visible superior, navegación Tab y Shift+Tab confinada, restauración del foco en el control de apertura, respeto de diálogos nativos y menús contextuales. Se conserva la opción noFocus para no abrir el teclado involuntariamente.
- Ventanas muy bajas: desplazamiento del diálogo completo en lugar de comprimir su contenido entre cabecera y pie. En alturas normales se conserva el diseño existente, con el contenido desplazable.
- El mismo comportamiento se aplica a los diálogos nativos de copias y Dropbox cuando la altura es reducida o el teclado está abierto.

## Comprobaciones preventivas de la segunda intervención

- 20 combinaciones locales de la función de retirada coordinada mediante Node: los dos almacenes, cada uno por separado, sin cambios, y fallos simulados de protección, primera/segunda escritura y compensación. Todas superadas.
- 56 escenarios aislados en Chromium: 28 de foco y geometría de ambos editores, y 28 de diálogos de copias/Dropbox; siete dimensiones entre 180 y 1180 px de altura y dos tipos de puntero. Todas superadas. Se comprueba la posibilidad de pulsar los controles tras desplazarlos, no que todos quepan simultáneamente.
- 18 combinaciones aisladas de navegación con los controladores de selección de formularios, navegación y preparación de recarga: cada transición entre las tres pestañas, borrador, lectura y escritura activa. Todas superadas. Se simulan las operaciones externas de guardado y disponibilidad de los módulos.
- Anclajes exactos de las operaciones editoriales comprobados contra compilaciones docente e histórica; sintaxis comprobada tras la transformación.
- Transformación de los dos util.js originales: anclajes exactos, sintaxis y conservación del código anterior/posterior a las funciones de avisos y diálogos.
- Añadidas regresiones permanentes de retirada, foco, borradores ocultos y ventanas cortas a las suites existentes.

## Estado

Los once defectos de la auditoría tienen una corrección candidata (en la retirada entre bases, recuperación protegida en lugar de atomicidad inexistente). Las comprobaciones locales son de componentes aislados; no constituyen una ejecución integral de la aplicación en WebKit ni verifican un iPhone/iPad físico. La validación integrada completa y la certificación de la candidata siguen pendientes. No fusionar ni desplegar sin superar ambas matrices de GitHub Actions y revisar los resultados del commit exacto.

## Incidencias de la primera validación de la PR 96

Los workflows 48057022464 y 48057022286 completaron correctamente la compilación, las pruebas unitarias, la actualización PWA y las suites docentes de Chromium. Tres pruebas WebKit fallaron por dos causas: traslado del aviso de una importación anterior a un nuevo diálogo (dos perfiles) y arranque en frío del corpus docente que superó el plazo de 5 s de una aserción de Ajustes (un perfil). Las trazas confirman ambas causas. Se restringe el traslado de los avisos a la misma pila de diálogos y se espera a la disponibilidad efectiva del editor antes de probar Ajustes. Se mantiene la aserción original del estado del PDF y se añade la ausencia explícita de avisos obsoletos. Se prueban las transiciones entre pilas incluso en la misma tarea. Se han ejecutado 160 escenarios aislados de ciclo de avisos en Chromium con los util.js y CSS compilados de los dos módulos y las dos compilaciones exactas, histórica y docente (huellas SHA-256 verificadas), en cuatro dimensiones y dos perfiles de puntero. Todos han pasado. No se ha ejecutado WebKit localmente; la certificación sigue dependiendo de ambas matrices completas.
