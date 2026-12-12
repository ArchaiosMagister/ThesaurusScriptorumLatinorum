# Auditoría de integridad — primera tanda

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
