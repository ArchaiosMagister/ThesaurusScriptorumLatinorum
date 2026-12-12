# Auditoría de integridad de Scrinium

## Primera tanda

Base: `1e22a070506bbe7d3bbc7787ef224e622054e755`. Correcciones aisladas de Examinator y del historial. No se modifican los textos PAU, etiquetas, bancos ni diccionarios.

- El guardado automático compara la revisión leída al abrir el editor con la almacenada y no escribe cuando la sesión está limpia. Ante conflicto, conserva la edición en memoria y pide exportarla antes de recargar. No es una transacción distribuida; quedan por tratar dos escrituras estrictamente simultáneas entre procesos y una interfaz de resolución de conflictos.
- Abrir un archivo nuevo crea su referencia; abrir un identificador ya archivado no sustituye la instantánea ni reactiva una baja. Una referencia remota idéntica puede recibir su documento local completo. El guardado explícito mantiene su semántica anterior.
- Las referencias que no coinciden exactamente con el pasaje, la opción y el origen de la copia local no permiten abrirla como si fuera el documento histórico. Se conserva el latín de la referencia.
- Los distintivos de uso confirmado exigen realización docente; el filtro de exclusión conserva la opción expresa de incluir usos desconocidos.
- El selector de .examen rechaza archivos de más de 16 MiB antes de leerlos.

Pendientes de auditoría: validación profunda de importaciones y recuperación de registros docentes dañados, concurrencia de vocabulario A/B, identidades lexicográficas, restablecimientos atómicos, conservación de copias de recuperación, compatibilidad de Dropbox y pruebas físicas iPadOS. El límite de 16 MiB es preventivo, no una medición de memoria del dispositivo.


## Segunda tanda

- Validación estructural compartida de importaciones y copias: candidatos morfológicos, índices, selecciones, vocabulario, opciones, referencias y anclajes editoriales; compatibilidad con referencias Dropbox reducidas. Los campos opcionales históricos siguen permitidos.
- Historial: lectura independiente de registros válidos y exportación de los bytes de los dañados. Las operaciones que requieren un inventario completo (sincronización y detección de reutilización) siguen bloqueándose de forma explícita hasta recuperar los registros; no se convierten en bajas tácitas. No se elimina ni migra automáticamente ningún registro dañado.
- Cantidades y consulta de vocabulario: se captura el pasaje de origen antes del motor y se actualiza aunque el docente cambie de A a B o viceversa. Las solicitudes antiguas no sustituyen una cantidad más reciente.
- Pendientes: resolver identidades homónimas en preferencias sin adjudicar de oficio correcciones antiguas; transacción de reinicio de Cuadernos; retención de copias; protección distribuida del guardado y restantes carreras asíncronas; pruebas físicas iPadOS.

### Contrato del filtro «utilizado»

La validación de la primera tanda encontró tres fallos del mismo test antiguo en distintas matrices: esperaba incluir un archivo sin registro en «utilizados». La prueba ahora exige que el archivo siga excluido y que una realización confirmada se refleje inmediatamente en el filtro y el distintivo. No se elimina ninguna comprobación.

## Tercera tanda: identidades preferentes

- El validador de archivos se incorpora al inventario estático del shell PWA. La omisión provocó los fallos de compilación y una prueba unitaria de la segunda tanda; se conserva el control estricto de dependencias offline.
- Las preferencias nuevas de lemas reconocidos incorporan el identificador de Collatinus; las listas antiguas se mantienen. El motor calcula la unicidad de la clave normalizada sobre todo su repertorio, de modo que una glosa histórica sin identidad no se aplica automáticamente a dos homónimos. Los identificadores son propios de cada motor fijado, no se traducen entre diccionarios.
- Restablecer una lectura conserva las preferencias de sus homónimos y rechaza una elección ambigua sin identidad. La conservación de correcciones previas no equivale aún a una interfaz completa de revisión de legados; quedan pendientes esa interfaz y la eliminación de las últimas agrupaciones por grafía en Cuadernos.

### Protección del restablecimiento

Cuadernos prepara la retirada de una preferencia, guarda de forma duradera la edición mediante flush y solo entonces elimina la preferencia correspondiente. Si falla el guardado, se conserva la preferencia; si falla su eliminación o ha sido modificada en otra pestaña, se informa del resultado parcial y no se pierde la corrección. No se afirma una transacción atómica entre localStorage e IndexedDB. Se corrige el anclaje doble de la transformación de preferencias y el inventario del fixture de actualización PWA.


