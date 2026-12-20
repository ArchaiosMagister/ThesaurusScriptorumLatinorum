# Motor de traducción experimental

- Bergamot Translator, paquete `@browsermt/bergamot-translator@0.4.9`, MPL-2.0: https://github.com/browsermt/bergamot-translator (código fuente, instrucciones de compilación y licencia: https://github.com/browsermt/bergamot-translator/blob/main/LICENSE).
- Modelos tiny de Mozilla Firefox Translations (fr→en y en→es), fijados a la revisión e7957fc407441a5e3e35bbcbf9d60d9b35764618: https://github.com/mozilla/firefox-translations-models/tree/e7957fc407441a5e3e35bbcbf9d60d9b35764618/models/tiny. Licencia MPL-2.0: https://github.com/mozilla/firefox-translations-models/blob/e7957fc407441a5e3e35bbcbf9d60d9b35764618/LICENSE.

La preparación descarga los archivos originales, comprueba los seis SHA-256 Git LFS y crea recursos locales. La traducción usa inglés como lengua intermedia. Está integrado de manera experimental en la interfaz, cuando los recursos generados se sirven desde el mismo origen. No se certifica su funcionamiento en iOS. Los recursos generados no contienen entradas del Gaffiot. No se redistribuyen los modelos en el código fuente del repositorio.

La licencia MPL 2.0 completa acompaña el paquete como LICENSE; su texto coincide con ambos repositorios de origen. El código distribuido corresponde al paquete npm sin modificar `@browsermt/bergamot-translator@0.4.9`; el paquete original y su integridad se identifican en `experimental/bergamot-models.json`. Fuentes y modelos: los enlaces anteriores.
