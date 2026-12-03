# R29: aceptación pública, importación local y archivo histórico

La publicación requiere aceptación técnica con los bancos reales. La
certificación filológica sigue pendiente (`productionCertified: false`).
La compilación local genera `dist-candidate` y la publicación de Pages toma
los archivos exactos de la candidata pública ya probada.

## Compilación candidata sin fuente privada

Con el JSON público extraído del ZIP PAU y su huella verificada:

```sh
SCRINIUM_PUBLIC_R29_BANK=/ruta/banco-R29-public-pau.json npm run build
THESAURUS_CANDIDATE=1 node scripts/serve.mjs
```

La fuente privada original no debe entrar en un repositorio ni en un runner
público. La candidata queda en dist-candidate. Para comprobarla:

```sh
THESAURUS_CANDIDATE=1 SCRINIUM_ACCEPTANCE_SCOPE=public-pau \
  SCRINIUM_ACCEPTANCE_PRIVATE_JSON=/ruta/banco-R29-local.json \
  npx playwright test --config playwright.candidate.config.mjs
```

## En el navegador

- El banco PAU de la candidata pública incorpora las 814 fichas.
- En Banco > Importación y administración > Importar auditoría privada R29,
  selecciona el JSON local descomprimido. No selecciones el ZIP.
- La aplicación comprueba la huella exacta, guarda el archivo en CacheStorage
  local y realiza una migración aditiva con diario y copia de recuperación.
- Los textos propios existentes no se sobrescriben. El archivo auditado se
  utiliza solo con latín idéntico. Los textos retirados de R16 no se resucitan.
- El archivo privado nunca se solicita a un servidor ni integra el artefacto
  público. Los registros docentes siguen sujetos a las preferencias de
  sincronización y de copias de seguridad ya existentes.
- La auditoría almacenada localmente no forma parte de las copias ordinarias.
  Conserva el JSON fuera del navegador; si se elimina la caché o se cambia
  de dispositivo, vuelve a importarlo. Una falta del archivo no causa un
  cambio silencioso al banco público.

## Cuadernos históricos

Si has creado cuadernos con R16–R18, importa también la auditoría histórica
R16 exacta desde el botón Importar auditoría histórica antes de actualizar.
Se conserva el programa original; no se exige retrospectivamente la nueva
matriz de R29. Los cuadernos nuevos guardan la huella de su auditoría.
Si no es posible validar una edición, se bloquea la migración sin borrar
datos. Si creaste un cuaderno público R29, conserva también ese JSON.

La prueba sintética de navegador verifica transacciones reales de IndexedDB.
Las pruebas del banco completo exigen los archivos reales fuera del repo.
No presentar la prueba sintética como una certificación filológica.

## Publicación técnica

Ejecutar las 21 pruebas WebKit en los tres perfiles con
`playwright.r29-real.config.mjs`, primero desde la compilación pública y
luego desde la local. Archivar **la compilación pública probada**, antes de
generar la privada, y calcular su SHA-256. Mantener el JSON privado, la
auditoría histórica y los resultados de navegador fuera de GitHub.

Al publicar desde `main`, el flujo de Pages recibe el identificador del
archivo público en Releases, el SHA-256 del archivo y el commit probado.
Comprueba que el árbol de `main` y el del commit probado son idénticos,
verifica el archivo descargado y comprueba la huella y alcance de su banco.
Pages recibe esos archivos sin recompilarlos.