## Cuarta tanda: retención de recuperaciones

- La nueva política automática conserva hasta 12 copias rutinarias verificadas de sincronización y un presupuesto orientativo de 128 MiB serializados; no borra el punto más reciente ni el que acaba de verificar aunque supere ese presupuesto. Solo actúa después de verificar la copia guardada; la marca y la poda se hacen en una transacción IndexedDB.
- No se eliminan automáticamente las copias anteriores a la política ni las creadas antes de restaurar/importar/sustituir datos. Una copia crítica que coincide por contenido con una rutinaria conserva su protección.
- El historial permite descargar o retirar explícitamente copias locales, con comprobación de revisión y conservación obligatoria del punto más reciente. No toca documentos activos ni Dropbox. Si el almacenamiento está ya lleno, puede ser preciso descargar y retirar copias antiguas manualmente antes de sincronizar.
- Los límites son decisiones preventivas de diseño, no mediciones de la cuota real de iPadOS. El presupuesto solo cubre la nueva retención rutinaria, no todo el almacenamiento.
- La prueba de integración del reinicio se adapta al nuevo contrato de preparación, guardado y retirada, sin eliminar sus verificaciones sobre el validador real y las entradas no afectadas.


### Separación de lecturas dentro del cuaderno

Además de la preferencia persistente, la generación inicial y la actualización de vocabulario distinguen lecturas por identificador. Las propuestas del menú contextual conservan la identidad de Collatinus y no editan una entrada de otro homónimo. Las marcas de inclusión de palabras reconocidas requieren la identidad seleccionada; para formas no reconocidas se mantiene el criterio manual por grafía. Las entradas antiguas manuales o bloqueadas no se adjudican a un homónimo por mera coincidencia de grafía. Las antiguas sin identificación pueden coexistir con las nuevas hasta revisión docente. Se añaden pruebas aisladas de las dos transformaciones y una prueba sobre homónimos del diccionario real en el paquete compilado. No se altera el repertorio de Collatinus ni el banco PAU.

## Quinta tanda: recuperación, validación y memoria

- El fallo repetido de apertura A/B se reproduce con una instantánea artificial cuyo latín de B se cambia sin proyectar los anclajes. Se mantiene el rechazo de ese archivo y se prueba separadamente una edición pendiente proyectada con la misma función que usa el editor, conservando la verificación de la reapertura en A y del análisis posterior en B.
- El historial permite corregir expresamente el JSON de un registro docente dañado. Antes de sustituirlo se valida el nuevo registro y se conserva y verifica el original exacto en IndexedDB, en un almacén independiente. Una segunda comparación de los bytes evita pisar cambios hechos durante la copia; los originales reparados pueden descargarse. No se convierte una corrupción en una eliminación ni se infieren fechas, cohortes o textos. El bloqueo es el del espacio docente; una versión antigua que no lo respete sigue siendo una limitación. Estos originales no forman parte de la copia integral normal y deben descargarse aparte.
- Los objetos de una copia integral no pueden ser listas; Dropbox distingue una colección opcional ausente de un valor explícito inválido (incluido null). No se interpreta este último como una orden de borrado. Se comprueba también el tipo de las marcas de archivo.
- Los cálculos de huellas de partes editoriales ya no clonan de entrada todo el banco; se copian únicamente contenedores y se limita a 16 el lote de huellas concurrentes. El resultado combinado conserva el aislamiento anterior. No son mediciones de memoria en iPadOS.
- Pendientes: protección estrictamente transaccional del examen activo entre procesos, pérdida de puntos de control y bajas antiguas de Dropbox, esquema de coordinación con PWA anterior, interfaz de revisión de legados homónimos, carreras restantes de vocabulario, pruebas físicas y mediciones de memoria. Las correcciones anteriores requieren la matriz completa.

## Protección adicional de puntos de control

- El punto de control de usos y registros docentes conserva las bajas conocidas como huellas nulas, incluso después de sucesivas sincronizaciones. Una reaparición unilateral exige elección expresa, no se interpreta como alta automáticamente. Si falta o es inválido el punto de control de esas colecciones, también se consulta antes de incorporar registros unilaterales. Una colección docente omitida por una versión antigua no crea por sí misma nuevas bajas.
- No se puede reconstruir una baja anterior que no dejó rastro en ningún dispositivo. La protección no constituye un registro distribuido de bajas y no se extiende automáticamente al banco ni a las otras colecciones opcionales. La primera conexión entre dispositivos con historiales distintos puede exigir confirmaciones; la restauración explícita desde Dropbox conserva su carácter unidireccional.

