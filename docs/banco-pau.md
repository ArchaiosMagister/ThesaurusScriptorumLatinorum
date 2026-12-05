# Banco PAU: fuente única
El archivo `data/pau/bank.json` es la fuente de mantenimiento: incluye textos, metadatos de convocatoria, catálogo de gramática, estados y anclajes, programa, pares de pasajes coincidentes y alias de opciones comunes. No contiene PDFs ni datos docentes privados. `productionCertified: false` significa que no se afirma un dictamen independiente, no que las lecturas estén pendientes.
 
- `npm ci` y `npm run build` generan `dist` con el banco PAU activo; no se necesita ningún archivo externo.
- `node scripts/teaching-bank.mjs` comprueba estados, conceptos, anclajes, proyección pública y elegibilidad estática.
- Para ampliar o corregir el banco, editar únicamente la fuente actual y mantener IDs estables, hashes del latín, las 87 valoraciones por entrada y los anclajes de presencia. Mantener el programa docente salvo decisión explícita. Los archivos auxiliares de la migración inicial ya no son necesarios: la fuente íntegra está versionada.
- La compilación calcula las matrices de elegibilidad: no se editan por separado. La huella comprueba integridad, no certificación filológica.
- Los modos históricos se conservan exclusivamente para pruebas de regresión; no son insumos de la compilación normal.
- Las ediciones guardadas y sus referencias no se deben modificar al cambiar el banco. Una edición de otro banco se conserva como copia histórica: se valida su estructura, no se afirma que sus decisiones curriculares sigan vigentes. Al recuperarla en el creador trimestral se recalcula la elegibilidad con el banco actual y se notifican las omisiones. Las copias integrales y Dropbox pueden restaurar un censo PAU anterior que sea subconjunto del banco docente instalado, conservando el diario local. No se instala ningún banco a partir de una copia de usuario.

La publicación se realiza desde el flujo `Validar y publicar el banco PAU docente`, tras integrar una PR en main: compila desde el repositorio, verifica la gramática y ejecuta WebKit antes de publicar exactamente esa compilación. No pide archivos ni huellas de entregas anteriores.
