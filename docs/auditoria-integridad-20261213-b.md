# Auditoría de integridad · paquete B

Rama local `fix/auditoria-integridad-20261213-b` a partir de `add24b8aafc8f18bdc30d06c71fde7bfa1095285`. El paquete A se verificó en Pages con revisión `90e76d63e359a0e9de7f`. [Publicación del paquete A](https://github.com/ArchaiosMagister/ThesaurusScriptorumLatinorum/actions/runs/49137546173)

## Restauraciones e importaciones recuperables

Las restauraciones integrales, las importaciones aditivas y las importaciones parciales registran su intención en IndexedDB antes de modificar los almacenes activos. El diario referencia la copia de recuperación local ya verificada y conserva la huella y el destino del cambio. Una transacción localmente completada y un cambio pendiente se distinguen al comparar cada base y cada preferencia con los estados de origen y destino.

El arranque retoma la operación antes de montar los editores. Un cierre entre almacenes aplica los pasos que faltan. Ante un fallo de escritura detectado, se registra primero la dirección de reversión y se verifica la vuelta al origen. Si aparece un tercer valor, se conserva la modificación ajena y el punto de recuperación y se detiene la aplicación automática. El nuevo almacén funciona con los formatos de copias y almacenes existentes. El service worker incluye el diario entre los recursos de arranque.

La recuperación distingue las bases y preferencias afectadas de las que permanecían iguales en ambos estados del diario. Conserva los cambios concurrentes en estas últimas. La prueba inducida guarda otro examen y cambia el tema entre el cierre y la reanudación. Exige completar la restauración y conservar las dos escrituras independientes. Una edición concurrente del propio borrador restaurado sigue deteniendo la recuperación.

La copia de recuperación, las escrituras de restauración y los puntos de Dropbox solicitan durabilidad estricta a IndexedDB. El diario espera la confirmación de las bases y comprueba el espacio resultante antes de cerrarse. Las pruebas inducen el cierre de la pestaña durante la escritura. La persistencia física de las preferencias que aún usan localStorage depende del navegador.

Se verificaron 38 casos focalizados en Chromium y WebKit, con iPad e iPhone emulados. Las pruebas nuevas cierran la pestaña cuando la base ya contiene la versión de destino y la preferencia del borrador conserva la versión previa. Exigen recuperar la huella completa al reabrir en los casos integral y aditivo. También comprueban que una edición concurrente quede intacta y mantenga el diario y la copia anteriores. Se repitieron las pruebas preexistentes de originales dañados, copias históricas y errores inducidos en las escrituras integrales y parciales.

## Sincronización y bajas

Dropbox prepara la misma operación durable antes de aplicar sus cambios al dispositivo. La confirmación de revisión remota y el punto pendiente de Dropbox siguen delimitando qué instantánea se puede aplicar. Al reabrir, el trabajador local solo repite pasos de una operación ya autorizada. Se indujo el cierre entre dos escrituras y se comprobó la recuperación local con las rutas de Dropbox bloqueadas. El punto remoto conserva su función de continuación en la siguiente sincronización.

Si una escritura local tardía cambia la primera comparación, Dropbox vuelve a leer los datos con el editor todavía en pausa. Hay hasta tres comparaciones, limitadas al tramo anterior al primer cambio publicado o escrito en el diario. La preparación conserva las nuevas decisiones del banco cuando sus claves quedan fuera de las escrituras locales y remotas acordadas. Las restauraciones explícitas y las resoluciones manuales conservan la comparación autorizada por el docente.

Las decisiones del banco que se guardan mientras llega una copia de Dropbox permanecen locales cuando la sincronización afecta a otros registros. La copia de recuperación protege exactamente la instantánea usada para preparar la aplicación local. La transacción comprueba los datos que va a escribir y conserva las decisiones independientes que se terminen mientras se verifica la copia de recuperación. Si cambia la misma decisión en ambos lados se mantiene la comprobación de conflicto. La regresión reproduce una escritura docente antes del diario remoto y dos decisiones independientes durante la aplicación local.

La copia integral conserva las marcas de retirada y los puntos confirmados y pendientes de Dropbox. Verifica la huella individual del diario y la de la copia que lo contiene. Los ámbitos se identifican mediante su huella. Los diarios importados quedan archivados y los puntos pendientes importados nunca autorizan una escritura remota. Una baja confirmada en un diario antiguo o en un punto de control se aplica al restaurar copias anteriores. El examen completo permanece recuperable aunque su referencia de uso esté retirada. Los avisos de retirada que aún no se han sincronizado conservan el registro original.

Las copias de las versiones 1 y 2 anteriores se pueden leer en B. Una instalación anterior que abra una copia B con diario o marcas de retirada requiere actualizar su lector de copias para reconocer esos campos. Mientras se migra el borrador, su espejo en localStorage sigue disponible para abrir la aplicación anterior en el mismo perfil.

## Persistencia y concurrencia de Examinator

El almacén de revisiones de IndexedDB guarda los bytes exactos del borrador, incluidos los textos A y B, bajo el bloqueo de origen que ya usaba Examinator. Las revisiones antiguas se completan al leerlas, sin cambiar la versión del almacén. Una ventana que aún ve el espejo anterior puede leer la revisión comprobada de IndexedDB. El guardado de una ventana atrasada se rechaza y conserva los dos textos de la revisión válida. Las escrituras del diario de restauración usan el mismo bloqueo del borrador.

Esta primera migración contempla el borrador activo. Los demás registros de localStorage conservan su compatibilidad con los formatos previos. Se repitieron los recorridos de guardado simultáneo, regreso a A durante el cálculo de B, archivo con revisión, dos perfiles de Dropbox y sincronización tras una interrupción.

## Compilación y rendimiento

Se extrajeron los diarios de restauración y de copias de Dropbox de la persistencia principal. Se hicieron obligatorios los puntos de integración de subrayados, selección gramatical, bibliografía y registro PWA único de Cuadernos. El selector de archivos de Examinator y sus puntos de exportación Word y PDF tienen ahora un módulo propio con anclajes comprobados. Se compararon los archivos generados para verificar que estas reorganizaciones conservan su contenido. El banco docente firmado y las dos bibliotecas vendorizadas coincidieron byte a byte con A.

Historial carga su módulo al abrir la sección y construye el índice textual al buscar. Cada actualización de los registros y de sus referencias bibliográficas sustituye el índice. La retención del texto normalizado se limita a 4.194.304 unidades de código. La validación de una copia reutiliza la huella ya calculada del contenido y evita serializarlo una segunda vez para registrar los metadatos de lectura.

La medición alternó siete veces ambas implementaciones con Node 22, sobre 15.000 registros sintéticos de dos pasajes. Ejecutó una primera consulta seguida de otras once, combinando búsqueda latina, títulos bibliográficos, filtros, acentos y ordenación. La secuencia de identificadores resultante produjo la misma huella en las catorce ejecuciones. La memoria se midió en el heap de Node, con recogida explícita antes y después y una muestra después de cada consulta.

| Mediana | Paquete A | Paquete B |
| --- | ---: | ---: |
| Primera consulta | 54,60 ms | 58,98 ms |
| Once consultas siguientes | 1.063,26 ms | 239,58 ms |
| Aumento del heap retenido | 0,01 MiB | 8,73 MiB |
| Aumento máximo observado en las muestras del heap | 15,92 MiB | 24,18 MiB |

También se leyó y verificó la misma copia integral V2 de 33.159.275 bytes, con 4.000 fichas y 15.000 exámenes sintéticos. Se alternaron cinco procesos por compilación. Las diez lecturas devolvieron la misma huella. Durante la ejecución concurrente de la matriz de navegadores, la mediana de lectura y validación fue 5.211 ms en A y 2.437 ms en B. La mediana del pico de memoria residente del proceso fue 275,8 MiB en A y 259,1 MiB en B.

## PWA y uso sin conexión

La portada puede abrir con cualquiera de sus dos entradas de caché. Si la entrada solicitada desaparece, el trabajador admite la otra tras comprobar su huella. Si ambas faltan o fallan, se conserva la página de recuperación. Se verificaron la pérdida de una entrada, una respuesta con bytes inválidos, la actualización con otra ventana abierta y el cambio A → B con un borrador guardado. Las pruebas de expulsión usan un contexto limpio. Las de instalación y actualización usan perfiles persistentes. Para la batería persistente de WebKit en este Mac se usó Playwright 1.58.2 en una carpeta temporal. Las pruebas de la compilación real y los recorridos de aplicación conservaron la versión 1.56.1 fijada en el proyecto.

La matriz de esta auditoría usa escritorio, iPad e iPhone emulados. Dropbox se ejercitó con el servidor de pruebas. Los recorridos de restauración de la copia histórica, Word y PDF usaron seis perfiles aislados con la red externa bloqueada.

## Dependencias incorporadas

La [auditoría de dependencias incorporadas](./auditoria-integridad-20261213-b-dependencias.md) coteja los dos archivos originales, registra los resultados de 29 consultas de versión y contrasta las llamadas del exportador con los avisos seleccionados.