## Sexta tanda: operaciones léxicas pendientes

- Examinator captura la entrada, los tokens, el texto, las cantidades y las preferencias al iniciar el restablecimiento; aplica la entrada original únicamente si sigue vigente. Guarda inmediatamente el examen y revierte la sustitución en memoria si no puede hacerlo. La retirada de la preferencia se efectúa después del guardado y exige que no se haya modificado desde el inicio; se informa de un resultado parcial si la retirada falla. Cuadernos también captura las preferencias antes de consultar al motor. No es una transacción distribuida entre almacenes.
- La selección morfológica de un lema se coordina por aparición. Una respuesta anterior no sustituye otra posterior; cambiar de A a B no cancela la edición de A. La lectura y su vocabulario se aplican juntos después de consultar al motor. Si cambia otra entrada mientras se prepara el resultado, se recalcula la propuesta hasta tres veces sin regenerar las preguntas. Una edición descartada del pasaje o un fallo del motor no aplica una selección incompleta.
- Aplicar un repertorio preferente desde Ajustes actualiza los dos pasajes existentes, con guardas contra respuestas obsoletas; no se interpreta una lista JSON dañada como un repertorio vacío.

### Archivo de Examinator y recuperación de la sesión activa

- El guardado explícito descarga primero la instantánea, y registra su revisión nueva mediante una comparación y escritura dentro de una única transacción IndexedDB. Dos guardados sobre la misma revisión no pueden sustituirse mutuamente. Una referencia retirada o no coincidente con Dropbox no vuelve a publicarse implícitamente. Si una copia antigua no acredita la revisión guardada, se conserva el historial y se ofrece guardarla como copia independiente con identificador nuevo; los registros docentes anteriores no se modifican. Las referencias de Dropbox siguen sin transportar el examen completo, por lo que la transacción protege el archivo local, no dos documentos completos de dispositivos diferentes.
- El arranque lee los bytes originales de la copia automática, en lugar de tratar un JSON inválido como ausencia de datos. Bloquea el guardado mientras conserva y verifica los bytes en el almacén independiente de originales recuperados; si no puede verificarlos, no los sustituye. Se descarga el original desde Historial. No es aún una transacción de guardado distribuida del examen activo.

- Se ha detectado una carrera adicional en la consulta de Collatinus: el redibujado diferido de la vista previa y el cambio de tamaño cerraban también una tarjeta originada en el editor. La tarjeta conserva su vigencia únicamente si siguen coincidiendo el documento, el pasaje, el campo conectado y su texto. Las tarjetas ancladas a nodos sustituidos se descartan. Se ha añadido una comprobación de redibujado y cambio de tamaño a la prueba que falló en Chromium/iPhone; la causalidad del fallo remoto queda pendiente de confirmación en navegador.

- La prueba de sincronización entre perfiles ahora exige confirmar los cuatro registros remotos de un primer dispositivo sin punto de control. Comprueba que ninguna decisión intermedia modifica los registros locales ni la revisión remota y mantiene las verificaciones posteriores de restauración, conflictos y bajas.

## Cierre local de la auditoría

### Examinator y correcciones léxicas

- El guardado automático compara y actualiza la copia activa dentro de un Web Lock exclusivo por origen. Las importaciones integrales usan ese mismo bloqueo cuando sustituyen el borrador. Una ventana con una edición obsoleta conserva su estado visible y puede descargarlo como archivo independiente. Los guardados de salida y cambio de sección que controla Scrinium esperan a que termine la escritura.
- Dropbox recibe el identificador de revisión del archivo junto a su referencia reducida. Dos revisiones distintas con el mismo título y pasajes pueden entrar en conflicto. La importación de un archivo completo comprueba la revisión de la referencia si está disponible. Si los datos discrepan, se conserva el documento local y se exige revisar la referencia antes de reemplazar el archivo compartido.
- La llamada de la prueba léxica al archivador ya proporciona identificador, revisión nueva y revisión esperada. Se revisó la integración de guardado explícito y las llamadas a la persistencia que ahora devuelven una promesa.
- «Revisar correcciones homónimas» muestra la glosa docente existente y las lecturas del repertorio fijado en cada editor. La selección inicial queda vacía. La asignación modifica únicamente el identificador de la corrección elegida. Una revisión obsoleta o una corrección ya vinculada al mismo lema conserva las dos entradas. El menú contextual de Examinator compara por identidad cuando conoce el lema.
- El restablecimiento guarda primero el documento y retira después la preferencia bajo el bloqueo de ese repertorio. Una modificación intermedia o un fallo de persistencia conserva la corrección preferente. Las entradas antiguas de Cuadernos con homónimos se preservan aunque el análisis contextual solo proponga una lectura.

