# Creador trimestral de Latín II

## Cumplimiento

| Apartado | Implementación |
|---|---|
| Programaciones | El asistente parte de los 19 bloques y 57 objetivos de la entrega ratificada. Permite crear, duplicar, editar, guardar, recuperar y transportar programaciones en JSON. Restaurar la plantilla vuelve a leer sus roles, bloques y cuotas de los datos ratificados. Los conceptos diagnósticos de visibilidad interna se incluyen. Las cabeceras del catálogo son agrupaciones de navegación. |
| Gramática y secuencia | Se puede reasignar fondo, progresión y exclusiones curriculares en copias. Los bloques permiten agrupar conceptos y cambiar su orden y evaluación. D26 queda pendiente y las relativas con subjuntivo conservan su introducción en la tercera evaluación. Los vetos se recompilan con los estados ratificados, incluidos los indeterminados y las relaciones ya resueltas en la matriz. |
| Cuotas y cantidades | Las cuotas cuentan mínimos de fichas ordinarias distintas del trimestre, al cierre y a partir del bloque de introducción. Una ficha puede servir para varias cuotas compatibles. La cuota conjunta puede exigir al menos uno de los conceptos o su concurrencia en la misma ficha. El refuerzo, sujeto a los mismos vetos, tiene cobertura separada. Las cantidades explícitas de ordinarios y refuerzo son exactas. El informe conserva la petición original y muestra los faltantes. |
| Selección | HiGHS satisface primero las cantidades explícitas, después las cuotas, minimiza rescates y fichas en ese orden y favorece la representación de fondo y del refuerzo entre soluciones equivalentes. Solo se propone el rescate PAU si está permitido y mejora el cumplimiento de cantidades o cuotas. El verso exige consentimiento por cuaderno. Los textos de forma desconocida, las copias locales con latín distinto y los pares coincidentes se excluyen según sus reglas. |
| Procedencia y migración | Clasifica 138 textos personales, 259 PAU y 4 suplementos D25. Los suplementos están en su propio apartado y entran por defecto. Para V1 se usan sus anotaciones PAU, los cuatro IDs D25 y las procedencias disponibles. Las altas posteriores se clasifican por metadatos, sin inferirlo del prefijo del ID. Una migración anterior recibe solo la clasificación añadida, conserva las eliminaciones locales y mantiene el rollback selectivo. |
| Guía y edición | La previsualización permite quitar, mover, añadir y sustituir respetando las mismas restricciones. La guía toma la secuencia y la selección efectivas, conserva los ejemplos anclados y los consejos aplicables. El cuaderno nativo y su copia JSON conservan una instantánea de la programación con el permiso poético. |
| Entorno | Candidata local, con `productionCertified=false`. Conserva la separación entre preparación técnica, auditoría filológica y cotejo documental. |

## Archivos de esta revisión

| Área | Archivos |
|---|---|
| Programación, selección y asistente | `scripts/quarterly-program.js`, `scripts/quarterly-selection.js`, `scripts/quarterly-wizard.js`, `scripts/ratified-plan-worker.js` |
| Procedencia y migración | `scripts/ratified-bank.js`, `scripts/ratified-install.js` |
| Integración, interfaz y exportaciones | `app/styles.css`, `scripts/adapt.mjs`, `scripts/curriculum-integration.mjs`, `scripts/notebook-integration.css`, `scripts/ratified-plan.js` |
| Validación y reproducción | `tests/quarterly-program.test.mjs`, `tests/ratified-candidate.spec.mjs`, `docs/creador-trimestral-d30-d36.md` |

## Reproducción

Usa la entrega de pruebas verificada y Node 22. La candidata incorpora sus datos en la compilación.

```sh
THESAURUS_V1_BANK="$PRUEBAS/entrega-ratificada-pruebas.json" npm run build
THESAURUS_CANDIDATE=1 node scripts/serve.mjs
THESAURUS_STAGED_BANK="$PRUEBAS/entrega-ratificada-pruebas.json" npm test
THESAURUS_CANDIDATE=1 npm run test:webkit -- tests/ratified-candidate.spec.mjs
```

En el banco, abre **Programación ratificada**. La plantilla se puede calcular directamente desde **Previsualización**. Para hacer cambios portátiles, guarda una copia y usa **Exportar programación JSON**. Los programas guardados viven en el navegador de cada origen. La exportación PDF usa la impresión nativa con la maqueta del cuaderno. Las pruebas físicas de Safari forman parte de la aceptación docente.

## Criterios de diagnóstico

«Admisibles» cuenta candidatas distintas que por sí solas pasan los criterios del periodo. El total conjunto puede ser menor por la exclusión entre pares y por la asignación de cada ficha a una sola posición. Cuando el conjunto es inviable se conserva explícitamente cada déficit. Dejar vacía la cantidad de ordinarios activa la extensión automática de la plantilla. Las cantidades de refuerzo son explícitas, con cero por defecto.

## Validación local

- Node 22 aprobó 94 pruebas unitarias. Las regresiones del creador comparan las 7.619 posiciones de la plantilla con la matriz original, comprueban los óptimos 48/57 y 56/57 y demuestran cambios de elegibilidad por papel, posición y trimestre. También ejercitan el cambio de cuota individual, ambas modalidades de cuota conjunta, cantidades exactas, déficits, refuerzo separado, pares, D26 y consentimiento.
- La integración aprobó 20 casos. La prueba del adjunto histórico de 16 PDF sigue omitida por falta de `Archivo.zip`. Se conserva el resultado de contraste con el corpus de Aragón disponible.
- La candidata aprobó nueve casos WebKit, tres en cada perfil de escritorio, iPad e iPhone. Se probaron la clasificación y filtrado del censo, la migración anterior y su reversión, la edición de programas, la ida y vuelta JSON, la recuperación desde un cuaderno, el consentimiento, la edición de la selección y la descarga de Word y Markdown. Se verificó la maqueta que el botón PDF envía a imprimir.
- Las 12 regresiones WebKit del planificador anterior y de las facetas y ediciones de Selectividad también pasaron en los tres perfiles.
- El navegador de pruebas permitió capturar los cinco pasos en tema claro, oscuro y OLED. Los perfiles móviles son emulados. El diálogo de impresión de Safari y la aceptación en dispositivos físicos siguen pendientes.

## Decisiones técnicas y límites

Una agrupación admite criterio de unión o concurrencia. Los contadores de disponibilidad muestran candidatos individuales después de filtrar. HiGHS determina la factibilidad conjunta y tiene un límite de 25 segundos por escenario. Si no puede certificar el óptimo, el asistente indica el estado del cálculo. Los textos personales externos a la V1 permanecen en el banco local, con su propia procedencia. Para incorporarlos al cálculo necesitarían matrices auditadas.

Las programaciones guardadas son locales a cada dispositivo y origen. El JSON permite trasladarlas. En una instalación que conservaba la previsualización anterior, pulsa **Actualizar** para cargar el creador nuevo. D26 y los pendientes documentales conservan su estado.
