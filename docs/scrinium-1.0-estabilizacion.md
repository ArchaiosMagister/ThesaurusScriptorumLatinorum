# Scrinium 1.0 · Registro de estabilización

La fase 0.9.1 parte de `17bfec2726e193f4040a2d0f6ec8ca5f9c1c6654` (`main`, después de la PR #86). La entrega docente se compila con `npm run build` y la aceptación se ejecuta con `SCRINIUM_TEACHING_CANDIDATE=1` y `SCRINIUM_ACCEPTANCE_SCOPE=teaching`. Las pruebas de integración que construyen sus propias colecciones usan `SCRINIUM_LEGACY_TEST=1`.

## 0.9.1 · Integridad y persistencia

### Fallos reproducidos

| Caso | Resultado en la compilación base | Corrección |
| --- | --- | --- |
| Dos instalaciones comparten los mismos datos docentes con diarios y revisiones diferentes | La sincronización presenta un conflicto editorial | La comparación usa los datos docentes. Las huellas del archivo recibido y del diario de operaciones siguen cubriendo el estado exacto. |
| Primer envío con un cuaderno que declara una secuencia curricular inválida | Se intenta subir a Dropbox | La sincronización verifica la estructura, el historial y las restricciones curriculares antes de guardar en Dropbox. |
| Guardado interrumpido entre dos registros de una colección docente | El control anterior acepta únicamente la colección inicial o final íntegra | El diario permite reanudar cuando cada registro corresponde a una de las dos versiones verificadas. Un tercer estado impide la escritura. |
| Examinator termina de arrancar al confirmar la migración desde una copia integral | Chromium detecta como cambio local el guardado del borrador de Examinator y detiene la migración | La vista previa de la migración compara las bases que realmente se migran. Se conserva el borrador y la restauración posterior comprueba todo el contenido de la copia. |

### Revisión de persistencia

- La aplicación local de cambios usa la misma protección de edición en sincronización manual, automática y restauración directa. Se vacían los cambios pendientes y se pausa el autoguardado de Examinator durante la escritura.
- La sincronización directa y la recuperación desde un JSON de Dropbox o una copia integral usan el mismo instalador verificado cuando el dispositivo aún conserva un banco histórico. La primera confirmación aplica la migración local. Tras recargar, el docente vuelve a comparar o abrir la copia.
- La sustitución iniciada desde Dropbox conserva su carácter unidireccional al volver de una migración. La interfaz indica cómo retomar la recuperación y pausa la sincronización automática hasta que se decida cómo continuar.
- La recuperación conserva el diario docente instalado. Las definiciones gramaticales admiten distinto orden de propiedades JSON. Las diferencias de significado o jerarquía se siguen rechazando en las fuentes oficiales.
- Las copias integrales conservan programaciones locales ausentes del archivo. La última configuración del creador se guarda en el dispositivo y las plantillas conservan su formato. Las operaciones de restauración comparan la versión esperada y notifican si no pueden verificar la reversión de una preferencia.
- Dropbox archiva cada contenido reemplazado con una ruta derivada de su huella. El historial local guarda una copia por huella y ofrece descarga. Evitar sincronizaciones por cambios exclusivos del diario evita generar copias repetidas por ese motivo.

### Riesgos y validaciones pendientes

- Las transacciones de IndexedDB son independientes por base de datos. Una salida abrupta durante una importación manual puede dejar una operación parcial. La copia de recuperación queda disponible para revisión. La sincronización de Dropbox utiliza su propio diario de reanudación.
- El historial sigue creciendo cuando hay contenidos distintos. Las copias personales se conservan; una instalación con espacio insuficiente puede impedir una operación que requiere copia de recuperación.
- La serialización entre ventanas usa Web Locks en los navegadores compatibles. La cola de reserva en navegadores sin esa API cubre el documento que la ejecuta.
- La aceptación pública usa escenarios históricos controlados y Dropbox simulado. Las pruebas que dependen de material privado, el iPad físico y una cuenta real de Dropbox se registran aparte para la certificación.

### Validación ejecutada

- Node 22 con `npm ci`, 430 pruebas unitarias integradas superadas (12 omitidas) y 312 del motor Cuadernos superadas. También pasaron la selección táctil del motor y la integración de Collatinus.
- Compilaciones docente e histórica. Las fuentes PAU y los materiales ratificados coinciden con la revisión de partida. La compilación verificó 1.194 textos visibles y los 89 conceptos.
- La integración local con Node 22 superó 23 pruebas y omitió dos casos que dependen del corpus PDF externo. El Node incluido en la aplicación rechazó la firma de la biblioteca nativa de PDF.js. La ejecución con la distribución oficial de Node 22 resolvió el problema del entorno.
- La aceptación docente en WebKit superó 33 casos en escritorio, iPad y iPhone emulados y omitió nueve casos fuera del alcance docente. Al repetir los flujos de persistencia, una comprobación alcanzó la recarga antes de leer IndexedDB. El test ahora espera la navegación y mantiene las aserciones de integridad. La repetición de los 15 casos de reanudación y migración pasó en los tres perfiles.
- Los ocho casos de Dropbox pasaron con la compilación docente en Chromium y Brave de escritorio. La regresión enfocada sobre la compilación histórica superó 30 casos en Chromium.
- El inventario reproduce la partición de 316 pruebas de WebKit de GitHub Actions. La cobertura de inventario no equivale a la ejecución de todas esas pruebas.

## 0.9.2 · Robustez y rendimiento

| Hallazgo | Corrección |
| --- | --- |
| En una actualización o preparación offline, cambiar de pestaña podía borrar el aviso en curso. | La cabecera conserva el aviso, muestra la revisión activa y recupera el resultado después de recargar. El trabajador comunica el avance de los recursos verificados y el banco docente publica su estado por separado. |
| El banco calculaba los recuentos gramaticales aunque el panel de filtros estuviera cerrado. También preparaba el historial de todas las fichas para mostrar una parte del listado. | La gramática se calcula al abrir los filtros y sus recuentos recorren una lista sin ordenación. Los usos se consultan por ficha y se reutilizan durante el mismo ciclo de carga. |
| Un examen archivado desde otra vista podía tardar en aparecer como uso en el banco. Un fallo de lectura dejaba el listado sin indicador. | El archivo avisa tras confirmar la transacción y el banco vuelve a consultar. Cuando el historial falla se muestra su indisponibilidad. |
| Las pulsaciones repetidas podían iniciar más de un creador mientras se preparaban sus datos. Los programas incompatibles se omitían y editar la configuración invalidaba toda la selección manual. | El acceso comparte un bloqueo hasta que termina de abrirse. Los programas incompatibles quedan visibles y guardados. Se conservan las elecciones que superan las restricciones del programa nuevo. Antes de guardar se vuelven a consultar reservas y, si está activada esa preferencia, los usos. |
| Un worker de Gaffiot o Collatinus podía dejar una consulta pendiente indefinidamente. El borrado de Gaffiot no pedía confirmación y sus ajustes no informaban del estado de instalación. | Los clientes reinician el worker bloqueado y permiten reintentar. Los módulos de una ventana comparten Gaffiot, las escrituras se coordinan entre ventanas compatibles y los ajustes muestran el estado local. Borrar requiere confirmación. |

Las estadísticas cuentan presencias confirmadas en las fichas PAU visibles. Las opciones comunes se cuentan una vez y el indicador «Hecho» utiliza el mismo conjunto visible. El banco canónico, sus evidencias y la programación acordada siguen protegidos por las validaciones del repositorio.

- Con Node 22 se superaron 433 pruebas unitarias (12 omitidas) y 23 de integración (dos omitidas). Se compilaron las ediciones docente e histórica.
- El banco docente, las estadísticas y el creador trimestral pasaron nueve casos en WebKit y tres en cada navegador de escritorio, Chromium y Brave.
- Las pruebas de navegación offline, recarga tras actualización y aviso de versión pasaron en Chromium y WebKit. En Chromium también pasaron los cuatro casos del perfil persistente. El lanzador WebKit de macOS no proporcionó un contexto predeterminado para esa suite persistente. Queda por comprobar su resultado en GitHub Actions y en el dispositivo físico.
- La actualización del historial tras archivar un examen se verificó en los perfiles de escritorio, iPad y iPhone emulados de ambos motores. La consulta léxica, el funcionamiento offline de Gaffiot y la cancelación del borrado se verificaron en WebKit.

## 0.9.3 · Fiabilidad editorial

| Fallo reproducido sobre la compilación docente 0.9.2 | Corrección |
| --- | --- |
| La navegación ocultaba Examinator aunque el guardado devolviera un error. | El cambio de sección espera el guardado del editor activo. Cuando falla, permanecen visibles el editor y el motivo del bloqueo. |
| Un análisis tardío de Collatinus repintaba el vocabulario de Examinator y desplazaba el cursor de una entrada manual. | El editor conserva las correcciones y restaura el foco, la selección y el desplazamiento de la entrada. Si cambian las decisiones durante el análisis, reevalúa la propuesta. |
| Word podía descargarse con el contenido anterior y el nombre del examen ya modificado. | Word y PDF preparan una copia editorial coherente, comprueban los cambios antes de entregar el resultado y toman el nombre de esa copia. |

- Cuadernos comprueba el borrador después de preparar las lecturas y la portada para exportar. Si cambia, conserva el borrador y permite volver a exportarlo. El análisis contextual para completar la pregunta de morfología comprueba la revisión guardada antes de aplicar sus propuestas.
- Examinator mantiene por separado el análisis, el vocabulario y la actualización de preguntas de A y B. La generación de B no repinta la cuarta pregunta de A.
- Las comprobaciones editoriales cubren anclajes exactos, reordenación de pasajes, vocabulario manual, aislamiento de ejercicios, dos columnas de vocabulario, estilos de impresión, comillas latinas de traducción y persistencia del interlineado. Los cambios se limitan a los controles de edición, guardado y exportación. Se siguen usando las plantillas docentes existentes.
- En la compilación histórica pasaron 15 casos editoriales en cada navegador de escritorio. En la docente pasaron 37 por motor entre los tres perfiles. Dos casos omitidos dependen del soporte nativo de impresión. Otras dos pruebas, ejecutadas en los tres perfiles, asumían que su ficha y su etiqueta eran las únicas del banco. Su adaptación se verifica en la fase de certificación.

## 0.9.4 · Ergonomía

- La cabecera utiliza los márgenes seguros del dispositivo. Se comprobó el espacio superior, lateral e inferior con márgenes simulados y se quitó la reserva fija de 44 píxeles cuando el navegador no la necesita. El botón de versión mantiene compacta su fila. Este último ajuste también corrige un fallo de WebKit en la PR 0.9.2.
- Las superficies táctiles de la cabecera y los controles principales de los diálogos alcanzan 44 píxeles. La navegación por teclado mantiene un foco visible en controles y enlaces. Los avisos de la portada dejan pasar las pulsaciones a los controles que cubren.
- Con el teclado táctil, la aplicación adapta el espacio de los editores y de los diálogos a la altura disponible. La prueba reproduce la reducción del área visible y comprueba la conservación del texto, el foco y el zoom. La validación del teclado y los márgenes en un iPad físico queda pendiente.
- Se verificaron los tres temas y el fondo negro OLED de la portada. Las hojas conservan su apariencia de impresión. Pasaron 12 casos de ergonomía en Chromium y 12 en WebKit sobre la compilación histórica. Los mismos 12 pasaron en WebKit con la compilación docente.

## Scrinium 1.0 RC1 · Certificación

La candidata docente conserva la identidad de instalación y la URL de Scrinium. La primera compilación de RC1 tenía la revisión PWA `b9dae6859300917365de`; la revisión de la candidata corregida debe comprobarse en su nueva compilación. La compilación verificó 1.194 textos PAU visibles, 89 conceptos y 23.370 evidencias. Los archivos canónicos de `data/pau` y el manifiesto son idénticos a los de `main`.

- Instalación con Node 22 y `npm ci`. Pasaron 433 pruebas unitarias (12 omitidas) y 23 de integración (dos omitidas por el corpus PDF externo). El inventario automatizado verifica que la partición de 331 pruebas de WebKit sea completa y sin duplicados. Las ejecuciones completas y su resultado se registran en GitHub Actions.
- El flujo docente ejecuta la aceptación del banco real y los flujos editoriales, léxicos, táctiles y offline en Chromium y WebKit. Los escenarios comprueban tres tamaños de pantalla y mantienen separadas las pruebas que solo corresponden a una edición privada anterior o a la semilla sintética.
- La prueba docente utiliza una ficha PAU oficial para crear un cuaderno y un examen. Verifica el aviso de uso anterior, la fuente del examen, las ligaduras de la vista previa y la correspondencia del Word y de la impresión con ella. Las verificaciones previas de formatos y paginación se reutilizan en el mismo código.
- La referencia Gaffiot original de 72.163 entradas coincidió con su huella. Se validaron cinco expresiones o nombres compuestos, y se importó y consultó el JSON completo sin red en WebKit, Chromium y Brave. La candidata no incorpora el diccionario.
- Wikimedia devolvía HTTP 400 para dos miniaturas de portada y la política del Cuaderno bloqueaba su carga. Las mismas fotografías usan un tamaño admitido. La política permite únicamente la ruta de miniaturas de Wikimedia y la descarga tiene un límite de espera. Se verificaron los tres JPEG y sus cabeceras CORS antes de comprobar la inserción y exportación con los archivos descargados.
- El CI reprodujo una discrepancia entre la vista previa y la sustitución integral cuando Examinator aún estaba arrancando. El inicio completaba el guardado del examen entre las dos lecturas del espacio local. La preparación de la copia ahora espera a que el editor termine de arrancar y vacía el guardado pendiente. Una prueba con el arranque demorado comprueba que la copia completa incluye el estado inicial del editor.
- En Chromium con entrada táctil, la casilla de sustitución integral quedaba marcada y el botón seguía deshabilitado. La selección actualiza el botón al activar la casilla y el flujo sigue pidiendo confirmación antes de sustituir datos. La aceptación acciona la casilla con entrada táctil en los perfiles de iPad e iPhone.
- La migración local con las versiones históricas disponibles conservó un cuaderno de prueba y una edición personal en ambos motores. Los archivos y las evidencias privadas quedan fuera de GitHub. Las pruebas de CI utilizan escenarios históricos controlados.

### Corrección posterior a la validación de RC1

El trabajo de GitHub Actions 47870554495 falló en los tres perfiles de WebKit al seleccionar la sustitución integral después de migrar R29. La regla de presentación de etiquetas del diálogo de copias podía anular `hidden` y permitir seleccionar la casilla antes de finalizar la verificación. Se corrige la visibilidad y se deshabilita la casilla hasta obtener la huella local de una copia integral compatible; también se reinicia su estado al cambiar de archivo o fallar una restauración. La regresión comprueba que la opción no está disponible antes de la migración ni durante la verificación, que se puede activar y desactivar después, que cancelar la confirmación nativa no incorpora datos de la copia y que la recuperación final conserva las aserciones de integridad. La prueba detiene deliberadamente la lectura del archivo hasta comprobar que la casilla y el botón de aplicación no admiten interacción. Después libera la lectura y completa la recuperación. Pendiente de la nueva ejecución de CI. No se modifican los formatos de copia ni el banco PAU.

La PR acumulativa #92 reúne las fases #87–#91 contra `main` sin publicaciones intermedias. Las PR originales se conservan para trazabilidad. No se declara certificada la candidata corregida hasta comprobar los workflows de su HEAD exacto.

### Correcciones de la validación acumulativa

Los workflows 47915397347 y 47915345000 no reprodujeron el fallo contextual de la ficha recién reclasificada, pero detectaron una altura excesiva de la cabecera en los tres perfiles. El workflow integrado 47915397934 detectó una sustitución intermitente de la tarjeta al marcar un favorito. Se ajustan los controles de cabecera para mantener las etiquetas completas y dos líneas compactas en anchuras estrechas (el icono de Dropbox conserva su visibilidad y reduce su tamaño y separación en las anchuras más estrechas); la prueba de geometría mide tanto el estado inicial como el estado con la revisión de la PWA visible y mantiene los límites anteriores. El refresco de análisis omite cambios sin efecto visible, compara también eliminaciones de etiquetas y aplaza reconstrucciones mientras haya una interacción o ficha modal abierta. No se altera el banco, el guardado ni el alcance de las comprobaciones. Pendiente de la nueva ejecución.

### Corrección de la regresión del icono de Dropbox

En los workflows integrados 47921410121 y 47921405351, cada primera partición WebKit obtuvo 125 pruebas superadas, nueve omitidas y un fallo: la prueba del recorrido Dropbox exige el icono visible en iPad. La anterior regla de ocultación se sustituye por una reducción del icono a 12 px y del espacio lateral, conservando el texto completo. La prueba de cabecera conserva los límites de altura y comprueba también la visibilidad y el encaje del icono y de su etiqueta en siete anchuras, con y sin revisión PWA. Se verificó una reproducción aislada de la cabecera con Chromium local en doce anchuras, tanto con puntero fino como táctil; no sustituye las pruebas integrales de la compilación real. Pendiente de CI.

### Comprobaciones externas pendientes

| Entorno | Comprobaciones |
| --- | --- |
| iPad físico | Instalar o actualizar desde la pantalla de inicio sin perder datos. Cerrar y volver a abrir sin red. Revisar márgenes seguros en las dos orientaciones, selección nativa y acciones de guardado y exportación con el teclado visible. Revisar la paginación desde la hoja de impresión de iPadOS. |
| Cuenta real de Dropbox en dos dispositivos | Vincular con OAuth, sincronizar en ambos sentidos, forzar un conflicto simultáneo y verificar la recuperación después de interrumpir una transferencia. Comprobar la sesión al reabrir la PWA y comparar cuadernos, reservas y registros al finalizar. |

La revisión de recuperación conserva los riesgos documentados en 0.9.1 para el cierre abrupto durante una importación manual entre bases de datos y para la serialización entre ventanas en navegadores sin Web Locks. La publicación estable requiere completar las comprobaciones aplicables y obtener autorización expresa.
