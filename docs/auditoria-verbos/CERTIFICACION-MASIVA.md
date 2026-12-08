# Certificación masiva verbal (solo rama de auditoría)

El procedimiento recorre las 9.673 identidades Collatinus sin tocar el motor, los bancos, los editores ni los datos del usuario. Mantiene el registro manual como autoridad y almacena el resultado de reglas en un registro separado. No confunde una certificación algorítmica reproducible con una revisión filológica humana ni con la validación contextual de un análisis.

## Regla 1

* Identidad única, sin filas duplicadas, discrepancia de motores ni marcas de paradigma restringido. Identificador Gaffiot único en el JSON fijado; homógrafos no resueltos quedan fuera.
* Cabecera inicial estructurada con infinitivo, perfecto y supino explícitos, o perfecto perifrástico e infinitivo deponente. No se fabrican ausencias ni se interpreta un participio de futuro como supino. Se conservan el orden y las alternativas de Gaffiot.
* Expansión anclada en el lema, única entre las formas reales de Collatinus, con concordancia de todas las cantidades explícitas de la cabecera. Los prefijos y las cantidades no expresadas siguen siendo los del motor, no se proclaman verificados independientemente. Las variantes ortográficas ambiguas y las cantidades contradictorias se excluyen.
* Corroboración completa por PrinParLat (una misma flexema, sin mezclar paradigmas) o por Lewis & Short, sin discrepancia identificada. La celda neutra de participio de PrinParLat no constituye un testimonio de supino: la autoridad de la tercera parte es Gaffiot. Los casos con las cuatro fuentes se distinguen de los que tienen tres; un Lewis & Short no interpretable no se cuenta como confirmación.
* Comparación de la regla con los registros manuales admisibles como control de regresión; una discrepancia léxica, de identidad o de conjugación bloquea la instantánea. Los registros manuales no se sustituyen.
* El resultado se vincula a la huella SHA-256 del registro manual y se recompone a partir de las fuentes fijadas en el flujo. Solo se registran formas de Collatinus, identificadores Gaffiot/L&S y el nombre de la regla; no se redistribuyen formas de PrinParLat.
* La cola completa de excepciones se genera localmente, ordenada por frecuencia PAU. El informe público contiene únicamente estadísticas y las principales identidades pendientes, no textos del corpus.

No es una autorización de publicación ni de integración en producción. La cobertura se mide sobre lecturas de identidad léxica única, no sobre todas las lecturas verbales contextuales. La instantánea automática se incorpora a esta rama únicamente si supera el control de formato e identidad y se puede recalcular con idéntico resultado.

## Resultado de la primera ejecución integral

La ejecución [48093245564](https://github.com/ArchaiosMagister/ThesaurusScriptorumLatinorum/actions/runs/48093245564) terminó con éxito: 9.673 identidades censadas, 579 revisadas manualmente conservadas, 1.886 nuevas certificadas por regla y 7.208 pendientes. Desglose: 1.193 con cuatro fuentes, 688 con Gaffiot, Collatinus y PrinParLat sin contradicción identificada, cinco con Gaffiot, Collatinus y Lewis & Short. Los 403 casos manuales elegibles coinciden en identidad, conjugación y formas cuantificadas. En PAU se alcanzan 1.036 identidades formateables (570 manuales y 466 automáticas), equivalentes a 6.685 de 7.382 lecturas léxicas únicas potencialmente verbales. La instantánea compacta contiene únicamente las formas originales del motor y referencias de fuente; la primera prueba fallida era un error del dato sintético de prueba (cambiaba a por e en vez de cambiar su cantidad), corregido sin relajar la regla. Quedan fuera las cabeceras incompletas, discrepancias y modelos especiales; no se certifica el resto por analogía.
