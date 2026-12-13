# Scrinium · Inventario de bibliotecas incorporadas

Revisión de solo lectura del árbol de la PR #110 a 13 de diciembre de 2026. El paquete A conserva estas bibliotecas con los mismos bytes que su base. Este inventario complementa los dos informes de npm del repositorio.

## Procedencia

| Archivo de Examinator | Versión | SHA-256 local | Cotejo |
| --- | --- | --- | --- |
| `lib/jszip.min.js` | JSZip 3.10.2 | `7f839b2d4688b845c105ebf5d2f9803075f91ea0fe72bdaac176c3a04dd3d2c1` | Coincide byte por byte con `dist/jszip.min.js` del paquete npm |
| `lib/html2pdf.bundle.min.js` | html2pdf.js 0.14.0 | `ce482fba0e54b109d938e938afa349a49875ded7005a8956f7d1fc299841b1e5` | Coincide con la distribución del tag y del paquete npm después de retirar la referencia final de 48 bytes al mapa de fuentes |

El fichero de licencias de html2pdf.js identifica los módulos distribuidos y se contrastó con el lockfile del tag. El propio bundle declara DOMPurify 3.3.1 y jsPDF 4.0.0. JSZip declara licencia dual MIT o GPL-3.0-or-later. [Distribución de html2pdf.js](https://github.com/eKoopmans/html2pdf.js/releases/tag/v0.14.0) · [Lockfile de html2pdf.js](https://github.com/eKoopmans/html2pdf.js/blob/v0.14.0/package-lock.json) · [JSZip 3.10.2](https://registry.npmjs.org/jszip/3.10.2) · [Lockfile de JSZip](https://github.com/Stuk/jszip/blob/v3.10.2/package-lock.json)

| Distribución | Paquetes y versiones contrastados |
| --- | --- |
| html2pdf.js | `html2pdf.js@0.14.0`, `@babel/runtime@7.28.4`, `canvg@3.0.11`, `core-js@3.47.0`, `dompurify@3.3.1`, `fast-png@6.4.0`, `fflate@0.8.2`, `html2canvas@1.4.1`, `iobuffer@5.4.0`, `jspdf@4.0.0`, `pako@2.1.0`, `performance-now@2.1.0`, `raf@3.4.1`, `rgbcolor@1.0.1`, `stackblur-canvas@2.7.0`, `svg-pathdata@6.0.3` |
| JSZip | `jszip@3.10.2`, `core-util-is@1.0.2`, `immediate@3.0.6`, `inherits@2.0.3`, `isarray@1.0.0`, `lie@3.3.0`, `pako@1.0.5`, `process-nextick-args@1.0.7`, `readable-stream@2.3.6`, `safe-buffer@5.1.1`, `setimmediate@1.0.5`, `string_decoder@0.10.31`, `util-deprecate@1.0.2` |

## Resultado de la consulta de avisos

OSV devolvió 33 coincidencias de versión para 29 pares de paquete y versión consultados. Las coincidencias se refieren a los paquetes incorporados. La exposición de una función de Scrinium depende de qué código de la biblioteca se ejecuta y con qué entradas. [OSV](https://osv.dev/)

| Paquete | Avisos | Ruta observada en Scrinium |
| --- | ---: | --- |
| DOMPurify 3.3.1 | 23 | Examinator entrega un elemento DOM construido a partir de su plantilla de impresión a html2pdf.js. El modo de entrada por cadena del bundle pasa por DOMPurify. Esta revisión estática acreditó la forma de entrada del exportador y deja pendiente la revisión completa de las opciones y subrutas del bundle. [Avisos de DOMPurify](https://github.com/cure53/DOMPurify/security/advisories) |
| jsPDF 4.0.0 | 9 | La ruta ordinaria rasteriza la página a JPEG y llama a `output('blob')`. Los avisos críticos seleccionados afectan salidas que abren una ventana y la API `addJS`, distintas de las llamadas del exportador. La corrección de esos dos avisos figura en 4.2.1 y 4.2.0, respectivamente. [Salida en una ventana](https://github.com/parallax/jsPDF/security/advisories/GHSA-wfv2-pwc8-crg5) · [API addJS](https://github.com/parallax/jsPDF/security/advisories/GHSA-9vjf-qc39-jprp) |
| fflate 0.8.2 | 1 | El aviso se refiere a la lectura ZIP64 en `unzipSync` y registra 0.8.3 como corrección de esa serie. La exportación PDF genera datos de imagen y la exportación Word de Examinator crea un ZIP por medio de JSZip. [Aviso de fflate](https://osv.dev/vulnerability/GHSA-px8p-9vwx-vf98) |

Los restantes 26 pares devolvieron cero avisos en esa consulta. Los dos informes de npm de A también devolvieron cero, con el alcance de sus lockfiles.

El registro publicó como versiones actuales jsPDF 4.2.1, DOMPurify 3.5.1 y fflate 0.8.4. OSV devolvió cero avisos para esos tres pares en la misma consulta. Estas versiones sirven para preparar una candidata de sustitución. [jsPDF 4.2.1](https://registry.npmjs.org/jspdf/4.2.1) · [DOMPurify 3.5.1](https://registry.npmjs.org/dompurify/3.5.1) · [fflate 0.8.4](https://registry.npmjs.org/fflate/0.8.4)

El punto de partida reproducible para una sustitución es el bundle de html2pdf.js 0.14.0 cotejado con su tag. La verificación requiere fijar las dependencias, conservar los avisos de licencia, auditar el lockfile de la distribución resultante y recorrer la exportación Word/PDF y la carga sin conexión. El cotejo de las pruebas A/B con ligaduras, la página PDF y los documentos Word de la PR #110 queda registrado en el informe de validación.
