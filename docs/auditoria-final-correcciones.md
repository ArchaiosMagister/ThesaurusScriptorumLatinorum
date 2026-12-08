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

## Pendiente antes de solicitar la validación final

- Coordinación segura y recuperación de retiradas entre los dos almacenes históricos/editoriales.
- Política de navegación mientras existen diálogos con cambios pendientes.
- Confinamiento y restauración del foco en ventanas emergentes.
- Altura disponible con teclado y ventanas de altura reducida, incluidos los diálogos de copia y Dropbox.
- Pruebas integradas completas y de regresión de todos los cambios. No publicar hasta finalizar y superar ambas matrices de validación.