### Dropbox y recuperaciones

- Las bajas del historial docente y de las referencias de examen se confirman con un identificador permanente en la copia principal y en un registro separado de Dropbox. La revisión de Dropbox protege cada escritura. Scrinium verifica ambos resultados antes de cerrar una sincronización que publica datos. La comparación incorpora las marcas locales de retirada aunque se haya perdido el punto de control. Una retirada y una edición concurrente requieren decisión docente.
- Una copia anterior sin campo de bajas se proyecta con el registro confirmado disponible. La restauración desde Dropbox consulta ese registro y las retiradas locales pendientes. Una copia descargada que se importa sin conexión usa los registros disponibles en el dispositivo y las bajas que trae el archivo. Los exámenes completos permanecen recuperables aunque se retire su referencia.
- El diario pendiente conserva la revisión comparada y las huellas de los almacenes antes y después de la aplicación. Si una escritura local pendiente invalida la preparación antes de registrar el diario, la sincronización vuelve a comparar una vez. La recuperación de registros dañados mantiene los originales verificables. Una copia con estructuras inválidas se rechaza antes de sustituir un documento activo.

### Actualización y capacidad

- La activación voluntaria requiere un trabajador que anuncie su protocolo y una única ventana de Scrinium. Una ventana con una versión anterior o un editor directo en el mismo ámbito puede aplazarla. El arranque detecta un cambio de controlador durante la carga y abre el paquete de la versión activada. La actualización explícita espera a los editores antes de solicitar el cambio.
- La huella canónica ordena cada objeto al serializar, con el mismo formato y SHA-256. El historial y el índice de reutilización proyectan los exámenes por cursor de IndexedDB. El contenido completo de todos los archivos deja de acumularse para producir una lista de referencias.
- El banco canónico, sus etiquetas, el cotejo de grados y los repertorios permanecen idénticos al commit de partida. La compilación de la edición docente acredita 1.194 pasajes visibles.

### Límites de las garantías

- El borrador activo se guarda por origen y perfil. Dropbox transporta referencias y revisiones opacas de los archivos, con los pasajes necesarios para documentar el uso. El documento completo se lleva entre dispositivos mediante una exportación. Web Locks requiere un navegador compatible. El sistema operativo puede cerrar una pestaña antes de que termine el último guardado asíncrono, especialmente en segundo plano en iPadOS. El bloqueo requiere que las ventanas ejecuten un editor que respete el mismo protocolo.
- El documento y su repertorio preferente viven en almacenes distintos. Un fallo en el segundo paso puede dejar el documento restablecido y la glosa preferente todavía disponible. El editor informa de ese resultado parcial.
- El registro permanente cubre los registros docentes y las referencias de exámenes. Una baja antigua que carezca de rastro en todos los dispositivos, el archivo y el registro auxiliar no puede reconstruirse. Si se restaura o elimina también el registro auxiliar y se han perdido todos los estados locales, un alta unilateral sin antecedente comprobado requiere confirmación. Un cliente antiguo puede presentar temporalmente datos reincorporados mientras no sincronice una versión que reconozca las marcas.
- Las pruebas de iPad e iPhone usan emulación de Playwright. La sincronización de regresión usa una simulación de Dropbox con revisiones, restauraciones e interrupciones.

### Pruebas y compilaciones verificadas

