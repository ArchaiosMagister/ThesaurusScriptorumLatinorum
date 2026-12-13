# Auditoría de integridad · paquete B

Rama local `fix/auditoria-integridad-20261213-b` a partir de `add24b8aafc8f18bdc30d06c71fde7bfa1095285`. El paquete A se verificó en Pages con revisión `90e76d63e359a0e9de7f`. [Publicación del paquete A](https://github.com/ArchaiosMagister/ThesaurusScriptorumLatinorum/actions/runs/49137546173)

## Restauraciones e importaciones recuperables

Las restauraciones integrales, las importaciones aditivas y las importaciones parciales registran su intención en IndexedDB antes de modificar los almacenes activos. El diario referencia la copia de recuperación local ya verificada y conserva la huella y el destino del cambio. Una transacción localmente completada y un cambio pendiente se distinguen al comparar cada base y cada preferencia con los estados de origen y destino.

El arranque retoma la operación antes de montar los editores. Un cierre entre almacenes aplica los pasos que faltan. Ante un fallo de escritura detectado, se registra primero la dirección de reversión y se verifica la vuelta al origen. Si aparece un tercer valor, se conserva la modificación ajena y el punto de recuperación y se detiene la aplicación automática. El nuevo almacén funciona con los formatos de copias y almacenes existentes. El service worker incluye el diario entre los recursos de arranque.

Se verificaron 38 casos focalizados en Chromium y WebKit, con iPad e iPhone emulados. Las pruebas nuevas cierran la pestaña cuando la base ya contiene la versión de destino y la preferencia del borrador conserva la versión previa. Exigen recuperar la huella completa al reabrir en los casos integral y aditivo. También comprueban que una edición concurrente quede intacta y mantenga el diario y la copia anteriores. Se repitieron las pruebas preexistentes de originales dañados, copias históricas y errores inducidos en las escrituras integrales y parciales.

## Dependencias incorporadas

La [auditoría de dependencias incorporadas](./auditoria-integridad-20261213-b-dependencias.md) coteja los dos archivos originales, registra los resultados de 29 consultas de versión y contrasta las llamadas del exportador con los avisos seleccionados.
