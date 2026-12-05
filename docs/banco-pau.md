# Banco PAU: fuente única
El archivo `data/pau/bank.json` es la fuente de mantenimiento: incluye textos, metadatos de convocatoria, catálogo de gramática, estados y anclajes, programa, pares de pasajes coincidentes y alias de opciones comunes. No contiene PDFs ni datos docentes privados. `productionCertified: false` significa que no se afirma un dictamen independiente, no que las lecturas estén pendientes.
 
- `npm ci` y `npm run build` generan `dist` con el banco PAU activo; no se necesita ningún archivo externo.
- `node scripts/teaching-bank.mjs` comprueba estados, conceptos, anclajes, proyección pública y elegibilidad estática.
- Para ampliar o corregir el banco, editar únicamente la fuente actual y mantener IDs estables, hashes del latín, las 87 valoraciones por entrada y los anclajes de presencia. Mantener el programa docente salvo decisión explícita. Los archivos de recuperación de la migración inicial se retiran una vez verificada la publicación.
- La compilación calcula las matrices de elegibilidad: no se editan por separado. La huella comprueba integridad, no certificación filológica.
- Los modos históricos se conservan exclusivamente para pruebas de regresión; no son insumos de la compilación normal.
- Las ediciones guardadas y sus referencias no se deben modificar al cambiar el banco. La migración de copias antiguas se verifica aparte.