- Los dos workflows del commit `5863f81111a34397bdab2c550f0ad0a37d06e69b` estaban en rojo al abrir la auditoría. Fallaban las seis variantes docentes en la llamada léxica al archivador y dos fragmentos integrados de WebKit. En la prueba de Dropbox se reprodujeron la confirmación que faltaba al incorporar una referencia sin antecedente y el uso de una instantánea artificial con candidatos inválidos. Las pruebas conservan la comprobación de la incorporación, las bajas y el examen completo.
- Node 22.15.0 compiló la aplicación general, la candidata docente, el planificador aislado y la candidata sintética sellada. La prueba de compilación sellada verificó que el paquete ordinario permanecía idéntico. La comprobación de cobertura contó 421 casos en el inventario general de Playwright.
- Pruebas de Scrinium con Node 22.15.0, 524 correctas y 12 omitidas por sus condiciones. Integración, 27 correctas y 2 omitidas. Cuadernos, 312 correctas, además de la comprobación de selección iPad y la integración gramatical de Collatinus.
- Actualización PWA, 5 pruebas correctas en Chromium y 5 en WebKit. En macOS 27.2.1, el WebKit de Playwright 1.56.1 ejecutó las pruebas con contextos ordinarios. Su perfil persistente falló al arrancar. La batería PWA de WebKit se ejecutó en una copia temporal con Playwright 1.58.2 y WebKit 2248, con el archivo de dependencias del repositorio intacto.
- Los dos motores probaron los tres perfiles de pantalla enfrentando dos ventanas con el mismo borrador. Una escritura ganó y la otra edición siguió disponible en su ventana. Las pruebas de sincronización comprobaron también la revisión de Dropbox, la copia principal restaurada a un esquema antiguo, el diario perdido o dañado, la baja registrada y la conservación del examen completo.

### Medición local de capacidad

`node --expose-gc tests/integrity-capacity.mjs <directorio-de-compilación>` prepara 4.000 fichas, 400 cuadernos de 18 pasajes y 15.000 registros de historial. El JSON de la muestra ocupa 27.237.182 bytes. Las dos compilaciones produjeron exactamente la misma huella, las mismas 4.400 partes editoriales y las mismas 2.805 coincidencias de historial.

| Medida en Node 22.15.0 | Commit de partida | Compilación corregida |
| --- | ---: | ---: |
| Pico de RSS del proceso | 371,5 MiB | 313,5 MiB |
| Mediana de tres huellas completas | 1.505 ms | 1.674 ms |
| Huellas de partes editoriales | 1.542 ms | 1.411 ms |
| Consulta del historial sintético | 847 ms | 1.358 ms |

La medición se hizo en el mismo Mac con baterías de navegador en ejecución. La variación de tiempos limita la comparación de latencia. El pico de RSS corresponde al proceso Node de la prueba, que incluye la preparación de la muestra. Quedan por medir la memoria de WebKit en un iPad físico y la cuota real del dispositivo.

### Resultado de las matrices

| Batería local | Chromium | WebKit |
| --- | ---: | ---: |
| Matriz general de escritorio, iPad e iPhone | 395 correctas, 26 omitidas | 395 correctas, 26 omitidas |
| Aceptación de la candidata docente | 36 correctas, 9 omitidas | 36 correctas, 9 omitidas |
| Edición y exportación con el PAU docente real | 15 correctas | 15 correctas |
| Aceptación de la candidata sintética sellada | 9 correctas, 36 omitidas | 9 correctas, 36 omitidas |
| Arranque y actualización PWA | 5 correctas | 5 correctas |

El cuadro reúne las ejecuciones completas y las repeticiones dirigidas sobre la compilación corregida. En la matriz inicial de Chromium pasaron 393 casos y en la de WebKit pasaron 391. Los fallos de esas ejecuciones se resolvieron al corregir la llamada del caso de concurrencia y esperar al indicador de arranque tras recargar Literatura. La aceptación de la candidata volvió a probar la comparación canónica de la copia integral en seis combinaciones de motor y pantalla.

En la compilación final se repitieron también las seis combinaciones de recuperación integral mientras arranca Examinator y las seis de sincronización docente con restauración, baja y pérdida de punto de control. Las seis pruebas de recuperación esperaron a que el borrador inicial estuviera disponible en la copia. La prueba directa del almacén restaura desde una página sin editores abiertos y vuelve al banco después. La restauración efectuada desde la interfaz se comprueba por separado en la candidata.

Las omisiones corresponden a las condiciones de las suites, incluidos los artefactos históricos privados y las pruebas propias de una candidata distinta. La PR remota sigue en borrador en `5863f81111a34397bdab2c550f0ad0a37d06e69b`. La auditoría y las compilaciones se quedan en la rama local, sin envío ni publicación.
