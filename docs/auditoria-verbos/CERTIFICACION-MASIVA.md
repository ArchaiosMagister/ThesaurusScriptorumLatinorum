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
