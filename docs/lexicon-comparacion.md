# Análisis latino de Scrinium · Comparación de C34

En **50 pasajes nuevos** del banco PAU, el motor combinado de Examinator y Cuadernos coincidió con **27 de 35 infinitivos** anotados. La versión publicada C32 reconocía 23 y el lector latino sin integración, 15. Cuatro pasajes mejoraron en este indicador y ninguno perdió aciertos. Solo 24 de los 50 pasajes incluían algún infinitivo anotado que se pudiera comparar palabra por palabra.

| Método | Infinitivos de 35 | Participios de 52 | Formas personales de 201 | Total de 288 | Con lema | Con entrada y glosa |
|---|---:|---:|---:|---:|---:|---:|
| Lector latino | 15 | 49 | 182 | 246 | 1828 | 1793 |
| Lexicon por separado | 23 | 48 | 180 | 251 | 1807 | 1796 |
| Examinator C32 | 23 | 49 | 182 | 254 | 1828 | 1793 |
| Examinator C34 | 27 | 50 | 182 | 259 | 1829 | 1829 |
| Cuadernos C34 | 27 | 50 | 182 | 259 | 1829 | 1829 |

La última muestra reúne 43 textos en prosa y 7 en verso, con 1.836 palabras computables. En un pasaje se excluyó una palabra entre corchetes, que las aplicaciones omiten al analizar el texto. Las cifras de las dos últimas columnas cuentan apariciones, incluidas las repeticiones.

**Alcance de la medición.** El banco permite comprobar ciertos rasgos verbales, pero no ofrece una resolución filológica completa de todos los homónimos, nombres o sentidos. El resultado de 259 sobre 288 mide coincidencias en las categorías indicadas. Tampoco mide todos los posibles falsos positivos de infinitivo. Una entrada con glosa supera un filtro de campos vacíos, signos y marcas como `adj`, `+ ind` o `1`. No implica que sea la mejor traducción en el pasaje.

## Qué cambió y dónde sigue fallando

- En *ut solet aer purpureus fieri*, la forma *fieri* pasa de imperativo a infinitivo. El enunciado de *fio* respalda la lectura y el motor conserva la alternativa. En *tribuere noluit* reconoce el infinitivo antes del regente.
- En *bellum Creticum ortum est* se selecciona *orior* frente al sustantivo *ortus*. En *his rebus comparatis* el participio concuerda con *rebus*. En este último caso la glosa genérica del diccionario sigue necesitando revisión para expresar el sentido de «preparar».
- En *ad flumen Tamesim* se recupera el acusativo del Támesis a través de la variante *Tamesem*. También se reconoce *Cn.* como prenombre delante de *Domitius*.
- Quedan ocho infinitivos sin resolver en seis pasajes. Son *candescere*, *transiri*, *cedere*, *trahere*, *traducere*, *vitare*, *resistere* y *cadere*. Los tres últimos dependen de *meum fuit officium* en una misma oración.
- Quedan siete formas sin lema ni glosa. Son *transiri*, *Ptolomaei*, *Ptolomaeus*, *vlim*, *Polypoetem*, *cicumsistens* y *norat*. Se conservan las grafías originales del banco.

## Cómo se obtuvo la muestra

Se partió de las 1.157 fichas distintas del banco docente. El [sorteo reproducible](../scripts/compare-latin.mjs) ordena los identificadores por la huella SHA-256 de una semilla y el identificador. Se excluyeron los lotes anteriores y los pasajes que compartían ocho palabras consecutivas normalizadas con uno ya seleccionado. El lote inicial se conserva tal como se sorteó en la primera comparación.

