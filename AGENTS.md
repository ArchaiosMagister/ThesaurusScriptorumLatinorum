# Scrinium

- `app/` contiene la portada, la PWA, las copias y la sincronización. `scripts/build.mjs` compila en `dist/` y adapta los motores versionados en `vendor/cuaderno` y `vendor/examinator`. Edita los fuentes. Si cambias archivos versionados de los motores, ejecuta `npm run vendor:seal`.
- `data/pau/bank.json` es la fuente canónica del banco PAU cerrado, con 1.194 textos visibles, 87 conceptos y ninguna valoración pendiente. Conserva los pasajes, los alias de las opciones comunes y la programación acordada de Latín II. Los criterios de selección del creador operan sobre las plazas válidas y las cuotas de esa programación.
- Mantén los formatos existentes de IndexedDB, registros docentes, cuadernos, exámenes, copias y Dropbox. Los cuadernos y exámenes conservan sus propias copias de los pasajes. La migración del banco protege el espacio personal.
- Usa Node.js 22 o superior. Instala con `npm ci`, ejecuta `npm test` y `npm run build`. Para probar la compilación local, usa `node scripts/serve.mjs`. Reproduce los flujos afectados en WebKit, incluyendo iPad y móvil cuando cambie la interfaz. Los workflows documentan los comandos de integración y del banco docente.
- Publica desde `main` mediante el workflow de GitHub Pages después de validar la compilación. Separa los cambios por alcance y verifica que el banco canónico permanece intacto en cambios de aplicación.
