# Historial unificado — fases 1–3 (14/12/2026)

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
