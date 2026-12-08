# Prototipo de paradigmas verbales (NO publicar)

El módulo separa la resolución del paradigma de su representación y no modifica las lecturas
del motor, el almacenamiento ni la selección contextual. Enumera explícitamente los 28 modelos.
Una excepción requiere clave exacta, UID, modelo y línea original.

`source-backed` indica una forma real del motor que coincide con el tema explícito
del registro léxico. NO equivale a certificación externa. Una forma heredada sin tema
explícito es `unknown`, incluso en la primera conjugación. Las señales automáticas
de Gaffiot no certifican formas. Solo `verified` y una ausencia revisada llegan al formateador.
No se confunden `not-applicable`, `absent` y `unknown`. Los defectivos de perfecto quedan
identificados, sin aprobar todavía una convención de presentación para ellos.

`reviewed-paradigms.json` conserva la referencia al registro Gaffiot y las formas
seleccionadas, con las cantidades originales de Collatinus o la corrección documentada.
Se acepta la primera conjugación para do y la marca irregular para edo frente al
homógrafo regular edo2. Se mantiene el ejemplo solicitado para timeo.
Los restantes casos necesitan revisión, especialmente los compuestos, los defectivos,
los impersonales y los registros sin tema explícito. No se convierte la falta de
un supino en un guion. Los casos con formas alternativas no se sustituyen en el motor.

El prototipo produce texto y tramos tipográficos neutrales para Word, PDF y HTML.
Todavía no se invoca desde los editores; se debe cerrar la revisión y verificar
la integración con ambos procesos de exportación, selección, preferencias y copias.
La prueba nueva utiliza los datos originales de ambos motores. Se han ejecutado
los núcleos originales y el módulo en un intérprete JavaScript aislado, no el
proceso completo de compilación ni Playwright. No se ha iniciado GitHub Actions.
