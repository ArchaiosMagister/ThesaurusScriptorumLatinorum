# Eulexis — procedencia y condiciones
Implementación para navegador: genuensis/lector-griego, revisión e3ca505b0e028af68a800673f5dc4565b0b05104, https://github.com/genuensis/lector-griego. Permiso de reutilización del autor comunicado por el titular de este proyecto. Se conserva greek.js sin modificar; fuente y huellas en source-manifest.json.

Tablas de formas analizadas: Eulexis de Philippe Verkerk (Biblissima), versión residente bajo GNU GPL v3, a partir de Diogenes (Peter J. Heslin) y Perseus/Morpheus. Fuentes: https://github.com/PhVerkerk/Eulexis_off_line ; https://outils.biblissima.fr/fr/eulexis/doc/ ; https://github.com/PerseusDL/morpheus (CC BY-SA 3.0, https://creativecommons.org/licenses/by-sa/3.0/). Se conserva licencia GPL del proyecto original. La versión web antigua de Eulexis tenía otras condiciones; no se importa su código ni sus diccionarios.

El lector upstream también incluye glosas españolas, enunciados y régimen derivados de Perseus, Bailly y LSJ. No se copian esos campos: el importador conserva únicamente identificador y Betacode de los lemas, con el resto vacío y frecuencia a cero. No se copia ni modifica el corpus Bailly. Se mantienen los archivos de formas, morfología y metadatos exactos. El worker devuelve candidatos, no elige un lema ni proporciona definiciones de otra fuente.

Importación única, explícita, no parte del build:
    node scripts/prepare-eulexis.mjs .lexicon-local/eulexis
    node scripts/audit-eulexis.mjs .lexicon-local/eulexis

Se verifican tamaño y SHA Git de cada recurso del origen fijado. El directorio resultante es local y no se sube a GitHub ni se incluye en Pages. El motor y worker usan solo recursos de su propio directorio en tiempo de ejecución. Más adelante se empaquetará el conjunto morfológico autorizado como recurso instalable independiente; no integrar en la interfaz todavía. Esta fase prueba adquisición y análisis locales, no persistencia del navegador/iPad.

## Adaptación de Lexicon Core
`greek-tagged.js` deriva del `greek.js` original conservado sin cambios. Única modificación funcional: añade a cada análisis de forma el índice y la etiqueta morfológica originales, para no perder rasgos en la presentación castellana. Se mantiene GNU GPL v3 y la atribución upstream. El empaquetador y la prueba verifican esta diferencia exacta. La versión original sigue disponible para reproducir las auditorías y el importador.
