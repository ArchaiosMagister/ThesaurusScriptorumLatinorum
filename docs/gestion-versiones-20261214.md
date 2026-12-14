# Gestión de versiones de Examinator

Incidencia docente posterior al paquete C: los documentos entregados seguían figurando en el selector general de versiones.

- Se ocultan por defecto los exámenes realizados y los repasos entregados o archivados, según registros docentes válidos y el identificador exacto del documento. Los preparados y los no registrados siguen visibles. El acceso directo desde Historial permite consultar explícitamente un documento realizado si conserva versiones.
- El usuario puede incluir los realizados mediante una casilla, retirar una revisión concreta o retirar todas las revisiones visibles del documento. Ambas retiradas requieren confirmación.
- La retirada es lógica y permanente en el catálogo, no un borrado físico de las instantáneas: el archivo histórico, los registros docentes, el texto exacto utilizado, el índice de usos y el borrador activo permanecen intactos. Las marcas son locales y viajan en copias integrales; Dropbox sigue sincronizando únicamente las referencias de uso, no las versiones completas.
- Las marcas se validan y se conservan al recuperar una copia integral anterior del mismo documento presente en ambos espacios. Un nuevo guardado explícito puede añadir una revisión nueva. No se altera el banco, el corpus PAU ni Cuadernos.
- La retirada verifica la lista exacta de versiones dentro de la transacción y utiliza el bloqueo de espacio de trabajo; rechaza cambios concurrentes y restauraciones pendientes. La apertura comprueba que la revisión siga disponible.
- Conviene actualizar todos los dispositivos antes de restaurar copias integrales que incluyan las nuevas marcas.

Validación: ocho pruebas del modelo, incluidas las cuatro anteriores, superadas en ejecución JavaScript aislada con el validador real y aserciones equivalentes; sintaxis comprobada para los cinco archivos modificados. Se añade una prueba Playwright de filtrado, cancelación, retirada individual y total, y conservación exacta del histórico y borrador. Pendientes las matrices integradas y docentes en CI antes de publicar.
