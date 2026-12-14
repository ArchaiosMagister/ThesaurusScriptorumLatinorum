# Historial unificado — fases 1–4 (14/12/2026)

Base: 9a1e69f21904d8ec9a6927d323c3a410848c8433 (PR #113).

## Cambios de presentación

- Historial adopta por defecto la vista Por documento. Agrupa los registros de Examinator por identificador exacto, nunca por semejanza de títulos o textos. Cada ficha agrupada conserva sus registros individuales, sus pasajes y sus acciones, accesibles mediante un desplegable. Las vistas Por registro y Lista compacta siguen disponibles.
- Estado se sitúa entre los filtros principales e incluye Todos, Pendientes (preparados y sin registro docente) y Utilizados (realizados, entregados y archivados), además de los estados específicos. El filtro actúa sobre registros exactos: un documento con registros pendientes y realizados puede aparecer en ambos filtros. No se convierte el uso de A en uso de B.
- La ficha ofrece el número de versiones locales disponibles, incluso cuando el último documento no coincide con un pasaje histórico. Desde Historial, el diálogo de versiones se limita a ese identificador, sin selector de otros documentos ni filtro de realizados. Si se retiran todas sus versiones, no salta a otro documento.
- Las fichas de Cuadernos conservan su tratamiento anterior. No se cambia el modelo persistente, el corpus, los índices de uso, los registros docentes, las copias ni el protocolo de Dropbox.

## Validación

Seis pruebas del modelo superadas en ejecución JavaScript aislada con los modelos reales y aserciones equivalentes, incluidas las dos nuevas de agrupación e identidad. Sintaxis de los módulos y pruebas modificados comprobada. Se amplía la prueba Playwright de duplicación A/B con agrupación, filtros, apertura contextual de versiones y conservación de las acciones previas. Pendiente certificar en CI las matrices completas.

## Siguientes fases

1. Unificar el formulario de registro de uso en un solo diálogo y eliminar accesos duplicados. Se mantiene la cabecera anterior en esta fase: el acceso general a versiones sigue siendo necesario para archivos locales cuyas referencias se retiraron del Historial. No perder esa vía de recuperación.
2. Mostrar estado de edición y uso de cada pasaje A/B. Garantizar que una entrega fija una instantánea completa de la revisión exacta y que su consulta no abre por error una edición posterior.
3. Trasladar el catálogo restante al Historial, con versiones subordinadas al documento y acciones compactas; preservar la retirada no destructiva, variantes y todas las advertencias de reutilización.
4. Validar recorridos de escritorio, iPad y móvil, modos claro, oscuro y OLED, exportaciones, restauración y PWA. No publicar sin certificación.

## Fase 2: registro único y estado de los pasajes

- Examinator reúne tipo de uso, estado, pasajes, datos académicos y fecha en un único formulario. Guarda el registro solo al confirmar; una preparación anterior no se convierte implícitamente en realización. Se conservan las comprobaciones de cambios concurrentes.
- A, B y literatura se consideran por separado según el texto y su procedencia exactos. El indicador se actualiza al editar o al cambiar el registro docente.
- La primera matriz detectó tres recorridos fallidos por el nombre accesible de Estado. Se corrigió el selector en 5eab12bc. Las matrices de esa revisión fueron sustituidas por las de las nuevas modificaciones; no se consideran una certificación completa.

## Fase 3: consulta exacta y recuperación local

- Registrar un examen realizado o un repaso entregado desde Examinator conserva el documento completo tal como está en ese momento: texto, vocabulario, preguntas, opciones y formato. No presupone que una copia modificada posteriormente sea idéntica a la realmente entregada.
- El registro guarda una referencia opcional a una revisión exacta. La instantánea completa se conserva en el archivo local de versiones existente, fuera del catálogo de versiones de trabajo. No sustituye una copia de trabajo previa ni una referencia reducida de Dropbox. La retirada de versiones de trabajo no elimina la instantánea referenciada. Si la primera entrega crea la base local, se adopta su revisión en el editor para permitir futuros guardados.
- El registro y la instantánea viven en almacenamientos distintos. Se valida antes de capturar y se guarda primero la copia completa; si falla después el registro, la copia permanece protegida. No se proclama éxito antes de guardar el registro.
- Ver examen realizado / Ver repaso entregado abre la vista de lectura en Historial. Se comprueba identidad, revisión y correspondencia de los pasajes registrados. Se utiliza el renderizador nativo, con una copia aislada en un iframe sin scripts ni acceso al almacenamiento. El editor no recibe la instantánea como documento activo. La ficha distingue los pasajes realmente declarados utilizados de las demás opciones de la copia.
- Los registros antiguos sin revisión identificada, o las referencias cuya copia completa no está disponible en este dispositivo, muestran únicamente los pasajes conservados. No se atribuye retrospectivamente una revisión por mera igualdad de texto. Crear variante desde una entrega con revisión identificada usa esa revisión, no la última copia de trabajo.
- La instantánea completa es local y forma parte de las copias integrales; Dropbox conserva el registro docente y su referencia, no sincroniza la instantánea completa. La restauración de una copia anterior del mismo documento mantiene las revisiones locales protegidas mediante las reglas existentes. No se promete recuperar una copia completa que no está en el dispositivo ni en sus respaldos.
- Los archivos locales sin registro activo disponen de una sección desplegable en Historial, sin reactivar las referencias retiradas ni aumentar los recuentos de uso.
- Pendiente retirar los accesos redundantes de la cabecera y trasladar por completo la interacción de versiones al Historial después de certificar la nueva vía de recuperación. Se conserva de momento el catálogo general como respaldo. Cuadernos y el banco de textos no se modifican.

## Validación acumulada

19 pruebas de los modelos de Historial y Versiones superadas en ejecución JavaScript aislada, con los módulos reales y aserciones equivalentes. Comprobada la sintaxis de los ocho módulos y pruebas de la última tanda. Se añaden casos Playwright para la vista de entrega exacta después de cambiar vocabulario, la creación de variantes de esa entrega, la recuperación de archivos retirados y el tratamiento de registros antiguos. Pendiente completar CI de la revisión acumulada, corregir cualquier regresión y recorrer la interfaz real antes de publicar.

## Fase 4: un único acceso a cada función

- La cabecera de Examinator contiene una sola acción Registrar uso. Se retiran el nombre Historial académico y el botón general Versiones. El indicador de estado de A/B/literatura permanece junto al selector de pasaje. Las pruebas utilizan el menú móvil cuando corresponde.
- La gestión de versiones se realiza ahora íntegramente en Historial, desde el documento elegido. La lectura y la retirada no cargan ni sustituyen el editor. Solo la recuperación explícita, previa confirmación, abre Examinator; verifica dos veces la revisión exacta y verifica que el borrador activo se haya guardado antes de adoptar una identidad independiente.
- Las versiones de trabajo conservan las retiradas individual y total; nunca se suprimen los registros docentes ni las copias completas de las entregas. Si no quedan versiones, se informa en el mismo diálogo y no se selecciona otro documento. Las referencias retiradas del historial siguen teniendo su vía de recuperación en Archivos locales sin registro activo.
- Los diálogos de Historial bloquean cambios de sección y actualizaciones mientras están abiertos. El refresco de fichas se difiere hasta cerrar el diálogo, incluyendo notificaciones de retirada concurrentes. Si el catálogo local no se puede consultar se indica el fallo.
- Las fichas con varios registros muestran el último uso y sus datos académicos y permiten consultarlo directamente; los registros individuales permanecen desplegables. Registrar la realización de una copia local guardada desde Historial también captura la revisión completa, sin modificar el original. Una corrección de un registro antiguo no atribuye una revisión retrospectivamente.
- Se incorporan estilos compactos, con ajuste de anchura, previsualización desplazable y acciones adaptadas a pantallas estrechas.

### Verificación de fase 4

Comprobada la sintaxis de los seis módulos/pruebas modificados. Los recorridos Playwright de recuperación, retirada individual/total, filtros, acceso único en móvil y registro desde Historial se adaptan al nuevo diseño manteniendo las comprobaciones de integridad. La revisión de fase 3 superó la compilación, integración, unitarias y PWA, pero sus matrices de navegador fueron canceladas al incorporar la siguiente tanda; no constituyen una certificación completa. Pendiente certificar la última revisión acumulada en GitHub Actions y auditar la geometría real de los diálogos en los distintos dispositivos y temas. No publicar todavía.


## Corrección de cierre: preparaciones ya realizadas

La prueba directa de la compilación 50967af91f2e66180a81 reprodujo que un examen registrado como realizado después de prepararse seguía apareciendo en Pendientes. Se mantiene la preparación original y se deriva su cumplimiento exclusivamente cuando realizaciones posteriores del mismo documento, tipo, curso, nivel y evaluación cubren todos sus pasajes exactos, con procedencia y posición. A/B pueden completarse por separado; no se confunden otros cursos, fechas incompatibles ni revisiones de procedencia. En Todos y en el filtro específico Preparado se conservan los registros originales; la ficha muestra Preparación completada y no ofrece esa preparación como pendiente. Guardar una preparación nueva no sobrescribe otra de distinto ámbito académico o ya completada.


## Ajustes visuales de cierre

Se verificó la huella SHA-256 de la candidata docente de 6cc112b7 (revisión de recursos 37570af83f99fba3a915). Chromium local arranca, pero la política del entorno bloquea la navegación al servidor HTTP local, por lo que no se certifica aquí la ejecución completa de la aplicación. Se realizó una comprobación aislada de la geometría con los estilos reales compilados y muestras de marcado de ambos diálogos (contenido ficticio, fuentes de sistema), en cinco tamaños: 1440×900, 834×1210, 1210×834, 390×844 y 320×800; claro, oscuro y OLED.

Se encontraron dos detalles: las opciones de versión repetían un título largo antes de su fecha y el cierre de una entrega de título largo podía quedar debajo del área visible. Se abrevia la etiqueta a estado/número, fecha y referencia breve (la ficha y la previsualización conservan el título), y se reserva el espacio del cierre fuera del papel desplazable. La repetición de las 30 comprobaciones aisladas no detectó desbordamiento horizontal; todos los cierres quedaron visibles y los controles táctiles midieron al menos 44 px. Se añaden aserciones de geometría en los recorridos Playwright reales de ambos diálogos, incluidos títulos largos y los tres temas. Pendiente certificar esa última revisión en GitHub Actions. No se altera el formato de la hoja de examen ni su contenido.
