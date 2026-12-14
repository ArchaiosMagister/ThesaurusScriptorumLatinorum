# Historial unificado — fase 1 (14/12/2026)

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
