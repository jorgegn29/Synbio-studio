# CellForge · revisión funcional y ampliación de decisiones

Revisión ejecutada el 12 de noviembre de 2026 sobre el código del workspace.

## Resultado

- Batería general `npm test`: **208 pruebas, 207 aprobadas, 0 fallos y 1 omitida**. La omitida corresponde a una integración de red externa con AlphaFold DB y no se presenta como verificada en esta revisión.
- Batería específica `npm run test:cellforge`: **41 pruebas aprobadas**, incluyendo el tamaño máximo de 864 muestras y los nuevos análisis de transiciones, Pareto y rutas.
- Tres recorridos de interfaz Electron: **62 comprobaciones aprobadas** (21 de CellForge, 24 de Continuum y 17 del navegador de decisiones).
- Exportaciones reales de decisión JSON, paisaje JSON y PNG: completadas y comprobadas mediante lectura de los archivos.
- El recorrido de decisiones registró **0 errores de ejecución** en su captura de consola.

Estos resultados describen las pruebas ejecutadas; no constituyen una garantía de ausencia de cualquier fallo en todos los equipos, modelos o datos posibles.

## Correcciones y controles añadidos

- Los controles sin datos conservan su estado deshabilitado; el contenedor general ya no los habilita accidentalmente.
- La reproducción comunica su estado real al detenerse, mover un deslizador o seleccionar una muestra. El recorrido de rutas se verifica esperando un cambio de muestra, sin presuponer una frecuencia de dibujo fija en ventanas ocultas.
- Abrir el paisaje selecciona una muestra del paisaje y no mantiene un resultado activo distinto como lectura de la superficie.
- Un nuevo cálculo de exploración se reconoce aunque utilice las mismas entradas y huella que el anterior.
- Los límites vacíos y los tamaños cero de malla se rechazan en lugar de activar valores por defecto silenciosos.
- Una capacidad barrida que cruza un límite conservado se clasifica como incompatibilidad de restricciones; los errores numéricos siguen siendo una categoría distinta.
- Los coeficientes estequiométricos cero no crean conexiones espaciales ficticias.
- La pérdida de contexto WebGL cambia al modo de proyección compatible. También se verifican la reutilización del renderer y la retirada de la escena al cambiar de pestaña.
- Los expedientes se validan antes de cambiar el caso; sus resultados guardados se descartan y se recalculan. Los archivos inválidos conservan las entradas previas.

## Funciones nuevas comprobadas

El navegador de decisiones permite fijar un umbral, detectar transiciones de la malla, ordenar muestras por distancia discreta a una muestra excluida y encontrar compromisos de Pareto respetando direcciones declaradas por parámetro. No mezcla unidades mediante una suma de puntuaciones.

La comparación A/B calcula cambios de flujos y sentidos sobre dos soluciones óptimas concretas. No inventa diferencias numéricas si falta una solución óptima. Su contraste se puede consultar en la red 3D.

Las rutas conectan muestras adyacentes que cumplen el umbral, incluso entre capas. Se verifican rutas mínimas, rutas con penalización de saltos del objetivo, barreras, extremos excluidos y origen igual a destino. No se interpretan como tiempo celular ni como una intervención experimental.

El límite de admisión utiliza una tolerancia numérica relativa de 10⁻⁸. Los márgenes, rutas y frentes se refieren a la malla calculada y no certifican estados intermedios ni resultados experimentales.

## Evidencias y repetición

```text
npm test
npm run test:cellforge
npm run test:cellforge:electron
npm run test:cellforge:continuum
npm run test:cellforge:decisions
```

Registros generados en esta revisión:

- `tmp/cellforge-full-tests.log`
- `tmp/cellforge-smoke.json`
- `tmp/cellforge-continuum-smoke.json`
- `tmp/cellforge-decision-smoke.json`
- `tmp/cellforge-decision-exports/`
- `tmp/cellforge-decision-live.jpg`

Los recorridos Electron utilizan perfiles temporales independientes de la sesión del usuario. La comprobación visual en la interfaz abierta incluyó una comparación de E. coli entre 1,26677 y 1,75082 h⁻¹, con un cambio del objetivo de 0,48405 h⁻¹ y una ruta de dos pasos entre muestras que cumplen el umbral elegido.