La referencia de Examinator es [C32](https://github.com/ArchaiosMagister/ThesaurusScriptorumLatinorum/commit/5b5dbe0e76afefefcde37aa5c0f6b4eb7a6dc894). Se ejecutaron en navegador el lector latino original, Lexicon por separado y la integración C32 con sus mismos recursos. Los resultados nuevos proceden de las llamadas reales de ambos módulos de Scrinium. La prueba comprueba palabra, posición y selección. Los dos navegadores coincidieron en la huella de las lecturas, enunciados y traducciones del último lote.

El [recuento](../scripts/score-latin.mjs) empareja las formas con testimonios de presencia confirmada por identificador y posiciones exactas. Se exige una única etiqueta verbal comparable en ese intervalo. Las anotaciones pluriverbales quedan fuera. En las formas personales se compara el sistema de tiempos, el modo y la voz. En infinitivos y participios se compara el tiempo y la voz, teniendo en cuenta los deponentes. Las discrepancias pueden incluir diferencias entre el criterio de anotación y el del diccionario.

## Resultados antes y después de revisar los ejemplos

| Lote de 50 | Lector | Lexicon | C32 | Primera medición del combinado | Repetición con C34 |
|---|---:|---:|---:|---:|---:|
| Control anterior | 13/25 | 14/25 | 14/25 | — | 25/25 |
| Primer lote nuevo | 17/41 | 19/41 | 19/41 | 32/41 | 41/41 |
| Segundo lote nuevo | 22/42 | 27/42 | 28/42 | 39/42 | 42/42 |
| Último lote nuevo | 15/35 | 23/35 | 23/35 | 27/35 | 27/35 |

Los resultados son aciertos de infinitivo. Los controles conocidos sirvieron para ajustar las reglas. Por eso las cifras de 25/25, 41/41 y 42/42 no se suman a la estimación independiente. El segundo lote reveló la sobreinterpretación de *erat portentum* como pasiva y una coordinación de tres infinitivos de Virgilio.

La [versión sorteada](https://github.com/ArchaiosMagister/ThesaurusScriptorumLatinorum/commit/7c4b6412cd633b83aeaf3c974180b613b4cb62e3) obtuvo 27/35 en el último lote. Al revisar las diferencias se detectó una regresión en *cum triumphi dies advenit*. La [protección de concordancia](https://github.com/ArchaiosMagister/ThesaurusScriptorumLatinorum/commit/0af6ff286fbfcc4f36327ea711dc173073140f71) conserva *dies* como nominativo singular. En las 200 fichas repetidas solo cambió esa lectura. Se mantuvieron todas las cifras de la tabla.

## Tiempo de espera en Cuadernos

Al incorporar un primer texto en un cuaderno vacío, dos comprobaciones remotas superaron los cinco segundos. Cuadernos ahora inicia el lector y Lexicon en paralelo al solicitar el análisis, y conserva la respuesta del lector si Lexicon falla. Se mantuvo el límite de la prueba. La repetición de los 50 pasajes produjo en ambos navegadores exactamente la misma huella que la versión anterior al cambio de carga.

Tiempos locales desde «Añadir al cuaderno» hasta el cierre del formulario en tres perfiles nuevos por configuración. Se usó el texto corto de la prueba de incorporación de ejercicios de [Cuadernos](../tests/latin-context.spec.mjs). Son mediciones locales en dispositivos simulados y pueden variar según el equipo.

| Configuración | Mediana inicial | Mediana en paralelo |
|---|---:|---:|
| Chromium en iPad | 1,94 s | 0,91 s |
| WebKit en escritorio | 2,03 s | 1,23 s |

## Detalle del último sorteo

Las dos columnas de aciertos se refieren a los infinitivos. Las últimas columnas permiten localizar por separado los errores de análisis y los huecos de vocabulario.

| Ficha | Palabras | Infinitivos | C32 | C34 | Infinitivos pendientes | Sin lema |
|---|---:|---:|---:|---:|---|---|
| pau.cv.2017.julio.a | 35 | 0 | 0 | 0 | — | — |
| R30-doc-32-p01-B | 29 | 0 | 0 | 0 | — | — |
| pau.national.archive.baleares-2017-ordinaria.a | 42 | 1 | 1 | 1 | — | — |
| pau.national.ampliacion.65b81a655aa258588a8a-p01-l014 | 35 | 1 | 1 | 1 | — | — |
| pau.national.r30.murcia-2017-ordinaria.b | 27 | 2 | 0 | 1 | candescere | — |
| pau.national.ampliacion.70943b22281333694bf3-p01-l038 | 44 | 0 | 0 | 0 | — | — |
| pau.national.ampliacion.2ab20b735f698399dee9-p02-l013 | 28 | 1 | 0 | 0 | transiri | transiri |
| r30.candidate.la-rioja-2021-extraordinaria.a | 31 | 2 | 1 | 1 | cedere | — |
| pau.national.r30.murcia-2017-extraordinaria.b | 22 | 0 | 0 | 0 | — | — |
| pau.national.r30.murcia-2024-ordinaria.b | 26 | 1 | 1 | 1 | — | — |
| pau.national.ampliacion.f9df1bde1d2f80284d43-p01-l016 | 38 | 0 | 0 | 0 | — | — |
| pau.national.ampliacion.43c2bc67f21491cd4bd2-p01-l013 | 46 | 0 | 0 | 0 | — | — |
| pau.national.archive.andalucia-2024-ordinaria.1 | 25 | 1 | 1 | 1 | — | — |
| pau.national.ampliacion.172336ca04f02291f302-p01-l017 | 49 | 1 | 1 | 1 | — | — |
| pau.national.ampliacion.81b8d865fb42d970f1f7.recovered.b | 25 | 0 | 0 | 0 | — | — |
| pau.cv.2013.julio.a | 35 | 0 | 0 | 0 | — | Ptolomaei, Ptolomaeus |
| pau.national.ampliacion.e66b80edc6dfe4e26302-p01-l016 | 31 | 3 | 3 | 3 | — | — |
| pau.r30.madrid.2006.extraordinaria.b | 41 | 0 | 0 | 0 | — | — |
| R30-doc-02-p03-B | 46 | 1 | 0 | 0 | trahere | — |
| pau.cv.2012.septiembre.a | 35 | 0 | 0 | 0 | — | — |
| pau.national.ampliacion.649b6f5ad6d235133e82-p03-l020 | 45 | 0 | 0 | 0 | — | — |
| pau.national.ampliacion.39eeb372428181e4a702-p01-l015 | 32 | 1 | 0 | 1 | — | — |
| pau.national.r30.murcia-2010-extraordinaria.a | 36 | 0 | 0 | 0 | — | — |
| pau.cv.2010.junio.a | 34 | 1 | 1 | 1 | — | — |
| pau.national.archive.baleares-2018-ordinaria.b | 47 | 1 | 1 | 1 | — | — |
| R30-doc-27-p04-A.2 | 33 | 1 | 1 | 1 | — | — |
| R30-doc-03-p03-B | 41 | 1 | 1 | 1 | — | — |
| pau.national.ampliacion.c5b98fdfc4b948555521-p01-l019 | 34 | 1 | 1 | 1 | — | vlim |
| pau.national.ampliacion.6ffc7b504b5057c6fa61-p01-l013 | 47 | 1 | 1 | 1 | — | Polypoetem |
| pau.national.seed.canarias-2025-ordinaria.b | 45 | 0 | 0 | 0 | — | — |
| R30-doc-04-p04-B | 35 | 0 | 0 | 0 | — | — |
| R30-doc-20-p02-A.1 | 31 | 1 | 1 | 1 | — | — |
| pau.cv.2015.julio.a | 34 | 0 | 0 | 0 | — | cicumsistens |
| pau.r30.madrid.2007.extraordinaria.b | 32 | 0 | 0 | 0 | — | norat |
| r30.candidate.la-rioja-2020-ordinaria.a | 28 | 1 | 1 | 1 | — | — |
| R30-doc-00-p03-B | 43 | 0 | 0 | 0 | — | — |
| pau.national.seed.cantabria-2026-ordinaria.1 | 46 | 0 | 0 | 0 | — | — |
| pau.national.r30.murcia-2013-ordinaria.b | 24 | 0 | 0 | 0 | — | — |
| pau.national.ampliacion.75503037080626049578-p02-l013 | 43 | 3 | 1 | 2 | traducere | — |
| pau.national.ampliacion.e791779fc37754879c1f-p02-l023 | 35 | 2 | 2 | 2 | — | — |
| pau.national.r30.murcia-2022-extraordinaria.a | 27 | 0 | 0 | 0 | — | — |
| pau.national.seed.madrid-2025-ordinaria.b | 42 | 0 | 0 | 0 | — | — |
| pau.national.ampliacion.c04d2c9c6023e3f255fc-p01-l019 | 33 | 3 | 0 | 0 | vitare, resistere, cadere | — |
| pau.national.ampliacion.3e7748eae2d18d086e2a-p01-l020 | 44 | 3 | 2 | 3 | — | — |
| pau.cv.2025.julio.reserva.b | 38 | 0 | 0 | 0 | — | — |
| pau.national.ampliacion.5ffbf4592ebf42c9e9d9-p03-l015 | 49 | 0 | 0 | 0 | — | — |
| pau.national.archive.baleares-2014-extraordinaria.b | 45 | 1 | 1 | 1 | — | — |
| pau.r30.madrid.2019.extraordinaria.b | 37 | 0 | 0 | 0 | — | — |
| pau.r30.madrid.2010.extraordinaria.b | 41 | 0 | 0 | 0 | — | — |
| pau.national.ampliacion.39d10a0634cf8b76add0-p02-l015 | 45 | 0 | 0 | 0 | — | — |

## Reproducción

Con un clon que contenga el historial de C32 y el código de la revisión `0af6ff2`, Node.js 22 o superior, Chromium y WebKit de Playwright disponibles y el puerto local 8125 libre, ejecutar desde la raíz de Scrinium.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
SCRINIUM_TEACHING_CANDIDATE=1 npm run build
directorio=$(mktemp -d)
node scripts/compare-latin.mjs > "$directorio/chromium.jsonl"
node scripts/compare-latin.mjs --webkit > "$directorio/webkit.jsonl"
node scripts/score-latin.mjs "$directorio/chromium.jsonl" "$directorio/webkit.jsonl"
```

Las opciones `--previous`, `--diagnostic` y `--validation` seleccionan los tres controles en orden cronológico. Para reproducir las primeras mediciones de los dos primeros lotes nuevos se puede usar el comando sin opción en las revisiones `12e4d1f` y `c9bdd68`, respectivamente. Los archivos temporales contienen las salidas íntegras. El informe solo conserva las cifras, los identificadores y la huella.

Huella de la última comparación en ambos navegadores

`d472ad82b8992b8073675fcd4149f373e554527438969eedcc0f47444d1b8a25`
