/* ============================================================================
   SynBio Studio — Centro de Aprendizaje & Tutoriales
   
   Sistema integral de tutoriales para:
   ① Uso de SynBio Studio (IDE, paneles, herramientas)
   ② Lenguaje BioScript — referencia completa para programar la vida
   ③ Biología Sintética — conceptos, circuitos, dispositivos
   ④ Proyectos guiados paso a paso
   
  Versión: 2.0.0 — Mayo 2026
   ============================================================================ */
'use strict';

window.SynBioTutorials = (function () {

  /* ═══════════════════════════════════════════════════════════════════════
     CHAPTERS — Estructura del curso completo
     ═══════════════════════════════════════════════════════════════════════ */

  const CHAPTERS = [

    // ═══════════════════════════════════════════════════════════════════
    // PARTE I — SYNBIO STUDIO: LA APLICACIÓN
    // ═══════════════════════════════════════════════════════════════════
    {
      id: 'welcome',
      part: 'I',
      icon: '🏠',
      title: 'Bienvenido a SynBio Studio',
      subtitle: 'Panorama completo del entorno: diseño, operaciones, resultados y documentación',
      duration: '9 min',
      level: 'Fundamentos',
      goals: ['Entender las superficies principales del producto', 'Saber por dónde empezar según tu tarea', 'Ubicar diseño, análisis, operaciones y documentación en una sola vista'],
      tags: ['onboarding', 'ide', 'activity-bar', 'workspace'],
      content: `
<h2>🏠 Bienvenido a SynBio Studio</h2>
<p class="tut-intro">SynBio Studio ya no es solo un editor BioScript con simulación. Hoy funciona como un entorno de trabajo completo para <strong>diseñar, revisar, simular, documentar, operacionalizar y transferir</strong> proyectos de biología sintética sin salir de la misma aplicación.</p>

<div class="tut-callout tut-callout-info">
  <strong>Qué cubre hoy la plataforma</strong><br>
  Diseño de circuitos y secuencias, catálogos curados, compilación multi-salida, simulación, bioseguridad, workbenches visuales, experimentación guiada, gestión de resultados, documentación técnica, revisión colaborativa, terminal científica, Python API y extensibilidad.
</div>

<h3>Barra de actividad y paneles reales</h3>
<p>La Activity Bar es tu mapa operativo. Cada icono abre una superficie distinta del producto y la pestaña de tutoriales debe reflejar exactamente esa realidad, no una versión reducida.</p>
{{ACTIVITY_BAR_OVERVIEW}}

<h3>Perspectivas de trabajo</h3>
<p>Además del layout tipo IDE, SynBio Studio reorganiza parte del flujo en perspectivas orientadas a trabajo real: iteración de diseño, preparación de construcción y análisis experimental.</p>
{{WORKSPACE_PERSPECTIVES_OVERVIEW}}

<h3>Modelo mental del producto</h3>
<table class="tut-table">
  <tr><th>Capa</th><th>Qué pregunta responde</th><th>Superficies principales</th></tr>
  <tr><td><strong>Diseño</strong></td><td>¿Qué estoy construyendo y con qué partes?</td><td>Editor BioScript, SynBio Explorer, Parts, Canvas</td></tr>
  <tr><td><strong>Evaluación</strong></td><td>¿Ese diseño compila, simula y cumple restricciones?</td><td>Output, Problems, Simulación, Bioseguridad, IntelliSense</td></tr>
  <tr><td><strong>Operación</strong></td><td>¿Cómo lo convierto en trabajo ejecutable y trazable?</td><td>Protocol, Opentrons, Lab Run Center, Lab Notebook</td></tr>
  <tr><td><strong>Lectura</strong></td><td>¿Qué me dicen los datos y qué decisión saco?</td><td>Results, Analysis, Atlas Translacional, Design Review</td></tr>
  <tr><td><strong>Extensión</strong></td><td>¿Cómo conecto esto con tooling externo o nuevos flujos?</td><td>SynBio Terminal, Python API, Marketplace, Git/SCM</td></tr>
</table>

<h3>Cómo pensar SynBio Studio sin perderte</h3>
<ul>
  <li><strong>No abras paneles por curiosidad visual</strong>: ábrelos porque responden una pregunta concreta del trabajo.</li>
  <li><strong>La fuente de verdad suele ser el diseño activo</strong>: muchas superficies son vistas o acciones sobre ese diseño, no documentos independientes.</li>
  <li><strong>Un panel rara vez cierra el trabajo completo</strong>: lo normal es pasar por varias superficies y dejar rastro en notebook, review o resultados.</li>
  <li><strong>La pestaña de tutoriales sirve como capa explicativa</strong>: su trabajo es enseñarte cuándo saltar al siguiente panel y qué esperar al hacerlo.</li>
</ul>

<h3>Recorrido recomendado para una primera sesión</h3>
<ol class="tut-steps">
  <li><strong>Abre o crea un diseño</strong> desde la pantalla de bienvenida o desde SynBio Explorer.</li>
  <li><strong>Define el circuito en BioScript</strong> y usa IntelliSense para partir de componentes reales.</li>
  <li><strong>Compila y lee salidas</strong> en Output, LLVM IR, SBOL/SBML, protocolo, costes y análisis.</li>
  <li><strong>Salta a la superficie adecuada</strong>: Canvas para arquitectura, Simulación para comportamiento, Bioseguridad para screening, Results para datos o Lab Run Center para ejecución.</li>
  <li><strong>Documenta y revisa</strong> en Lab Notebook, Design Review y la propia pestaña de tutoriales cuando quieras convertir una operación en un flujo repetible.</li>
</ol>

<h3>Ejemplos de ruta según objetivo</h3>
<table class="tut-table">
  <tr><th>Si quieres...</th><th>Empieza aquí</th><th>Siguiente salto razonable</th></tr>
  <tr><td>Diseñar una variante nueva</td><td>Explorer o Editor</td><td>Canvas, Simulación, Bioseguridad</td></tr>
  <tr><td>Entender un programa complejo ya existente</td><td>Mapa Vivo</td><td>Workflows, Editor, Review</td></tr>
  <tr><td>Preparar ejecución de laboratorio</td><td>Protocol / Opentrons / Lab Run Center</td><td>Lab Notebook, Results</td></tr>
  <tr><td>Explicar resultados o defender una decisión</td><td>Results o Atlas Translacional</td><td>Design Review, documentación, release</td></tr>
</table>

<div class="tut-code-block">
<div class="tut-code-title">📄 Un primer circuito mínimo, pero ya operativo</div>
<pre><span class="cm">// Diseño simple para recorrer editor, compilación y paneles</span>
<span class="kw">circuit</span> <span class="fn">HelloGFP</span> {
    <span class="kw">organism</span>: <span class="type">E_coli</span>
    <span class="kw">promoter</span>:   <span class="str">BBa_J23100</span>
    <span class="kw">rbs</span>:        <span class="str">BBa_B0034</span>
    <span class="kw">gene</span>:       <span class="str">BBa_E0040</span>
    <span class="kw">terminator</span>: <span class="str">BBa_B0015</span>
    <span class="kw">biosafety</span>: BSL-1
}

<span class="kw">simulate</span>(HelloGFP, { time: <span class="num">24</span>, method: <span class="str">"gillespie"</span> })</pre>
</div>

<div class="tut-callout tut-callout-success">
  <strong>Lectura correcta del producto:</strong> SynBio Studio no es una sola herramienta grande. Es una constelación de superficies conectadas. Aprender a elegir la correcta para cada momento es tan importante como aprender BioScript.
</div>
      `,
    },

    {
      id: 'ide-panels',
      part: 'I',
      icon: '🖥️',
      title: 'Editor, compilación y panel inferior',
      subtitle: 'Dónde leer cada salida del sistema sin perder el hilo del diseño',
      duration: '12 min',
      level: 'Fundamentos',
      goals: ['Distinguir editor, paneles laterales y panel inferior', 'Saber qué salida consultar según la pregunta', 'Usar la compilación multi-salida como flujo de trabajo real'],
      tags: ['editor', 'compiler', 'outputs', 'bottom-panel'],
      content: `
<h2>🖥️ Editor, compilación y panel inferior</h2>
<p class="tut-intro">El corazón del producto sigue siendo el editor BioScript, pero la comprensión real del diseño ocurre cuando lo conectas con las salidas del compilador, los paneles de simulación y los workbenches de análisis.</p>

<h3>Qué hace el editor realmente</h3>
<ul>
  <li><strong>Escribe y mantiene la fuente de verdad</strong>: BioScript, secuencias o documentos del proyecto.</li>
  <li><strong>Activa ayudas semánticas</strong>: autocompletado, hover, outline, quick fixes y diagnósticos biológicos.</li>
  <li><strong>Sirve de contexto para otras superficies</strong>: tutoriales, workflows, Python API, Canvas y paneles usan el diseño activo para no arrancar vacíos.</li>
</ul>

<h3>Qué pasa cuando compilas</h3>
<ol class="tut-steps">
  <li>El diseño se valida sintáctica y semánticamente.</li>
  <li>Los errores y warnings aparecen primero en Output y Problems.</li>
  <li>Si el diseño es válido, se generan representaciones de compilación, intercambio y operación.</li>
  <li>Esas salidas alimentan pestañas distintas del panel inferior y, en muchos casos, paneles externos como Protocol o Opentrons.</li>
  <li>El valor real no está en “compiló” sino en leer qué cambia entre vistas y qué implicación práctica tiene.</li>
</ol>

<h3>Pestañas del panel inferior</h3>
<p>El panel inferior es donde una misma compilación o revisión se descompone en salidas diferentes. No leas todas siempre; aprende a elegir la adecuada para tu pregunta.</p>
{{BOTTOM_PANEL_OVERVIEW}}

<h3>Cómo interpretar las salidas</h3>
<table class="tut-table">
  <tr><th>Superficie</th><th>Pregunta que responde</th><th>Cuándo abrirla</th></tr>
  <tr><td><strong>Output / Problems</strong></td><td>¿Compila? ¿Qué warnings y errores debo resolver?</td><td>Siempre, antes de confiar en cualquier otra salida</td></tr>
  <tr><td><strong>LLVM IR</strong></td><td>¿Cómo se ha formalizado el diseño a bajo nivel?</td><td>Depuración profunda, validación del compilador, trazabilidad técnica</td></tr>
  <tr><td><strong>SBOL / SBML</strong></td><td>¿Cómo exporto o intercambio el diseño con estándares externos?</td><td>Interoperabilidad, archivado o simulación fuera de la app</td></tr>
  <tr><td><strong>Opentrons / Protocol</strong></td><td>¿Cómo aterrizo el diseño en un flujo wet-lab o robotizado?</td><td>Preparación experimental y automatización</td></tr>
  <tr><td><strong>Cost / Analysis</strong></td><td>¿Cuál es el impacto operativo y qué lectura técnica saco?</td><td>Comparación de variantes, transferencia o priorización</td></tr>
  <tr><td><strong>Terminal / Ports</strong></td><td>¿Qué servicios o procesos están vivos?</td><td>Integraciones, depuración y operación de runtimes</td></tr>
</table>

<h3>Flujo mínimo de lectura</h3>
<ol class="tut-steps">
  <li><strong>Empieza por Problems</strong> si hay cualquier duda de validez.</li>
  <li><strong>Pasa a SBOL/SBML</strong> si la pregunta es de interoperabilidad o estructura formal.</li>
  <li><strong>Abre Protocol u Opentrons</strong> si la siguiente acción es experimental.</li>
  <li><strong>Consulta Cost/Analysis</strong> cuando debas comparar variantes o justificar una elección.</li>
  <li><strong>Usa LLVM IR solo cuando la pregunta sea interna</strong>: compilador, trazabilidad o representación de muy bajo nivel.</li>
</ol>

<h3>Errores frecuentes de interpretación</h3>
<table class="tut-table">
  <tr><th>Error</th><th>Qué suele pasar</th><th>Cómo evitarlo</th></tr>
  <tr><td>Leer solo Output</td><td>Se pierde la lectura estructural u operacional del diseño</td><td>Revisar al menos Problems + una salida de intercambio o laboratorio</td></tr>
  <tr><td>Usar LLVM IR como vista principal</td><td>Se sobrecomplica una pregunta que era de usuario o de biología</td><td>Reservarlo para depuración técnica o validación interna</td></tr>
  <tr><td>Ignorar warnings</td><td>Se compila algo formalmente válido pero biológicamente dudoso</td><td>Tratar warnings como decisiones pendientes, no como ruido</td></tr>
  <tr><td>Ir a wet-lab sin leer Protocol/Cost</td><td>Se pierde trazabilidad o viabilidad operativa</td><td>Revisar siempre ejecución y coste antes de transferir</td></tr>
</table>

<div class="tut-callout tut-callout-info">
  <strong>Compilar no es el final</strong>: en SynBio Studio compilar es abrir un abanico de vistas sobre el mismo diseño. La madurez del trabajo aparece al leer varias de esas vistas juntas.
</div>
      `,
    },

    {
      id: 'explorer-knowledge',
      part: 'I',
      icon: '🧭',
      title: 'SynBio Explorer y base de conocimiento',
      subtitle: 'Toolbox, bibliotecas, organismos y literatura que alimentan el resto del IDE',
      duration: '11 min',
      level: 'Fundamentos',
      goals: ['Saber qué inventarios ya existen en la app', 'Distinguir herramientas, partes, organismos y literatura', 'Usar Explorer como punto de entrada al resto del producto'],
      tags: ['explorer', 'toolbox', 'parts', 'knowledge'],
      content: `
<h2>🧭 SynBio Explorer y base de conocimiento</h2>
<p class="tut-intro">SynBio Explorer es la cabina de distribución del producto. Desde aquí no solo navegas archivos: también accedes al toolbox científico, a las bibliotecas biológicas curadas, a organismos chassis y a literatura de referencia.</p>

<h3>Categorías del toolbox real</h3>
<p>La caja de herramientas se organiza por dominios operativos, no por una lista plana. Esto importa porque cada categoría te lleva a paneles y motores distintos.</p>
{{TOOLBOX_CATEGORY_OVERVIEW}}

<h3>Bibliotecas y catálogos que ya trae la app</h3>
<p>Cuando el tutorial habla de partes, hosts o papers no debería inventar nada: debe apoyarse en los catálogos que SynBio Studio ya expone.</p>
{{KNOWLEDGE_BASE_OVERVIEW}}

<h3>Cómo Explorer alimenta al resto de la app</h3>
<table class="tut-table">
  <tr><th>Si abres...</th><th>Explorer te aporta...</th><th>Por qué importa</th></tr>
  <tr><td><strong>Editor / IntelliSense</strong></td><td>Partes, hosts y contexto de lenguaje</td><td>Reduce escritura ciega y mantiene grounding biológico</td></tr>
  <tr><td><strong>Tool panels</strong></td><td>Entrada rápida a herramientas por dominio</td><td>Convierte una intención general en una operación concreta</td></tr>
  <tr><td><strong>Canvas</strong></td><td>Componentes y relaciones a revisar visualmente</td><td>Ayuda a pasar de inventario a arquitectura</td></tr>
  <tr><td><strong>Results / Atlas</strong></td><td>Contexto de partes, host y objetivo biológico</td><td>Evita leer datos desconectados del diseño</td></tr>
  <tr><td><strong>Tutoriales</strong></td><td>La taxonomía real del producto</td><td>Hace que la documentación no cuente una app distinta</td></tr>
</table>

<h3>Preguntas que Explorer resuelve rápido</h3>
<ul>
  <li><strong>¿Qué herramientas tengo para esta tarea?</strong></li>
  <li><strong>¿Qué partes o hosts existen ya en el catálogo?</strong></li>
  <li><strong>¿Qué papers o referencias acompañan este dominio?</strong></li>
  <li><strong>¿Qué vista debería abrir a continuación?</strong></li>
</ul>

<h3>Cómo usar Explorer con criterio</h3>
<ol class="tut-steps">
  <li><strong>Empieza por la categoría</strong>: diseño, simulación, seguridad, laboratorio, AI/ML, datos o registros.</li>
  <li><strong>Comprueba el contexto biológico</strong>: host, partes disponibles, dependencias y literatura antes de abrir un panel especializado.</li>
  <li><strong>Usa Search y Parts juntos</strong>: Search responde a intención; Parts te da inventario verificable.</li>
  <li><strong>Salta a la superficie correcta</strong>: un resultado de Explorer debe acabar en editor, panel interactivo, Canvas, Results o Lab Run Center, no quedarse en una lista.</li>
</ol>

<div class="tut-callout tut-callout-tip">
  <strong>Regla práctica:</strong> si aún no sabes qué herramienta abrir, empieza en Explorer. Si ya sabes la operación concreta, ve directo al panel especializado.
</div>
      `,
    },

    {
      id: 'program-map-workflows',
      part: 'I',
      icon: '🗺️',
      title: 'Mapa Vivo y workflows guiados',
      subtitle: 'Del panorama estratégico al paso operativo sin salir del IDE',
      duration: '10 min',
      level: 'Intermedio',
      goals: ['Entender para qué sirve el Mapa Vivo del Programa', 'Usar workflows guiados como arranque operativo', 'Relacionar tutoriales con ejecución real'],
      tags: ['program-map', 'workflow', 'orchestration'],
      content: `
<h2>🗺️ Mapa Vivo y workflows guiados</h2>
<p class="tut-intro">No todos los problemas empiezan en el editor. A veces primero necesitas ver el programa, la dependencia entre frentes, la madurez de un run o el siguiente paso recomendado. Para eso existen el Mapa Vivo y los workflows guiados.</p>

<h3>Cuándo abrir cada superficie</h3>
<table class="tut-table">
  <tr><th>Superficie</th><th>Qué resuelve</th><th>Salida esperada</th></tr>
  <tr><td><strong>Mapa Vivo del Programa</strong></td><td>Panorama estratégico, nodos activos, frentes conectados y dependencias</td><td>Orientación, priorización y contexto antes de ejecutar</td></tr>
  <tr><td><strong>Workflows guiados</strong></td><td>Secuencias de tarea listas para empezar</td><td>Checklist accionable con contexto y siguiente paso</td></tr>
  <tr><td><strong>Tutorial relacionado</strong></td><td>Profundidad conceptual y material de aprendizaje enlazado al workflow</td><td>Capítulo preciso para entender el porqué del paso</td></tr>
  <tr><td><strong>Puentes rápidos</strong></td><td>Saltos desde simulación o resultados hacia Explorer, Python o análisis</td><td>Continuidad entre una vista y otra sin recomenzar</td></tr>
</table>

<h3>Qué representa realmente el mapa</h3>
<table class="tut-table">
  <tr><th>Elemento</th><th>Qué significa</th><th>Cómo leerlo bien</th></tr>
  <tr><td><strong>Nodo</strong></td><td>Unidad de trabajo, hipótesis, frente o activo del programa</td><td>Pregunta qué cambia si ese nodo se bloquea o acelera</td></tr>
  <tr><td><strong>Rama</strong></td><td>Recorrido alternativo o evolución del mismo frente</td><td>Úsala para comparar decisiones, no solo para decorar el grafo</td></tr>
  <tr><td><strong>Gate</strong></td><td>Punto de decisión o bloqueo antes de avanzar</td><td>Si hay gates incompletos, el mapa te está diciendo “todavía no”</td></tr>
  <tr><td><strong>Impacto</strong></td><td>Consecuencia de un nodo sobre otras capas del producto</td><td>Sirve para priorizar, no solo para observar relaciones</td></tr>
</table>

<h3>Del mapa a la acción</h3>
<ol class="tut-steps">
  <li>Usa el mapa para localizar el frente activo y su dependencia principal.</li>
  <li>Abre el workflow si ya estás listo para ejecutar una tarea concreta.</li>
  <li>Abre el tutorial relacionado si el bloqueo es de comprensión y no de operación.</li>
  <li>Salta a editor, notebook, run o review solo cuando ya tengas claro el siguiente paso.</li>
</ol>

<h3>Qué aprender de esta capa</h3>
<ul>
  <li><strong>El mapa no sustituye a la ejecución</strong>: te dice dónde estás y qué depende de qué.</li>
  <li><strong>El workflow no sustituye al criterio</strong>: acelera arranque, pero debes leer sus supuestos.</li>
  <li><strong>El tutorial no vive aislado</strong>: su trabajo es explicar por qué abrir la siguiente superficie, no competir con ella.</li>
</ul>

<div class="tut-callout tut-callout-tip">
  <strong>Uso recomendado:</strong> si vas a presentar, priorizar o coordinar, abre primero el Mapa Vivo. Si vas a ejecutar una tarea concreta, empieza por el workflow. Si te falta contexto, vuelve al tutorial.
</div>
      `,
    },

    {
      id: 'lab-run-results',
      part: 'I',
      icon: '🧪',
      title: 'Lab Run Center, Results y Atlas Translacional',
      subtitle: 'Dónde viven la ejecución diaria, el QC y la lectura de evidencia',
      duration: '13 min',
      level: 'Intermedio',
      goals: ['Distinguir ejecución, resultados y validación translacional', 'Saber cuándo moverte de un run a una lectura analítica', 'Entender cómo se cierra el bucle entre diseño y evidencia'],
      tags: ['lab-run', 'results', 'translational', 'qc'],
      content: `
<h2>🧪 Lab Run Center, Results y Atlas Translacional</h2>
<p class="tut-intro">SynBio Studio ya no termina en el diseño. Tiene superficies específicas para gestionar experimentos activos, leer datos, puntuar calidad, comparar variantes y convertir señales en hipótesis más defendibles.</p>

<h3>Tríada operativa</h3>
<table class="tut-table">
  <tr><th>Panel</th><th>Para qué sirve</th><th>Qué tipo de decisión soporta</th></tr>
  <tr><td><strong>Lab Run Center</strong></td><td>Planificación del día, experimentos activos, readiness, agenda, stock, QC y captura de salidas desde herramientas</td><td>Qué ejecutar ahora y qué evidencia falta</td></tr>
  <tr><td><strong>Results</strong></td><td>Ingesta de CSV/FCS, ranking, curvas, heatmaps, anomalías y resúmenes comparables</td><td>Qué variante gana, qué réplica falla y dónde hay ruido técnico</td></tr>
  <tr><td><strong>Atlas Translacional</strong></td><td>Puente entre hallazgo local, hipótesis y lectura más orientada a aplicación o validación</td><td>Qué significa el resultado fuera del experimento aislado</td></tr>
</table>

<h3>Recorrido típico</h3>
<ol class="tut-steps">
  <li>Diseñas y simulas una variante en el editor, Canvas o un workflow.</li>
  <li>Lanzas o preparas la ejecución desde Lab Run Center.</li>
  <li>Capturas métricas, desviaciones, pasos de protocolo o salidas desde paneles conectados.</li>
  <li>Abres Results para revisar QC, ranking y comportamiento observado.</li>
  <li>Escalas la lectura en el Atlas Translacional cuando la pregunta ya no es solo técnica, sino de pertinencia, riesgo o continuidad.</li>
</ol>

<h3>Cómo leer calidad y evidencia</h3>
<table class="tut-table">
  <tr><th>Señal</th><th>Qué suele significar</th><th>Acción recomendada</th></tr>
  <tr><td><strong>Ranking inconsistente</strong></td><td>La variante cambia mucho entre réplicas o lotes</td><td>Revisar QC y contexto experimental antes de decidir</td></tr>
  <tr><td><strong>Anomalía aislada</strong></td><td>Puede ser artefacto técnico o un hallazgo real</td><td>Contrastar con metadatos, wells vecinos y controles</td></tr>
  <tr><td><strong>Run listo pero sin evidencia</strong></td><td>La ejecución avanzó sin capturas suficientes</td><td>Volver a Lab Run Center y completar métricas, notas o desviaciones</td></tr>
  <tr><td><strong>Insight translacional débil</strong></td><td>El dato local aún no soporta una lectura más ambiciosa</td><td>Quedarse en Results o diseñar un run complementario</td></tr>
</table>

<h3>Qué debe quedar registrado</h3>
<ul>
  <li><strong>Qué variante se ejecutó exactamente</strong>.</li>
  <li><strong>Con qué protocolo, lote y condiciones</strong>.</li>
  <li><strong>Qué señal, QC o anomalía justifica la decisión</strong>.</li>
  <li><strong>Qué duda sigue abierta y quién debería revisarla</strong>.</li>
</ul>

<div class="tut-callout tut-callout-warning">
  <strong>Error frecuente:</strong> intentar usar Results como agenda experimental o usar Lab Run Center como dashboard analítico. Son capas complementarias, no la misma vista con distinto nombre.
</div>
      `,
    },

    {
      id: 'canvas-notebook-review',
      part: 'I',
      icon: '🎛️',
      title: 'Canvas, Lab Notebook y Design Review',
      subtitle: 'Arquitectura visual, trazabilidad y revisión sobre el mismo diseño',
      duration: '12 min',
      level: 'Intermedio',
      goals: ['Relacionar diseño visual con ejecución y revisión', 'Entender cómo se generan packets experimentales', 'Usar notebook y review como memoria operativa del proyecto'],
      tags: ['canvas', 'notebook', 'review', 'traceability'],
      content: `
<h2>🎛️ Canvas, Lab Notebook y Design Review</h2>
<p class="tut-intro">Cuando el proyecto crece, ya no basta con leer el código. Necesitas una vista visual del circuito, una memoria estructurada de decisiones y una revisión explícita que se pueda defender frente a otras personas del equipo.</p>

<h3>Qué aporta cada superficie</h3>
<table class="tut-table">
  <tr><th>Superficie</th><th>Pregunta principal</th><th>Valor operativo</th></tr>
  <tr><td><strong>Circuit Canvas</strong></td><td>¿Cómo está compuesto el diseño y qué dependencias tiene?</td><td>Arquitectura visual, paquetes experimentales, conexión con review y notebook</td></tr>
  <tr><td><strong>Lab Notebook</strong></td><td>¿Qué hicimos, por qué y con qué evidencia?</td><td>Protocolos, observaciones, checklist, persistencia y memoria de equipo</td></tr>
  <tr><td><strong>Design Review</strong></td><td>¿Qué riesgos, comentarios o aprobaciones tiene esta variante?</td><td>Revisión formal, discusión técnica y control de cambios</td></tr>
</table>

<h3>Patrón de uso sólido</h3>
<ul>
  <li><strong>Canvas primero</strong> cuando la arquitectura o el ensamblaje son lo difícil.</li>
  <li><strong>Notebook primero</strong> cuando necesitas dejar protocolo, evidencia y siguientes pasos.</li>
  <li><strong>Review primero</strong> cuando el cambio afecta seguridad, validez o transferencia a otras personas.</li>
</ul>

<h3>Flujo de información entre superficies</h3>
<ol class="tut-steps">
  <li><strong>Canvas</strong> hace visible la estructura, dependencias y decisiones de diseño.</li>
  <li><strong>Lab Notebook</strong> convierte esa estructura en protocolo, notas y evidencia operativa.</li>
  <li><strong>Design Review</strong> somete la variante y sus supuestos a discusión explícita.</li>
  <li><strong>Lab Run Center y Results</strong> consumen ese contexto para ejecutar y evaluar sin perder trazabilidad.</li>
</ol>

<h3>Qué hace que una review sea útil</h3>
<ul>
  <li><strong>No solo opina</strong>: señala riesgos, supuestos y criterios de aceptación.</li>
  <li><strong>No vive sola</strong>: enlaza con protocolo, evidencia y diseño concreto.</li>
  <li><strong>No se limita a “apruebo / no apruebo”</strong>: deja claro qué falta para avanzar.</li>
</ul>

<h3>Qué significa un packet experimental</h3>
<p>No es solo un archivo más. Es el puente entre diseño digital y operación: protocolo, checklist mínima, tareas conectadas y contexto suficiente para que otra persona entienda qué debe ejecutar y qué debe comprobar.</p>

<div class="tut-callout tut-callout-info">
  <strong>La idea clave</strong>: en SynBio Studio la documentación buena no llega al final. Se genera mientras diseñas, simulas, ejecutas y revisas.
</div>
      `,
    },

    {
      id: 'collaboration-automation',
      part: 'I',
      icon: '🔗',
      title: 'Revisión, automatización y extensibilidad',
      subtitle: 'Diff, bookmarks, git, terminal científica, Python API y marketplace',
      duration: '14 min',
      level: 'Intermedio',
      goals: ['Ubicar las superficies de revisión y navegación avanzada', 'Saber cuándo usar terminal o Python API', 'Entender cómo se amplía la plataforma con extensiones e integraciones'],
      tags: ['collaboration', 'terminal', 'python', 'extensions', 'git'],
      content: `
<h2>🔗 Revisión, automatización y extensibilidad</h2>
<p class="tut-intro">Hay una capa de SynBio Studio que no diseña por ti, pero hace que el trabajo sea repetible, auditable y ampliable: navegación avanzada, diff biológico, control de versiones, terminal integrada, Python API y marketplace.</p>

<h3>Superficies de apoyo que conviene dominar</h3>
<table class="tut-table">
  <tr><th>Superficie</th><th>Uso principal</th><th>Cuándo abrirla</th></tr>
  <tr><td><strong>Diff / Merge biológico</strong></td><td>Comparar secuencias y diseños con semántica más útil que un diff plano</td><td>Antes de aceptar cambios relevantes en una variante</td></tr>
  <tr><td><strong>Bookmarks / Outline</strong></td><td>Navegación rápida por regiones importantes y estructura biológica del archivo</td><td>Archivos largos, revisiones o trabajo exploratorio</td></tr>
  <tr><td><strong>SCM / Git</strong></td><td>Trazabilidad de cambios y contexto de revisión</td><td>Trabajo en equipo, snapshots y liberaciones</td></tr>
  <tr><td><strong>SynBio Terminal</strong></td><td>CLI científica integrada, runtimes, herramientas externas y entorno operacional</td><td>Automatización, pipelines, binarios de bioinformática e inspección del runtime</td></tr>
  <tr><td><strong>Python API Engine</strong></td><td>Ejecución guiada de análisis Python, tutor técnico y puentes con motores locales</td><td>FBA, análisis adicional, prototipos y asistencia experta contextual</td></tr>
  <tr><td><strong>Extension Marketplace</strong></td><td>SDK, API pública y conectores con herramientas externas</td><td>Cuando el flujo base no basta o quieres integrar servicios del laboratorio</td></tr>
  <tr><td><strong>Settings</strong></td><td>Telemetría, entorno, preferencias y configuración operativa</td><td>Antes de distribución, demos o despliegue real</td></tr>
</table>

<h3>Qué aprender aquí</h3>
<ul>
  <li><strong>Revisar no es lo mismo que navegar</strong>: Outline y Bookmarks te orientan; Diff y Git te obligan a decidir.</li>
  <li><strong>Terminal y Python API no compiten</strong>: la terminal sirve para operación libre; Python API para flujos guiados y capacidades científicas encapsuladas.</li>
  <li><strong>Marketplace no es adorno</strong>: es la puerta a integraciones, SDK y ampliación del producto hacia LIMS, regulación, procurement o comunicación científica.</li>
</ul>

<h3>Cómo elegir la capa correcta</h3>
<table class="tut-table">
  <tr><th>Si necesitas...</th><th>Abre...</th><th>Porque...</th></tr>
  <tr><td>Comparar cambios semánticos en un diseño</td><td><strong>Diff / Git</strong></td><td>Te obliga a decidir sobre diferencias y no solo a moverte por el archivo</td></tr>
  <tr><td>Navegar rápido dentro de un archivo largo</td><td><strong>Outline / Bookmarks</strong></td><td>Reduce tiempo perdido sin cambiar el contenido</td></tr>
  <tr><td>Lanzar tooling científico o inspeccionar el entorno</td><td><strong>SynBio Terminal</strong></td><td>Te da operación libre y visibilidad de runtimes</td></tr>
  <tr><td>Ejecutar análisis Python más guiados</td><td><strong>Python API Engine</strong></td><td>Añade contexto del diseño y del producto, no solo ejecución</td></tr>
  <tr><td>Repetir una integración de forma profesional</td><td><strong>Extension Marketplace</strong></td><td>Convierte una necesidad recurrente en capacidad instalada</td></tr>
</table>

<h3>Qué esperar de la terminal científica</h3>
<p>No es una terminal genérica pegada al IDE sin más. Está pensada para convivir con runtimes y binarios científicos: alineamiento, NGS, ensamblaje, estructura, notebooks, gestores de entorno y automatización del laboratorio computacional.</p>

<h3>Qué esperar de Python API</h3>
<p>Python API no sustituye al editor ni a la terminal. Su valor está en combinar ejecución Python con contexto del diseño activo, tutoría técnica local y puentes hacia motores del ecosistema SynBio Studio.</p>

<div class="tut-callout tut-callout-tip">
  <strong>Regla útil:</strong> si necesitas control fino o interoperar con tooling externo, abre SynBio Terminal. Si necesitas un flujo Python más guiado o contextual, abre Python API Engine. Si la necesidad es recurrente, piensa en una extensión.
</div>
      `,
    },

    {
      id: 'intellisense',
      part: 'I',
      icon: '💡',
      title: 'IntelliSense Biológico',
      subtitle: 'Autocompletado, hover, referencias, outline y quick fixes',
      duration: '10 min',
      level: 'Fundamentos',
      goals: ['Acelerar escritura sin perder rigor biológico', 'Interpretar bien hover, referencias y ayudas de firma', 'Aprovechar quick fixes y símbolos del documento'],
      tags: ['intellisense', 'editor', 'productivity'],
      content: `
<h2>💡 IntelliSense Biológico Avanzado</h2>
<p class="tut-intro">SynBio Studio incluye un sistema de IntelliSense específico para biología sintética que entiende el contexto del diseño activo y lo cruza con catálogos biológicos, reglas del lenguaje y ayudas de navegación documental.</p>

<h3>1. Autocompletado contextual (Ctrl+Espacio)</h3>
<p>El autocompletado entiende en qué bloque estás trabajando:</p>
<ul>
  <li>Dentro de <code>circuit {}</code>: sugiere promotores, RBS, CDS, terminadores y hosts coherentes.</li>
  <li>Dentro de <code>pathway {}</code>: prioriza enzimas, steps y entidades metabólicas.</li>
  <li>Después de <code>promoter:</code>: filtra a promotores del catálogo.</li>
  <li>Después de <code>organism:</code>: propone chassis y contextos compatibles.</li>
</ul>

<div class="tut-code-block">
<div class="tut-code-title">💡 Escribe esto y deja que el contexto te guíe</div>
<pre><span class="kw">circuit</span> <span class="fn">MiCircuito</span> {
    <span class="kw">promoter</span>: <span class="cm">← prueba con "p" y revisa las opciones sugeridas</span>
    <span class="kw">rbs</span>: <span class="cm">← prueba con "B" para variantes estándar</span>
    <span class="kw">gene</span>: <span class="cm">← prueba con "GFP", "mCherry" o un regulador</span>
}</pre>
</div>

<h3>2. Hover Documentation</h3>
<p>Pasa el ratón sobre una parte, una función o un símbolo y verás:</p>
<ul>
  <li><strong>Descripción y contexto</strong> con advertencias útiles para el host o el ensamblaje.</li>
  <li><strong>Secuencia, Tm y %GC</strong> cuando aplica.</li>
  <li><strong>Pistas estructurales</strong> como plegamiento de RNA y estimación energética.</li>
  <li><strong>Referencias externas</strong> a registros y fuentes biológicas.</li>
</ul>

<h3>3. Go to Definition y Find References</h3>
<p>La navegación no se queda en texto plano. Puedes saltar a definiciones, recorrer referencias y seguir relaciones regulatorias o funcionales que ayudan a entender el sistema completo.</p>

<h3>4. Rename Symbol con validación</h3>
<p>Renombrar en un lenguaje de dominio no es trivial. La herramienta valida identificadores, evita palabras reservadas y ayuda a no corromper el significado del diseño.</p>

<h3>5. Outline y Document Symbols</h3>
<p>La estructura jerárquica del archivo se refleja en Outline: devices, circuits, pathways, steps y entidades relevantes. Úsalo junto a Bookmarks cuando el archivo deja de ser pequeño.</p>

<h3>6. Signature Help y funciones del lenguaje</h3>
<p>Al escribir funciones como <code>simulate</code>, <code>verify</code>, <code>compile</code>, <code>align</code> o <code>codon_optimize</code>, la ayuda de firma recuerda parámetros y reduce errores de forma temprana.</p>

<h3>7. Quick Fixes biológicos</h3>
<p>Las correcciones rápidas no son solo conveniencia visual. Actúan como una capa de revisión técnica temprana:</p>
<ul>
  <li>Circuito sin terminator o sin RBS.</li>
  <li>Combinaciones host/promotor incompatibles.</li>
  <li>Dependencias incompletas como Cas9 sin guía.</li>
  <li>Diseños con riesgos operativos o composicionales evidentes.</li>
</ul>

<h3>8. Qué problema evita en la práctica</h3>
<table class="tut-table">
  <tr><th>Problema</th><th>Señal temprana</th><th>Dónde lo verás</th></tr>
  <tr><td>Diseño incoherente con el host</td><td>Hover, warnings y quick fixes</td><td>Editor + diagnóstico</td></tr>
  <tr><td>Navegación lenta en archivos grandes</td><td>Outline y referencias</td><td>Editor + sidebar</td></tr>
  <tr><td>Errores de escritura repetitivos</td><td>Autocompletado y signature help</td><td>Editor</td></tr>
  <tr><td>Partes mal entendidas o sin contexto</td><td>Hover documental y enlaces</td><td>Editor</td></tr>
</table>

<div class="tut-callout tut-callout-info">
  <strong>La idea importante</strong>: IntelliSense en SynBio Studio no solo acelera escritura. También reduce malentendidos entre sintaxis, contexto biológico y operación posterior.
</div>
      `,
    },

    // ═══════════════════════════════════════════════════════════════════
    // PARTE II — EL LENGUAJE BIOSCRIPT
    // ═══════════════════════════════════════════════════════════════════
    {
      id: 'bioscript-intro',
      part: 'II',
      icon: '📖',
      title: 'Introducción a BioScript',
      subtitle: 'El lenguaje de programación para diseñar vida',
      content: `
<h2>📖 Introducción a BioScript</h2>
<p class="tut-intro"><strong>BioScript</strong> es un lenguaje de programación de alto nivel diseñado específicamente para la 
biología sintética. Permite describir circuitos genéticos, rutas metabólicas y sistemas biológicos completos 
usando una sintaxis inspirada en Rust pero adaptada al dominio biológico.</p>

<div class="tut-callout tut-callout-info">
  <strong>¿Por qué un lenguaje nuevo?</strong><br>
  Los biólogos sintéticos actualmente usan hojas de cálculo, Word, y herramientas gráficas para diseñar circuitos 
  genéticos. No existe un lenguaje formal que permita <em>compilar</em> un diseño biológico a instrucciones de 
  laboratorio, verificar la seguridad, y simular el comportamiento — todo desde un mismo código fuente. 
  BioScript resuelve esto.
</div>

<h3>Filosofía del lenguaje</h3>
<ol>
  <li><strong>Tipo seguro</strong> — El compilador verifica que un promotor vaya antes de un RBS, no después de un terminador</li>
  <li><strong>Biológicamente correcto</strong> — Las partes tienen tipos (Promoter, RBS, CDS, Terminator) y reglas de composición</li>
  <li><strong>Multi-target</strong> — Un mismo diseño compila a SBOL, SBML, GenBank, protocolo de laboratorio, estimación de costos</li>
  <li><strong>Seguro por diseño</strong> — Bioseguridad integrada en el compilador, no como herramienta externa</li>
</ol>

<h3>Extensiones de archivo</h3>
<table class="tut-table">
  <tr><th>Extensión</th><th>Uso</th></tr>
  <tr><td><code>.bio</code></td><td>Archivo principal de BioScript</td></tr>
  <tr><td><code>.synbio</code></td><td>Alias alternativo</td></tr>
  <tr><td><code>.dna</code></td><td>Archivo de secuencias puras</td></tr>
</table>

<h3>Comentarios</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Comentarios en BioScript</div>
<pre><span class="cm">// Comentario de una línea</span>

<span class="cm">/* Comentario
   de múltiples
   líneas */</span>

<span class="cm">/// Documentación (doc-comment)</span>
<span class="cm">/// Aparece en hover del IntelliSense</span></pre>
</div>

<h3>Anatomía de un programa BioScript</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Estructura general de un programa BioScript</div>
<pre><span class="cm">// 1. Declaraciones de organismo</span>
<span class="kw">organism</span>: <span class="type">E_coli</span>
<span class="kw">biosafety</span>: BSL-1

<span class="cm">// 2. Importaciones (partes de catálogos)</span>
<span class="kw">import</span> BBa_J23100 <span class="kw">from</span> <span class="str">"igem"</span>
<span class="kw">import</span> pTet <span class="kw">from</span> <span class="str">"registry"</span>

<span class="cm">// 3. Secuencias personalizadas</span>
<span class="kw">sequence</span> <span class="fn">myPromoter</span> = <span class="str">"TTGACAGCTAGCTCAGTCCTAGG..."</span>

<span class="cm">// 4. Circuitos genéticos</span>
<span class="kw">circuit</span> <span class="fn">GFP_Express</span> {
    <span class="kw">promoter</span>:   BBa_J23100
    <span class="kw">rbs</span>:        BBa_B0034
    <span class="kw">gene</span>:       BBa_E0040
    <span class="kw">terminator</span>: BBa_B0015
}

<span class="cm">// 5. Dispositivos (contienen múltiples circuitos)</span>
<span class="kw">device</span> <span class="fn">ToggleSwitch</span> {
    <span class="kw">circuit</span> A { ... }
    <span class="kw">circuit</span> B { ... }
}

<span class="cm">// 6. Rutas metabólicas</span>
<span class="kw">pathway</span> <span class="fn">Lycopene</span> {
    <span class="kw">step</span> <span class="kw">enzyme</span> crtE { ... }
    <span class="kw">step</span> <span class="kw">enzyme</span> crtB { ... }
}

<span class="cm">// 7. Simulación y verificación</span>
<span class="kw">simulate</span>(GFP_Express, { time: 24, method: <span class="str">"gillespie"</span> })
<span class="kw">verify</span>(ToggleSwitch, { bistability: <span class="kw">true</span> })</pre>
</div>
      `,
    },

    {
      id: 'bioscript-types',
      part: 'II',
      icon: '🧱',
      title: 'Tipos de datos y variables',
      subtitle: 'Tipos primitivos, biológicos, declaraciones y asignaciones',
      content: `
<h2>🧱 Tipos de datos y variables</h2>

<h3>Tipos primitivos</h3>
<table class="tut-table">
  <tr><th>Tipo</th><th>Descripción</th><th>Ejemplo</th></tr>
  <tr><td><code>Int</code></td><td>Entero de 64 bits</td><td><code>42</code>, <code>-7</code>, <code>0xFF</code></td></tr>
  <tr><td><code>Float</code></td><td>Punto flotante de 64 bits</td><td><code>3.14</code>, <code>1.5e-3</code>, <code>6.022e23</code></td></tr>
  <tr><td><code>Bool</code></td><td>Booleano</td><td><code>true</code>, <code>false</code></td></tr>
  <tr><td><code>String</code></td><td>Cadena de texto UTF-8</td><td><code>"Hola mundo"</code></td></tr>
  <tr><td><code>DNA</code></td><td>Secuencia de ADN (ATCG)</td><td><code>"ATGCGATCG"</code></td></tr>
  <tr><td><code>RNA</code></td><td>Secuencia de ARN (AUCG)</td><td><code>"AUGCGAUCG"</code></td></tr>
  <tr><td><code>Protein</code></td><td>Secuencia de aminoácidos</td><td><code>"MKYLL*"</code></td></tr>
</table>

<h3>Declaración de variables</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Variables en BioScript</div>
<pre><span class="cm">// Inmutable (por defecto)</span>
<span class="kw">let</span> <span class="fn">nombre</span> = <span class="str">"E. coli K-12"</span>
<span class="kw">let</span> <span class="fn">temp</span> = <span class="num">37.0</span>                <span class="cm">// °C</span>
<span class="kw">let</span> <span class="fn">generations</span> = <span class="num">100</span>

<span class="cm">// Mutable</span>
<span class="kw">mut</span> <span class="fn">concentration</span> = <span class="num">0.0</span>       <span class="cm">// nM</span>
concentration = <span class="num">150.5</span>          <span class="cm">// ✓ permite reasignación</span>

<span class="cm">// Constante (evaluada en compilación)</span>
<span class="kw">const</span> <span class="fn">MAX_COPY_NUMBER</span> = <span class="num">700</span>   <span class="cm">// pMB1 high-copy</span>
<span class="kw">const</span> <span class="fn">AVOGADRO</span> = <span class="num">6.022e23</span></pre>
</div>

<h3>Tipos biológicos especiales</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Tipos biológicos propios de BioScript</div>
<pre><span class="cm">// Secuencias de ADN — solo caracteres ATCG</span>
<span class="kw">sequence</span> <span class="fn">myGene</span> = <span class="str">"ATGAAACCAGTAACGTTATACG..."</span>

<span class="cm">// Secuencias de ADN validadas por el compilador</span>
<span class="kw">sequence</span> <span class="fn">errorSeq</span> = <span class="str">"ATGXYZ"</span>   <span class="cm">// ✗ Error: 'X', 'Y', 'Z' no son bases válidas</span>

<span class="cm">// Genes — secuencia + metadatos</span>
<span class="kw">gene</span> <span class="fn">tetR</span> {
    <span class="kw">sequence</span>: <span class="str">"ATGTCTAGATTAGATAAAAGTAA..."</span>
    <span class="kw">product</span>:  <span class="type">TetR</span>           <span class="cm">// Proteína que codifica</span>
    <span class="kw">codon_table</span>: <span class="num">11</span>         <span class="cm">// Tabla genética bacteriana</span>
}

<span class="cm">// Proteínas — secuencia de aminoácidos</span>
<span class="kw">protein</span> <span class="fn">GFP</span> {
    <span class="kw">sequence</span>: <span class="str">"MSKGEELFTGVVPILVELDGDVNGHKFSVSG..."</span>
    <span class="kw">mw</span>: <span class="num">26900</span>              <span class="cm">// Peso molecular (Da)</span>
    <span class="kw">pI</span>: <span class="num">5.67</span>               <span class="cm">// Punto isoeléctrico</span>
}</pre>
</div>

<h3>Operadores</h3>
<table class="tut-table">
  <tr><th>Categoría</th><th>Operadores</th><th>Ejemplo</th></tr>
  <tr><td>Aritméticos</td><td><code>+ - * / %</code></td><td><code>kcat / Km</code></td></tr>
  <tr><td>Comparación</td><td><code>== != < > <= >=</code></td><td><code>temp > 37.0</code></td></tr>
  <tr><td>Lógicos</td><td><code>&& || !</code></td><td><code>is_induced && has_RBS</code></td></tr>
  <tr><td>Biológicos</td><td><code>→ ⊣ ↔</code></td><td><code>pTet → TetR ⊣ pLac</code></td></tr>
  <tr><td>Concatenación</td><td><code>+</code> (en secuencias)</td><td><code>promoter_seq + rbs_seq + cds_seq</code></td></tr>
</table>
      `,
    },

    {
      id: 'bioscript-circuits',
      part: 'II',
      icon: '🔄',
      title: 'Circuitos Genéticos',
      subtitle: 'Promotor → RBS → CDS → Terminador: la unidad de transcripción',
      content: `
<h2>🔄 Circuitos Genéticos</h2>
<p class="tut-intro">Un <strong>circuito genético</strong> es la unidad fundamental de un programa BioScript. 
Representa una <em>unidad de transcripción</em>: una región de ADN que se transcribe como un solo mRNA.</p>

<h3>Estructura obligatoria</h3>
<p>Todo circuito debe contener, en orden:</p>
<ol>
  <li><strong>Promotor</strong> — Secuencia donde la RNA polimerasa se une e inicia la transcripción</li>
  <li><strong>RBS</strong> (Ribosome Binding Site) — Secuencia Shine-Dalgarno donde el ribosoma inicia la traducción</li>
  <li><strong>CDS</strong> (Coding Sequence / Gene) — La secuencia que codifica la proteína</li>
  <li><strong>Terminador</strong> — Señal que detiene la transcripción (hairpin + poly-U)</li>
</ol>

<div class="tut-diagram">
  <code>5' ──[Promotor]──[RBS]──[CDS/Gen]──[Terminador]── 3'</code>
  <br>
  <code>     σ70 RNAP    SD    ATG...TAA   stem-loop</code>
</div>

<h3>Sintaxis completa</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Circuito con todos los campos posibles</div>
<pre><span class="kw">circuit</span> <span class="fn">LacInducible_GFP</span> {
    <span class="cm">// Metadatos del circuito</span>
    <span class="kw">organism</span>:  <span class="type">E_coli</span>
    <span class="kw">biosafety</span>: BSL-1

    <span class="cm">// Insulator (opcional — reduce variabilidad)</span>
    <span class="kw">insulator</span>: <span class="str">RiboJ</span>       <span class="cm">// Self-cleaving ribozyme, Lou 2012</span>

    <span class="cm">// Unidad de transcripción</span>
    <span class="kw">promoter</span>:   <span class="str">pLac</span>        <span class="cm">// Reprimido por LacI, inducido por IPTG</span>
    <span class="kw">rbs</span>:        <span class="str">BBa_B0034</span>   <span class="cm">// TIR ≈ 6000 au</span>
    <span class="kw">gene</span>:       <span class="str">BBa_E0040</span>   <span class="cm">// GFPmut3b</span>
    <span class="kw">tag</span>:        <span class="str">ssrA_LAA</span>    <span class="cm">// Degradation tag (t½ ≈ 40 min)</span>
    <span class="kw">terminator</span>: <span class="str">BBa_B0015</span>   <span class="cm">// Double terminator (>99.5%)</span>

    <span class="cm">// Parámetros de expresión</span>
    <span class="kw">copy_number</span>: <span class="num">500</span>       <span class="cm">// Copias del plásmido (pMB1)</span>
    <span class="kw">inducer</span>:     <span class="str">"IPTG"</span>
    <span class="kw">inducer_conc</span>: <span class="num">1.0</span>     <span class="cm">// mM</span>
}</pre>
</div>

<h3>Tipos de promotores</h3>
<table class="tut-table">
  <tr><th>Tipo</th><th>Ejemplo</th><th>Comportamiento</th><th>Inductor</th></tr>
  <tr><td>Constitutivo</td><td><code>BBa_J23100</code></td><td>Siempre activo (fuerza 1.0)</td><td>Ninguno</td></tr>
  <tr><td>Inducible</td><td><code>pTet</code></td><td>OFF por defecto. ON con inductor</td><td>aTc</td></tr>
  <tr><td>Inducible</td><td><code>pLac</code></td><td>OFF por defecto. ON con inductor</td><td>IPTG</td></tr>
  <tr><td>Inducible</td><td><code>pBad</code></td><td>Dose-dependent (tunable)</td><td>L-Arabinosa</td></tr>
  <tr><td>Quorum sensing</td><td><code>pLux</code></td><td>ON cuando N>quorum</td><td>AHL</td></tr>
  <tr><td>T7 system</td><td><code>pT7</code></td><td>Muy fuerte, solo T7 RNAP</td><td>IPTG (para T7 RNAP)</td></tr>
  <tr><td>Eukaryotic</td><td><code>pCMV</code></td><td>Constitutivo fuerte en mamíferos</td><td>Ninguno</td></tr>
  <tr><td>Yeast</td><td><code>pGAL1</code></td><td>Galactosa-inducible en levadura</td><td>Galactosa</td></tr>
</table>

<h3>Circuito mínimo vs. completo</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Comparación: mínimo vs. completo</div>
<pre><span class="cm">// ✓ Mínimo válido (4 campos obligatorios)</span>
<span class="kw">circuit</span> <span class="fn">minimal</span> {
    <span class="kw">promoter</span>:   BBa_J23100
    <span class="kw">rbs</span>:        BBa_B0034
    <span class="kw">gene</span>:       BBa_E0040
    <span class="kw">terminator</span>: BBa_B0015
}

<span class="cm">// ✗ Inválido — sin terminator → warning de read-through</span>
<span class="kw">circuit</span> <span class="fn">invalid</span> {
    <span class="kw">promoter</span>: BBa_J23100
    <span class="kw">rbs</span>:      BBa_B0034
    <span class="kw">gene</span>:     BBa_E0040
    <span class="cm">// ⚠️ Quick Fix: "Circuit missing terminator"</span>
}

<span class="cm">// ✗ Inválido — sin RBS → no habrá traducción</span>
<span class="kw">circuit</span> <span class="fn">also_invalid</span> {
    <span class="kw">promoter</span>:   BBa_J23100
    <span class="kw">gene</span>:       BBa_E0040
    <span class="kw">terminator</span>: BBa_B0015
    <span class="cm">// ⚠️ Quick Fix: "Circuit missing RBS"</span>
}</pre>
</div>

<div class="tut-callout tut-callout-warning">
  <strong>⚠️ Regla de oro de biología sintética:</strong> Siempre incluye un terminador. Sin él, la RNA polimerasa 
  seguirá transcribiendo y activará genes no deseados aguas abajo (<em>transcriptional read-through</em>). 
  Equivale a un buffer overflow... pero en células vivas.
</div>
      `,
    },

    {
      id: 'bioscript-devices',
      part: 'II',
      icon: '🔧',
      title: 'Dispositivos y Sistemas',
      subtitle: 'Combinando circuitos en dispositivos lógicos',
      content: `
<h2>🔧 Dispositivos y Sistemas</h2>
<p class="tut-intro">Un <strong>device</strong> combina múltiples circuitos que interactúan entre sí 
para implementar una función lógica o biológica compleja.</p>

<h3>Toggle Switch (Gardner et al., Nature 2000)</h3>
<p>El interruptor de palanca genético fue uno de los primeros circuitos sintéticos. 
Tiene dos estados estables: A o B. Se cambia con inductores.</p>

<div class="tut-code-block">
<div class="tut-code-title">📄 Toggle Switch — Biestabilidad</div>
<pre><span class="kw">device</span> <span class="fn">ToggleSwitch</span> {
    <span class="cm">// Gardner T.S., Cantor C.R. & Collins J.J.</span>
    <span class="cm">// Nature 403, 339-342 (2000)</span>

    <span class="kw">circuit</span> <span class="fn">stateA</span> {
        <span class="kw">promoter</span>:   <span class="str">pTet</span>        <span class="cm">// Reprimido por TetR</span>
        <span class="kw">rbs</span>:        <span class="str">BBa_B0034</span>
        <span class="kw">gene</span>:       <span class="str">LacI</span>        <span class="cm">// Produce LacI → reprime pLac</span>
        <span class="kw">terminator</span>: <span class="str">BBa_B0015</span>
    }

    <span class="kw">circuit</span> <span class="fn">stateB</span> {
        <span class="kw">promoter</span>:   <span class="str">pLac</span>        <span class="cm">// Reprimido por LacI</span>
        <span class="kw">rbs</span>:        <span class="str">BBa_B0034</span>
        <span class="kw">gene</span>:       <span class="str">TetR</span>        <span class="cm">// Produce TetR → reprime pTet</span>
        <span class="kw">terminator</span>: <span class="str">BBa_B0015</span>
    }

    <span class="cm">// Lógica: LacI ⊣ pLac → TetR ⊣ pTet → LacI</span>
    <span class="cm">// Estado A (IPTG): LacI liberado → pLac ON → TetR → pTet OFF</span>
    <span class="cm">// Estado B (aTc):  TetR liberado → pTet ON → LacI → pLac OFF</span>

    <span class="kw">organism</span>: <span class="type">E_coli</span>
}</pre>
</div>

<h3>Repressilator (Elowitz & Leibler, Nature 2000)</h3>
<p>Primer oscilador sintético. Tres represores en cadena circular generan oscilaciones del período ~160 min.</p>

<div class="tut-code-block">
<div class="tut-code-title">📄 Repressilator — Oscilador de 3 nodos</div>
<pre><span class="kw">device</span> <span class="fn">Repressilator</span> {
    <span class="cm">// Elowitz M.B. & Leibler S.</span>
    <span class="cm">// Nature 403, 335-338 (2000)</span>

    <span class="kw">circuit</span> <span class="fn">nodeA</span> {
        <span class="kw">promoter</span>: pLac      <span class="cm">// ⊣ LacI</span>
        <span class="kw">rbs</span>:      BBa_B0034
        <span class="kw">gene</span>:     TetR      <span class="cm">// → reprime pTet</span>
        <span class="kw">terminator</span>: BBa_B0015
    }
    <span class="kw">circuit</span> <span class="fn">nodeB</span> {
        <span class="kw">promoter</span>: pTet      <span class="cm">// ⊣ TetR</span>
        <span class="kw">rbs</span>:      BBa_B0034
        <span class="kw">gene</span>:     cI        <span class="cm">// → reprime pR_lambda</span>
        <span class="kw">terminator</span>: BBa_B0015
    }
    <span class="kw">circuit</span> <span class="fn">nodeC</span> {
        <span class="kw">promoter</span>: pR_lambda <span class="cm">// ⊣ cI</span>
        <span class="kw">rbs</span>:      BBa_B0034
        <span class="kw">gene</span>:     LacI      <span class="cm">// → reprime pLac (cierra el loop)</span>
        <span class="kw">terminator</span>: BBa_B0015
    }

    <span class="cm">// Topología: LacI ⊣ TetR ⊣ CI ⊣ LacI (anillo de represiones)</span>
    <span class="cm">// Período ≈ 160 min en E. coli</span>

    <span class="kw">organism</span>: <span class="type">E_coli</span>
}</pre>
</div>

<h3>Band-pass detector</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Detector de rango de concentraciones</div>
<pre><span class="kw">device</span> <span class="fn">BandPass</span> {
    <span class="cm">// Solo se activa entre [low] y [high] de AHL</span>
    <span class="kw">circuit</span> <span class="fn">sensor_high</span> {
        <span class="kw">promoter</span>: pLux        <span class="cm">// Activado por AHL</span>
        <span class="kw">rbs</span>:      BBa_B0032   <span class="cm">// RBS débil</span>
        <span class="kw">gene</span>:     cI          <span class="cm">// Produce cI (reprime salida)</span>
        <span class="kw">terminator</span>: BBa_B0015
    }
    <span class="kw">circuit</span> <span class="fn">sensor_low</span> {
        <span class="kw">promoter</span>: pLux        <span class="cm">// Activado por AHL</span>
        <span class="kw">rbs</span>:      BBa_B0034   <span class="cm">// RBS fuerte</span>
        <span class="kw">gene</span>:     LuxR        <span class="cm">// Amplifica la señal</span>
        <span class="kw">terminator</span>: BBa_B0015
    }
    <span class="kw">circuit</span> <span class="fn">output</span> {
        <span class="kw">promoter</span>: pR_lambda   <span class="cm">// Reprimido por cI</span>
        <span class="kw">rbs</span>:      BBa_B0034
        <span class="kw">gene</span>:     BBa_E0040   <span class="cm">// GFP — salida visible</span>
        <span class="kw">terminator</span>: BBa_B0015
    }
    <span class="kw">organism</span>: <span class="type">E_coli</span>
}</pre>
</div>
      `,
    },

    {
      id: 'bioscript-pathways',
      part: 'II',
      icon: '🧪',
      title: 'Rutas Metabólicas',
      subtitle: 'Ingeniería de metabolismo: substrato → producto',
      content: `
<h2>🧪 Rutas Metabólicas</h2>
<p class="tut-intro">Las rutas metabólicas (<code>pathway</code>) describen cadenas enzimáticas que 
convierten un sustrato en un producto a través de pasos secuenciales.</p>

<div class="tut-code-block">
<div class="tut-code-title">📄 Ruta de biosíntesis de lycopene</div>
<pre><span class="kw">pathway</span> <span class="fn">LycopeneBiosynthesis</span> {
    <span class="cm">// Producción de lycopene (pigmento rojo) en E. coli</span>
    <span class="cm">// Genes de Pantoea ananatis</span>

    <span class="kw">organism</span>: <span class="type">E_coli</span>
    <span class="kw">substrate</span>: FPP    <span class="cm">// Farnesyl pyrophosphate (endógeno)</span>

    <span class="kw">step</span> <span class="kw">enzyme</span> <span class="fn">crtE</span> {
        <span class="kw">reaction</span>: FPP <span class="op">→</span> GGPP
        <span class="kw">ec_number</span>: <span class="str">"EC 2.5.1.29"</span>
        <span class="kw">name</span>: <span class="str">"GGPP synthase"</span>
        <span class="kw">kcat</span>: <span class="num">0.5</span>    <span class="cm">// s⁻¹</span>
        <span class="kw">Km</span>:   <span class="num">15.0</span>   <span class="cm">// μM</span>
    }

    <span class="kw">step</span> <span class="kw">enzyme</span> <span class="fn">crtB</span> {
        <span class="kw">reaction</span>: 2 GGPP <span class="op">→</span> Phytoene
        <span class="kw">ec_number</span>: <span class="str">"EC 2.5.1.32"</span>
        <span class="kw">name</span>: <span class="str">"Phytoene synthase"</span>
        <span class="kw">kcat</span>: <span class="num">0.2</span>
        <span class="kw">Km</span>:   <span class="num">8.0</span>
    }

    <span class="kw">step</span> <span class="kw">enzyme</span> <span class="fn">crtI</span> {
        <span class="kw">reaction</span>: Phytoene <span class="op">→</span> Lycopene
        <span class="kw">ec_number</span>: <span class="str">"EC 1.3.99.31"</span>
        <span class="kw">name</span>: <span class="str">"Phytoene desaturase"</span>
        <span class="kw">kcat</span>: <span class="num">0.1</span>
        <span class="kw">Km</span>:   <span class="num">5.0</span>
        <span class="kw">notes</span>: <span class="str">"4 desaturaciones secuenciales"</span>
    }

    <span class="kw">product</span>: Lycopene  <span class="cm">// Visible como pigmento rojo</span>
}</pre>
</div>

<h3>Parámetros cinéticos</h3>
<table class="tut-table">
  <tr><th>Parámetro</th><th>Significado</th><th>Unidades</th></tr>
  <tr><td><code>kcat</code></td><td>Velocidad catalítica máxima (turnover number)</td><td>s⁻¹</td></tr>
  <tr><td><code>Km</code></td><td>Constante de Michaelis-Menten (afinidad por sustrato)</td><td>μM o mM</td></tr>
  <tr><td><code>Vmax</code></td><td>Velocidad máxima = kcat × [E]</td><td>μM/s</td></tr>
  <tr><td><code>Ki</code></td><td>Constante de inhibición</td><td>μM</td></tr>
</table>

<p>La ecuación de Michaelis-Menten describe la cinética: <code>v = Vmax × [S] / (Km + [S])</code></p>

<h3>Ruta con control de expresión</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Pathway con promotores dedicados por paso</div>
<pre><span class="kw">pathway</span> <span class="fn">Violacein</span> {
    <span class="kw">organism</span>: <span class="type">E_coli</span>
    <span class="kw">substrate</span>: L_Tryptophan

    <span class="kw">step</span> <span class="kw">enzyme</span> <span class="fn">vioA</span> {
        <span class="kw">promoter</span>: BBa_J23100   <span class="cm">// Expresión fuerte (paso limitante)</span>
        <span class="kw">reaction</span>: L_Trp <span class="op">→</span> IPA_imine
    }
    <span class="kw">step</span> <span class="kw">enzyme</span> <span class="fn">vioB</span> {
        <span class="kw">promoter</span>: BBa_J23106   <span class="cm">// Expresión media</span>
        <span class="kw">reaction</span>: IPA_imine <span class="op">→</span> CPA
    }
    <span class="kw">step</span> <span class="kw">enzyme</span> <span class="fn">vioE</span> {
        <span class="kw">reaction</span>: CPA <span class="op">→</span> Protodeoxyviolaceinic_acid
    }
    <span class="kw">step</span> <span class="kw">enzyme</span> <span class="fn">vioD</span> {
        <span class="kw">reaction</span>: PDVA <span class="op">→</span> Protoviolaceinic_acid
    }
    <span class="kw">step</span> <span class="kw">enzyme</span> <span class="fn">vioC</span> {
        <span class="kw">reaction</span>: PVA <span class="op">→</span> Violacein
    }

    <span class="kw">product</span>: Violacein   <span class="cm">// Pigmento púrpura + antimicrobiano</span>
}</pre>
</div>
      `,
    },

    {
      id: 'bioscript-crispr',
      part: 'II',
      icon: '✂️',
      title: 'CRISPR y Edición Genómica',
      subtitle: 'Cas9, dCas9, Cas12a, gRNAs y CRISPRi/CRISPRa',
      content: `
<h2>✂️ CRISPR y Edición Genómica en BioScript</h2>
<p class="tut-intro">CRISPR-Cas9 es la herramienta más poderosa de edición genómica. BioScript la integra 
como componente nativo del lenguaje.</p>

<h3>CRISPR-Cas9: Knockout (corte de ADN)</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Dispositivo CRISPR knockout</div>
<pre><span class="kw">device</span> <span class="fn">CRISPR_Knockout</span> {
    <span class="cm">// Jinek et al., Science 337, 816-821 (2012)</span>
    <span class="cm">// Corte de doble cadena (DSB) en gen target</span>

    <span class="kw">circuit</span> <span class="fn">cas9_expression</span> {
        <span class="kw">promoter</span>:   <span class="str">pTet</span>
        <span class="kw">rbs</span>:        <span class="str">BBa_B0034</span>
        <span class="kw">gene</span>:       <span class="str">SpCas9</span>      <span class="cm">// 1368 aa, PAM: NGG</span>
        <span class="kw">terminator</span>: <span class="str">BBa_B0015</span>
    }

    <span class="kw">circuit</span> <span class="fn">guide_rna</span> {
        <span class="kw">promoter</span>:   <span class="str">BBa_J23119</span>  <span class="cm">// Constitutivo fuerte</span>
        <span class="cm">// 20nt spacer + 76nt scaffold</span>
        <span class="kw">gene</span>:       <span class="str">gRNA_scaffold</span>
        <span class="kw">terminator</span>: <span class="str">BBa_B0015</span>
    }

    <span class="kw">target</span>: <span class="str">"lacZ"</span>          <span class="cm">// Gen a eliminar</span>
    <span class="kw">spacer</span>: <span class="str">"ATGACCATGATTACGCCAAG"</span>  <span class="cm">// 20nt complementario al target</span>
    <span class="kw">pam</span>:    <span class="str">"NGG"</span>           <span class="cm">// Adyacente al target (3')</span>

    <span class="kw">organism</span>: <span class="type">E_coli</span>
}</pre>
</div>

<h3>CRISPRi: Represión (sin corte)</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 CRISPRi — dCas9 para represión transcripcional</div>
<pre><span class="kw">device</span> <span class="fn">CRISPRi_System</span> {
    <span class="cm">// Qi et al., Cell 152, 1173-1183 (2013)</span>
    <span class="cm">// dCas9 (catalytically dead) bloquea RNAP sin cortar</span>

    <span class="kw">circuit</span> <span class="fn">dcas9_expression</span> {
        <span class="kw">promoter</span>:   <span class="str">pBad</span>        <span class="cm">// Arabinosa-inducible (tunable)</span>
        <span class="kw">rbs</span>:        <span class="str">BBa_B0034</span>
        <span class="kw">gene</span>:       <span class="str">dCas9</span>       <span class="cm">// D10A + H840A: no corta</span>
        <span class="kw">terminator</span>: <span class="str">BBa_B0015</span>
    }

    <span class="kw">circuit</span> <span class="fn">guide_rna</span> {
        <span class="kw">promoter</span>:   <span class="str">BBa_J23119</span>
        <span class="kw">gene</span>:       <span class="str">gRNA_scaffold</span>
        <span class="kw">terminator</span>: <span class="str">BBa_B0015</span>
    }

    <span class="cm">// Apuntar al promotor del gen target para máximo knockdown</span>
    <span class="kw">target</span>: <span class="str">"target_gene_promoter"</span>
    <span class="kw">mode</span>:   <span class="str">"repression"</span>    <span class="cm">// ~95-99% knockdown</span>

    <span class="kw">organism</span>: <span class="type">E_coli</span>
}</pre>
</div>

<h3>Cas12a (Cpf1): Alternativa a Cas9</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Cas12a — PAM: TTTV, corte escalonado</div>
<pre><span class="kw">device</span> <span class="fn">Cas12a_Editor</span> {
    <span class="cm">// Zetsche et al., Cell 163, 759-771 (2015)</span>

    <span class="kw">circuit</span> <span class="fn">cas12a_expr</span> {
        <span class="kw">promoter</span>: pTet
        <span class="kw">rbs</span>:      BBa_B0034
        <span class="kw">gene</span>:     <span class="str">Cas12a</span>   <span class="cm">// PAM: 5'-TTTV-3' (T-rich)</span>
        <span class="kw">terminator</span>: BBa_B0015
    }

    <span class="cm">// Cas12a procesa su propio crRNA array</span>
    <span class="cm">// No necesita tracrRNA (a diferencia de Cas9)</span>
    <span class="kw">pam</span>: <span class="str">"TTTV"</span>
    <span class="kw">cut_type</span>: <span class="str">"staggered"</span>  <span class="cm">// Corte escalonado 18/23 nt desde PAM</span>

    <span class="kw">organism</span>: <span class="type">E_coli</span>
}</pre>
</div>

<h3>Tabla comparativa de nucleasas CRISPR</h3>
<table class="tut-table">
  <tr><th>Nucleasa</th><th>PAM</th><th>Corte</th><th>Tamaño</th><th>Uso principal</th></tr>
  <tr><td>SpCas9</td><td>NGG</td><td>Blunt DSB</td><td>1368 aa</td><td>Knockout, HDR, base editing</td></tr>
  <tr><td>dCas9</td><td>NGG</td><td>No corta</td><td>1368 aa</td><td>CRISPRi, CRISPRa, imaging</td></tr>
  <tr><td>Cas12a</td><td>TTTV</td><td>Staggered</td><td>1307 aa</td><td>AT-rich genomes, multiplexing</td></tr>
  <tr><td>Cas13a</td><td>N/A (RNA)</td><td>RNA target</td><td>~1100 aa</td><td>RNA knockdown, diagnostics (SHERLOCK)</td></tr>
</table>
      `,
    },

    {
      id: 'bioscript-killswitch',
      part: 'II',
      icon: '☠️',
      title: 'Kill Switches y Biocontención',
      subtitle: 'Sistemas toxina-antitoxina y bioseguridad programada',
      content: `
<h2>☠️ Kill Switches y Biocontención</h2>
<p class="tut-intro">Un <strong>kill switch</strong> es un mecanismo de bioseguridad que mata las células 
cuando pierden una señal esencial. Es la "cláusula de emergencia" de la biología sintética.</p>

<h3>Sistema toxina-antitoxina (TA)</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Kill switch CcdB/CcdA</div>
<pre><span class="kw">device</span> <span class="fn">KillSwitch_CcdB</span> {
    <span class="cm">// Toxina siempre expresada</span>
    <span class="cm">// Antitoxina solo cuando hay señal → célula vive</span>
    <span class="cm">// Sin señal → antitoxina se degrada → toxina mata</span>

    <span class="kw">circuit</span> <span class="fn">toxin</span> {
        <span class="kw">promoter</span>:   <span class="str">BBa_J23100</span>  <span class="cm">// Constitutivo (siempre ON)</span>
        <span class="kw">rbs</span>:        <span class="str">BBa_B0034</span>
        <span class="kw">gene</span>:       <span class="str">ccdB</span>        <span class="cm">// Toxina: poisons DNA gyrase</span>
        <span class="kw">terminator</span>: <span class="str">BBa_B0015</span>
    }

    <span class="kw">circuit</span> <span class="fn">antitoxin</span> {
        <span class="kw">promoter</span>:   <span class="str">pLac</span>        <span class="cm">// Solo con IPTG (señal)</span>
        <span class="kw">rbs</span>:        <span class="str">BBa_B0034</span>
        <span class="kw">gene</span>:       <span class="str">CcdA</span>        <span class="cm">// Antitoxina: neutraliza CcdB</span>
        <span class="kw">tag</span>:        <span class="str">ssrA_LAA</span>    <span class="cm">// Degradación rápida (t½=40min)</span>
        <span class="kw">terminator</span>: <span class="str">BBa_B0015</span>
    }

    <span class="cm">// Lógica:</span>
    <span class="cm">// IPTG presente → CcdA ON → neutraliza CcdB → VIVE</span>
    <span class="cm">// IPTG ausente  → CcdA se degrada → CcdB mata → MUERE</span>

    <span class="kw">organism</span>: <span class="type">E_coli</span>
    <span class="kw">biosafety</span>: BSL-1
}</pre>
</div>

<h3>Kill switch con redundancia (N capas)</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Kill switch redundante — mayor fiabilidad</div>
<pre><span class="kw">device</span> <span class="fn">RedundantKillSwitch</span> {
    <span class="cm">// Stirling et al., Mol. Syst. Biol. 13, 922 (2017)</span>
    <span class="cm">// Múltiples mecanismos ortogonales</span>

    <span class="cm">// Capa 1: CcdB/CcdA (poisons gyrase)</span>
    <span class="kw">circuit</span> <span class="fn">layer1_toxin</span> {
        <span class="kw">promoter</span>: BBa_J23100
        <span class="kw">rbs</span>:      BBa_B0034
        <span class="kw">gene</span>:     <span class="str">ccdB</span>
        <span class="kw">terminator</span>: BBa_B0015
    }
    <span class="kw">circuit</span> <span class="fn">layer1_antitoxin</span> {
        <span class="kw">promoter</span>: pLac
        <span class="kw">rbs</span>:      BBa_B0034
        <span class="kw">gene</span>:     <span class="str">CcdA</span>
        <span class="kw">tag</span>:      ssrA_LAA
        <span class="kw">terminator</span>: BBa_B0015
    }

    <span class="cm">// Capa 2: MazF/MazE (cleaves mRNA)</span>
    <span class="kw">circuit</span> <span class="fn">layer2_toxin</span> {
        <span class="kw">promoter</span>: BBa_J23100
        <span class="kw">rbs</span>:      BBa_B0032
        <span class="kw">gene</span>:     <span class="str">MazF</span>
        <span class="kw">terminator</span>: BBa_B0015
    }
    <span class="kw">circuit</span> <span class="fn">layer2_antitoxin</span> {
        <span class="kw">promoter</span>: pBad
        <span class="kw">rbs</span>:      BBa_B0034
        <span class="kw">gene</span>:     <span class="str">MazE</span>
        <span class="kw">tag</span>:      ssrA_LAA
        <span class="kw">terminator</span>: BBa_B0015
    }

    <span class="cm">// P(escape) = P(ccdB mutación) × P(MazF mutación)</span>
    <span class="cm">// Con 2 capas: P ~ 10⁻¹⁶ por generación</span>

    <span class="kw">organism</span>: <span class="type">E_coli</span>
    <span class="kw">biosafety</span>: BSL-1
    <span class="kw">containment_level</span>: <span class="str">"enhanced"</span>
}</pre>
</div>

<h3>Tipos de sistemas de muerte celular</h3>
<table class="tut-table">
  <tr><th>Sistema</th><th>Mecanismo</th><th>Antitoxina</th><th>Velocidad</th></tr>
  <tr><td>CcdB/CcdA</td><td>Envenena DNA girasa → DSBs letales</td><td>CcdA</td><td>~2-4 horas</td></tr>
  <tr><td>MazF/MazE</td><td>Corta mRNAs en secuencias ACA</td><td>MazE</td><td>~1-2 horas</td></tr>
  <tr><td>Holin/Antiholin</td><td>Poros en membrana → lisis celular</td><td>S107</td><td>Minutos</td></tr>
</table>
      `,
    },

    {
      id: 'bioscript-qsensing',
      part: 'II',
      icon: '📡',
      title: 'Quorum Sensing y Comunicación Celular',
      subtitle: 'Comunicación célula-célula con AHL y sistemas Lux',
      content: `
<h2>📡 Quorum Sensing — Comunicación Celular</h2>
<p class="tut-intro">El <strong>quorum sensing</strong> permite que las bacterias detecten su densidad poblacional y 
activen genes colectivamente. Es como una "votación" molecular.</p>

<h3>Sistema Lux (Vibrio fischeri)</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Circuito de quorum sensing con bioluminiscencia</div>
<pre><span class="kw">device</span> <span class="fn">QuorumSensing_Lux</span> {
    <span class="cm">// Vibrio fischeri bioluminescence system</span>
    <span class="cm">// Cuando hay suficientes bacterias → se iluminan</span>

    <span class="kw">circuit</span> <span class="fn">signal_producer</span> {
        <span class="kw">promoter</span>:   <span class="str">BBa_J23100</span>  <span class="cm">// Constitutivo</span>
        <span class="kw">rbs</span>:        <span class="str">BBa_B0034</span>
        <span class="kw">gene</span>:       <span class="str">LuxI</span>        <span class="cm">// Sintetiza AHL (3-oxo-C6-HSL)</span>
        <span class="kw">terminator</span>: <span class="str">BBa_B0015</span>
    }

    <span class="kw">circuit</span> <span class="fn">signal_receiver</span> {
        <span class="kw">promoter</span>:   <span class="str">BBa_J23100</span>
        <span class="kw">rbs</span>:        <span class="str">BBa_B0034</span>
        <span class="kw">gene</span>:       <span class="str">LuxR</span>        <span class="cm">// Receptor: se activa con AHL</span>
        <span class="kw">terminator</span>: <span class="str">BBa_B0015</span>
    }

    <span class="kw">circuit</span> <span class="fn">output</span> {
        <span class="kw">promoter</span>:   <span class="str">pLux</span>        <span class="cm">// Activado por LuxR+AHL</span>
        <span class="kw">rbs</span>:        <span class="str">BBa_B0034</span>
        <span class="kw">gene</span>:       <span class="str">BBa_E0040</span>   <span class="cm">// GFP — o LuxCDABE para bioluminiscencia</span>
        <span class="kw">terminator</span>: <span class="str">BBa_B0015</span>
    }

    <span class="cm">// Pocas células: [AHL] baja → LuxR inactivo → pLux OFF</span>
    <span class="cm">// Muchas células: [AHL] > threshold → LuxR activado → pLux ON → GFP</span>

    <span class="kw">organism</span>: <span class="type">E_coli</span>
}</pre>
</div>

<h3>Patrón de señalización sender-receiver</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Dos poblaciones celulares comunicándose</div>
<pre><span class="cm">// Población 1: Sender (envía AHL)</span>
<span class="kw">circuit</span> <span class="fn">sender</span> {
    <span class="kw">promoter</span>: pTet            <span class="cm">// Inducible por aTc</span>
    <span class="kw">rbs</span>:      BBa_B0034
    <span class="kw">gene</span>:     <span class="str">LuxI</span>            <span class="cm">// Produce AHL → difunde al medio</span>
    <span class="kw">terminator</span>: BBa_B0015
    <span class="kw">organism</span>: <span class="type">E_coli</span>
}

<span class="cm">// Población 2: Receiver (detecta AHL y responde)</span>
<span class="kw">device</span> <span class="fn">receiver</span> {
    <span class="kw">circuit</span> <span class="fn">luxR_expr</span> {
        <span class="kw">promoter</span>: BBa_J23100
        <span class="kw">rbs</span>:      BBa_B0034
        <span class="kw">gene</span>:     <span class="str">LuxR</span>
        <span class="kw">terminator</span>: BBa_B0015
    }
    <span class="kw">circuit</span> <span class="fn">response</span> {
        <span class="kw">promoter</span>: pLux
        <span class="kw">rbs</span>:      BBa_B0034
        <span class="kw">gene</span>:     <span class="str">mCherry</span>         <span class="cm">// Red fluorescence</span>
        <span class="kw">terminator</span>: BBa_B0015
    }
    <span class="kw">organism</span>: <span class="type">E_coli</span>
}</pre>
</div>
      `,
    },

    {
      id: 'bioscript-recombinases',
      part: 'II',
      icon: '🔀',
      title: 'Recombinasas y Memoria Genética',
      subtitle: 'Cre-lox, Bxb1, Flp: circuitos de memoria digital',
      content: `
<h2>🔀 Recombinasas y Memoria Genética</h2>
<p class="tut-intro">Las <strong>recombinasas</strong> son enzimas que reorganizan el ADN. 
Usadas en biología sintética como "interruptores permanentes" — circuitos de memoria digital que 
recuerdan un evento incluso después de que la señal desaparece.</p>

<h3>Cre-loxP: Interruptor reversible</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Switch con Cre recombinase</div>
<pre><span class="kw">device</span> <span class="fn">Cre_Switch</span> {
    <span class="cm">// Cre invierte ADN entre loxP sites (inversión = toggle)</span>

    <span class="kw">circuit</span> <span class="fn">cre_expression</span> {
        <span class="kw">promoter</span>: pBad          <span class="cm">// Arabinosa-inducible</span>
        <span class="kw">rbs</span>:      BBa_B0034
        <span class="kw">gene</span>:     <span class="str">Cre</span>           <span class="cm">// 343 aa, tyrosine recombinase</span>
        <span class="kw">terminator</span>: BBa_B0015
    }

    <span class="cm">// Región flanqueada por loxP (34bp cada uno)</span>
    <span class="cm">// loxP invertidos → Cre invierte el segmento (toggle ON/OFF)</span>
    <span class="cm">// loxP directos → Cre elimina el segmento (deleción permanente)</span>

    <span class="kw">organism</span>: <span class="type">E_coli</span>
}</pre>
</div>

<h3>Bxb1: Memoria digital irreversible</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Bit de memoria con Bxb1 integrase</div>
<pre><span class="kw">device</span> <span class="fn">GeneticMemory</span> {
    <span class="cm">// Bonnet J. et al., Science 340, 599-603 (2013)</span>
    <span class="cm">// Bxb1 integrase: attP × attB → attL + attR (IRREVERSIBLE)</span>

    <span class="kw">circuit</span> <span class="fn">write_signal</span> {
        <span class="kw">promoter</span>: pTet
        <span class="kw">rbs</span>:      BBa_B0034
        <span class="kw">gene</span>:     <span class="str">Bxb1</span>          <span class="cm">// Serine integrase (500 aa)</span>
        <span class="kw">terminator</span>: BBa_B0015
    }

    <span class="cm">// El ADN entre attP y attB se invierte → activa output</span>
    <span class="cm">// Una vez invertido, NO hay vuelta atrás (sin excisionase)</span>
    <span class="cm">// = 1 bit de memoria digital permanente</span>

    <span class="kw">circuit</span> <span class="fn">readout</span> {
        <span class="kw">promoter</span>: BBa_J23100   <span class="cm">// Constitutivo (siempre intenta leer)</span>
        <span class="kw">rbs</span>:      BBa_B0034
        <span class="kw">gene</span>:     BBa_E0040    <span class="cm">// GFP — visible solo si Bxb1 invirtió</span>
        <span class="kw">terminator</span>: BBa_B0015
    }

    <span class="kw">organism</span>: <span class="type">E_coli</span>
}</pre>
</div>
      `,
    },

    {
      id: 'bioscript-simulation',
      part: 'II',
      icon: '📊',
      title: 'Simulación y Verificación',
      subtitle: 'simulate(), verify(), optimize() — del código al comportamiento',
      content: `
<h2>📊 Simulación y Verificación</h2>

<h3>simulate() — Ejecutar simulación</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Diferentes métodos de simulación</div>
<pre><span class="cm">// Simulación estocástica (Gillespie SSA)</span>
<span class="kw">simulate</span>(HelloGFP, {
    <span class="kw">time</span>: <span class="num">24</span>,              <span class="cm">// horas</span>
    <span class="kw">method</span>: <span class="str">"gillespie"</span>,   <span class="cm">// Gillespie Direct Method (1977)</span>
    <span class="kw">runs</span>: <span class="num">1000</span>,            <span class="cm">// 1000 trayectorias estocásticas</span>
})

<span class="cm">// Simulación determinística (ODE)</span>
<span class="kw">simulate</span>(ToggleSwitch, {
    <span class="kw">time</span>: <span class="num">48</span>,
    <span class="kw">method</span>: <span class="str">"ode"</span>,         <span class="cm">// Runge-Kutta 4th order</span>
    <span class="kw">dt</span>: <span class="num">0.01</span>,              <span class="cm">// paso de tiempo (horas)</span>
})

<span class="cm">// Flux Balance Analysis (metabolismo)</span>
<span class="kw">simulate</span>(LycopeneBiosynthesis, {
    <span class="kw">method</span>: <span class="str">"fba"</span>,         <span class="cm">// Programación lineal</span>
    <span class="kw">objective</span>: <span class="str">"maximize"</span>, <span class="cm">// Maximizar producción</span>
    <span class="kw">target</span>: <span class="str">"Lycopene"</span>,
})</pre>
</div>

<h3>verify() — Verificación formal</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Verificar propiedades del circuito</div>
<pre><span class="cm">// ¿El toggle switch es realmente biestable?</span>
<span class="kw">verify</span>(ToggleSwitch, {
    <span class="kw">bistability</span>: <span class="kw">true</span>,         <span class="cm">// ¿Tiene 2 estados estables?</span>
    <span class="kw">oscillation</span>: <span class="kw">false</span>,        <span class="cm">// ¿No oscila? (no debería)</span>
    <span class="kw">deadlock_free</span>: <span class="kw">true</span>,       <span class="cm">// ¿No hay estados muertos?</span>
})

<span class="cm">// ¿El repressilator oscila?</span>
<span class="kw">verify</span>(Repressilator, {
    <span class="kw">oscillation</span>: <span class="kw">true</span>,
    <span class="kw">period_range</span>: [<span class="num">120</span>, <span class="num">200</span>], <span class="cm">// minutos (esperado ~160 min)</span>
})</pre>
</div>

<h3>optimize() — Optimización de diseño</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Optimización de codones, RBS, flujo</div>
<pre><span class="cm">// Optimizar codones para E. coli</span>
<span class="kw">optimize</span>(tetR, <span class="type">E_coli</span>, {
    <span class="kw">strategy</span>: <span class="str">"codon"</span>,
    <span class="kw">CAI_target</span>: <span class="num">0.85</span>,       <span class="cm">// Codon Adaptation Index objetivo</span>
})

<span class="cm">// Optimizar fuerza del RBS</span>
<span class="kw">optimize</span>(HelloGFP, <span class="type">E_coli</span>, {
    <span class="kw">strategy</span>: <span class="str">"rbs"</span>,
    <span class="kw">target_TIR</span>: <span class="num">10000</span>,     <span class="cm">// Translation Initiation Rate deseado</span>
})

<span class="cm">// Optimizar flujo metabólico</span>
<span class="kw">optimize</span>(LycopeneBiosynthesis, <span class="type">E_coli</span>, {
    <span class="kw">strategy</span>: <span class="str">"flux"</span>,
    <span class="kw">maximize</span>: <span class="str">"Lycopene"</span>,
    <span class="kw">constraints</span>: { growth_rate: <span class="num">0.3</span> },  <span class="cm">// h⁻¹ mínimo</span>
})</pre>
</div>

<h3>compile() — Compilación multi-target</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Compilar a diferentes formatos</div>
<pre><span class="kw">compile</span>(ToggleSwitch, <span class="str">"sbol3"</span>)     <span class="cm">// → SBOL 3.0 XML</span>
<span class="kw">compile</span>(ToggleSwitch, <span class="str">"genbank"</span>)    <span class="cm">// → GenBank flat file</span>
<span class="kw">compile</span>(ToggleSwitch, <span class="str">"fasta"</span>)      <span class="cm">// → FASTA sequence</span>
<span class="kw">compile</span>(ToggleSwitch, <span class="str">"dna_sequence"</span>) <span class="cm">// → Plain DNA string</span></pre>
</div>
      `,
    },

    {
      id: 'bioscript-functions',
      part: 'II',
      icon: '⚙️',
      title: 'Funciones y Estructuras',
      subtitle: 'fn, struct, control de flujo, funciones biológicas',
      content: `
<h2>⚙️ Funciones, Estructuras y Control de Flujo</h2>

<h3>Funciones</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Definición de funciones</div>
<pre><span class="cm">// Función simple</span>
<span class="kw">fn</span> <span class="fn">calculate_gc</span>(seq: <span class="type">DNA</span>) <span class="op">→</span> <span class="type">Float</span> {
    <span class="kw">let</span> gc = count(seq, <span class="str">"G"</span>) + count(seq, <span class="str">"C"</span>)
    <span class="kw">return</span> gc / length(seq) * <span class="num">100.0</span>
}

<span class="cm">// Función biológica</span>
<span class="kw">fn</span> <span class="fn">hill_function</span>(x: <span class="type">Float</span>, K: <span class="type">Float</span>, n: <span class="type">Float</span>) <span class="op">→</span> <span class="type">Float</span> {
    <span class="cm">// Hill equation: f(x) = x^n / (K^n + x^n)</span>
    <span class="kw">return</span> x**n / (K**n + x**n)
}

<span class="cm">// Uso de funciones built-in</span>
<span class="kw">let</span> protein_seq = <span class="kw">translate</span>(<span class="str">"ATGAAACCG..."</span>)
<span class="kw">let</span> rna = <span class="kw">transcribe</span>(<span class="str">"ATGAAACCG..."</span>)
<span class="kw">let</span> structure = <span class="kw">fold</span>(rna, <span class="str">"nussinov"</span>)
<span class="kw">let</span> rc = <span class="kw">reverse_complement</span>(<span class="str">"ATGCGATCG"</span>)
<span class="cm">// → "CGATCGCAT"</span></pre>
</div>

<h3>Estructuras (struct)</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Definición de tipos de datos personalizados</div>
<pre><span class="kw">struct</span> <span class="type">GeneticPart</span> {
    name: <span class="type">String</span>,
    sequence: <span class="type">DNA</span>,
    strength: <span class="type">Float</span>,
    organism: <span class="type">String</span>,
}

<span class="kw">struct</span> <span class="type">SimulationResult</span> {
    time_points: [<span class="type">Float</span>],
    concentrations: [<span class="type">Float</span>],
    steady_state: <span class="type">Bool</span>,
}

<span class="kw">let</span> myPart = <span class="type">GeneticPart</span> {
    name: <span class="str">"Custom promoter"</span>,
    sequence: <span class="str">"TTGACAGCTAGCTCAGTCCTAGG"</span>,
    strength: <span class="num">0.85</span>,
    organism: <span class="str">"E. coli"</span>,
}</pre>
</div>

<h3>Control de flujo</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 if/else, for, while</div>
<pre><span class="cm">// Condicional</span>
<span class="kw">if</span> gc_content > <span class="num">60.0</span> {
    <span class="cm">// Alto GC → posibles problemas de expresión en E. coli</span>
    warn(<span class="str">"GC% muy alto para E. coli"</span>)
} <span class="kw">else if</span> gc_content < <span class="num">30.0</span> {
    warn(<span class="str">"GC% muy bajo — inestabilidad del mRNA"</span>)
}

<span class="cm">// Bucle for</span>
<span class="kw">for</span> promoter <span class="kw">in</span> anderson_library {
    <span class="kw">simulate</span>(circuit_with(promoter), { time: <span class="num">24</span> })
}

<span class="cm">// Bucle while (simulación manual)</span>
<span class="kw">mut</span> t = <span class="num">0.0</span>
<span class="kw">while</span> t < <span class="num">24.0</span> {
    update_concentrations(dt: <span class="num">0.01</span>)
    t = t + <span class="num">0.01</span>
}</pre>
</div>

<h3>Funciones biológicas built-in</h3>
<table class="tut-table">
  <tr><th>Función</th><th>Descripción</th><th>Ejemplo</th></tr>
  <tr><td><code>translate()</code></td><td>ADN → Proteína (tabla codones)</td><td><code>translate("ATGAAA...")</code></td></tr>
  <tr><td><code>transcribe()</code></td><td>ADN → mRNA (T→U)</td><td><code>transcribe("ATGAAA...")</code></td></tr>
  <tr><td><code>fold()</code></td><td>Predice estructura 2° del RNA</td><td><code>fold(rna, "nussinov")</code></td></tr>
  <tr><td><code>reverse_complement()</code></td><td>Complemento reverso de ADN</td><td><code>reverse_complement("ATCG")</code></td></tr>
  <tr><td><code>codon_optimize()</code></td><td>Optimiza codones para organismo</td><td><code>codon_optimize(prot, "E_coli")</code></td></tr>
  <tr><td><code>blast()</code></td><td>Búsqueda BLAST contra NCBI</td><td><code>blast(seq, "nt")</code></td></tr>
  <tr><td><code>align()</code></td><td>Alineamiento de secuencias</td><td><code>align(seq1, seq2, "nw")</code></td></tr>
</table>
      `,
    },

    {
      id: 'bioscript-biosafety',
      part: 'II',
      icon: '🛡️',
      title: 'Bioseguridad en BioScript',
      subtitle: 'BSL, organismos, kill switches, containment obligatorio',
      content: `
<h2>🛡️ Bioseguridad Integrada en el Lenguaje</h2>
<p class="tut-intro">BioScript no es solo un lenguaje de programación genética — es un lenguaje con bioseguridad 
integrada. El compilador verifica nivel BSL, organismos, secuencias peligrosas y containment.</p>

<h3>Declaración de bioseguridad obligatoria</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Bioseguridad como parte del diseño</div>
<pre><span class="kw">device</span> <span class="fn">MiDispositivo</span> {
    <span class="kw">organism</span>:  <span class="type">E_coli</span>     <span class="cm">// Organismo chassis</span>
    <span class="kw">biosafety</span>: BSL-1       <span class="cm">// Nivel de bioseguridad requerido</span>

    <span class="cm">// ... circuitos ...</span>

    <span class="cm">// Si el compilador detecta un organismo BSL-2+:</span>
    <span class="cm">// ERROR: organism "Y. pestis" requires BSL-3, declared BSL-1</span>
}</pre>
</div>

<h3>Verificaciones automáticas del compilador</h3>
<table class="tut-table">
  <tr><th>Verificación</th><th>Descripción</th><th>Acción</th></tr>
  <tr><td>BSL mismatch</td><td>Organismo requiere BSL mayor al declarado</td><td>Error de compilación</td></tr>
  <tr><td>Select Agents</td><td>Secuencia coincide con agente de bioterrorismo</td><td>Error + alerta</td></tr>
  <tr><td>Dual-use</td><td>Diseño con potencial uso dual</td><td>Warning + documentación requerida</td></tr>
  <tr><td>Sin containment</td><td>Organismo modificado sin kill switch</td><td>Warning + sugerencia</td></tr>
  <tr><td>AMR genes</td><td>Resistencia a antibióticos de último recurso</td><td>Warning + alternativas</td></tr>
  <tr><td>Toxin genes</td><td>Toxinas sin antitoxina</td><td>Error (diseño peligroso)</td></tr>
</table>

<h3>Marco regulatorio (11 marcos)</h3>
<p>El panel de bioseguridad verifica automáticamente cumplimiento con:</p>
<ul>
  <li><strong>WHO</strong> Lab Biosafety Manual 4th Ed. (2020)</li>
  <li><strong>NIH</strong> Guidelines for Research Involving rDNA</li>
  <li><strong>EU</strong> Directive 2009/41/EC (contained use of GMOs)</li>
  <li><strong>iGEM</strong> Safety Policies & Whitelist</li>
  <li><strong>Australia Gene Technology Act</strong></li>
  <li><strong>Cartagena Protocol</strong> on Biosafety</li>
  <li><strong>DURC</strong> (Dual Use Research of Concern)</li>
  <li><strong>Select Agent Regulations</strong> (CDC/APHIS)</li>
  <li>Y 3 marcos más...</li>
</ul>
      `,
    },

    // ═══════════════════════════════════════════════════════════════════
    // PARTE III — PROYECTOS GUIADOS
    // ═══════════════════════════════════════════════════════════════════
    {
      id: 'project-biosensor',
      part: 'III',
      icon: '🔬',
      title: 'Proyecto: Biosensor de Arsénico',
      subtitle: 'Diseña un sensor de contaminantes usando arsR',
      content: `
<h2>🔬 Proyecto Completo: Biosensor de Arsénico</h2>
<p class="tut-intro">En este proyecto diseñarás un biosensor de arsénico que detecta contaminación 
en agua. El límite de la OMS es 10 μg/L. Nuestro sensor reportará con GFP.</p>

<h3>Paso 1: Entender el sistema arsR</h3>
<p><strong>ArsR</strong> es un represor metalorregulatorio. Sin arsénico, reprime el promotor Pars. 
Cuando As(III) se une a ArsR, lo libera del ADN → Pars se activa → transcripción del reportero.</p>

<h3>Paso 2: Diseñar el circuito</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Biosensor de arsénico completo</div>
<pre><span class="kw">device</span> <span class="fn">ArsenicSensor</span> {
    <span class="cm">// Biosensor para agua contaminada</span>
    <span class="cm">// LOD: ~10 ppb (WHO limit: 10 μg/L)</span>

    <span class="kw">circuit</span> <span class="fn">sensor_module</span> {
        <span class="kw">promoter</span>:   <span class="str">BBa_J23100</span>  <span class="cm">// Constitutivo</span>
        <span class="kw">rbs</span>:        <span class="str">BBa_B0034</span>
        <span class="kw">gene</span>:       <span class="str">arsR</span>        <span class="cm">// Represor arsenic-responsive</span>
        <span class="kw">terminator</span>: <span class="str">BBa_B0015</span>
    }

    <span class="kw">circuit</span> <span class="fn">reporter</span> {
        <span class="kw">promoter</span>:   <span class="str">Pars</span>        <span class="cm">// Reprimido por ArsR, liberado por As(III)</span>
        <span class="kw">insulator</span>:  <span class="str">RiboJ</span>       <span class="cm">// Reduce variabilidad</span>
        <span class="kw">rbs</span>:        <span class="str">BBa_B0034</span>
        <span class="kw">gene</span>:       <span class="str">BBa_E0040</span>   <span class="cm">// GFP — verde = arsénico detectado</span>
        <span class="kw">terminator</span>: <span class="str">BBa_B0015</span>
    }

    <span class="kw">organism</span>: <span class="type">E_coli</span>
    <span class="kw">biosafety</span>: BSL-1
    <span class="kw">containment</span>: <span class="str">"kill_switch_required"</span>
}

<span class="cm">// Simular respuesta a diferentes concentraciones de As</span>
<span class="kw">simulate</span>(ArsenicSensor, {
    <span class="kw">method</span>: <span class="str">"ode"</span>,
    <span class="kw">time</span>: <span class="num">12</span>,             <span class="cm">// horas</span>
    <span class="kw">inducer</span>: <span class="str">"As_III"</span>,
    <span class="kw">concentrations</span>: [<span class="num">0</span>, <span class="num">5</span>, <span class="num">10</span>, <span class="num">50</span>, <span class="num">100</span>],  <span class="cm">// ppb</span>
})</pre>
</div>

<h3>Paso 3: Verificar y compilar</h3>
<p>Compila con <code>Ctrl+Shift+B</code>. Revisa el panel OUTPUT para errores, 
el panel SBOL para el diseño estándar, y el panel PROTOCOL para el protocolo de laboratorio.</p>

<div class="tut-callout tut-callout-success">
  <strong>🎉 ¡Proyecto completado!</strong> Has diseñado un biosensor de arsénico funcional que podría 
  desplegarse en comunidades con agua contaminada. Proyectos similares han ganado medallas de oro en iGEM.
</div>
      `,
    },

    {
      id: 'ide-workflows',
      part: 'I',
      icon: '🧭',
      title: 'Flujo de trabajo recomendado en SynBio Studio',
      subtitle: 'Del diseño inicial a la validación sin perderte entre paneles',
      duration: '10 min',
      level: 'Fundamentos',
      goals: ['Organizar un proyecto desde cero', 'Saber qué panel abrir en cada fase', 'Reducir errores por trabajar en orden incorrecto'],
      tags: ['workflow', 'ide', 'project', 'validacion'],
      content: `
<h2>🧭 Flujo de trabajo recomendado en SynBio Studio</h2>
<p class="tut-intro">La forma más rápida de atascarse en biología sintética es mezclar diseño, simulación y validación sin un orden claro. Este flujo te da una secuencia práctica para trabajar como si SynBio Studio fuera tu banco digital.</p>

<h3>Fase 1: Definir objetivo biológico</h3>
<p>Antes de escribir una línea de BioScript, responde tres preguntas:</p>
<ul>
  <li>¿Qué señal entra al sistema?</li>
  <li>¿Qué salida medible esperas?</li>
  <li>¿En qué organismo y contexto funcionará?</li>
</ul>

<h3>Fase 2: Bosquejar arquitectura</h3>
<table class="tut-table">
  <tr><th>Paso</th><th>Panel</th><th>Resultado</th></tr>
  <tr><td>Seleccionar chassis</td><td>Explorer → Organismos</td><td>Host compatible y BSL claro</td></tr>
  <tr><td>Elegir partes</td><td>Partes / IntelliSense</td><td>Promotores, RBS, genes y terminadores</td></tr>
  <tr><td>Mapear lógica</td><td>Canvas</td><td>Diagrama visual del circuito</td></tr>
  <tr><td>Escribir diseño</td><td>Editor</td><td>Código BioScript ejecutable</td></tr>
  <tr><td>Compilar</td><td>Simulation / Output</td><td>Diagnósticos, SBOL, protocolo y costes</td></tr>
  <tr><td>Validar seguridad</td><td>Safety</td><td>BSL, riesgos y containment</td></tr>
  <tr><td>Iterar</td><td>Simulation + Tests</td><td>Versión siguiente más robusta</td></tr>
</table>

<h3>Orden de trabajo recomendado</h3>
<ol class="tut-steps">
  <li>Empieza por un circuito mínimo que sí compile.</li>
  <li>Añade una sola complejidad por iteración: regulación, feedback, multiplexado o containment.</li>
  <li>Compila después de cada cambio estructural, no al final.</li>
  <li>Simula primero con parámetros simples y luego con escenarios realistas.</li>
  <li>Haz la revisión de bioseguridad antes de pensar en despliegue o escalado.</li>
</ol>

<div class="tut-callout tut-callout-tip">
  <strong>Regla práctica:</strong> si no puedes explicarlo como <em>entrada → procesamiento → salida → contención</em>, todavía no está listo para pasar a simulación avanzada.
</div>
      `,
    },

    {
      id: 'ide-shortcuts',
      part: 'I',
      icon: '⌨️',
      title: 'Atajos y navegación rápida',
      subtitle: 'Moverte por el IDE como una herramienta de producción, no como una demo',
      duration: '7 min',
      level: 'Fundamentos',
      goals: ['Aprender los atajos que realmente aceleran trabajo diario', 'Reducir clics repetitivos', 'Navegar entre diseño, compilación y diagnóstico'],
      tags: ['shortcuts', 'navigation', 'productivity'],
      content: `
<h2>⌨️ Atajos y navegación rápida</h2>
<p class="tut-intro">Cuando trabajas con iteraciones cortas, los atajos dejan de ser comodidad y pasan a ser parte del método experimental.</p>

<h3>Atajos que debes memorizar primero</h3>
<table class="tut-table">
  <tr><th>Acción</th><th>Atajo</th><th>Cuándo usarlo</th></tr>
  <tr><td>Nuevo archivo BioScript</td><td><code>Ctrl+N</code></td><td>Crear un ensayo rápido</td></tr>
  <tr><td>Abrir archivo</td><td><code>Ctrl+O</code></td><td>Cargar diseño existente</td></tr>
  <tr><td>Compilar</td><td><code>Ctrl+Shift+B</code></td><td>Verificar sintaxis, outputs y costes</td></tr>
  <tr><td>Buscar</td><td><code>Ctrl+F</code></td><td>Encontrar genes, promotores o parámetros</td></tr>
  <tr><td>Explorer</td><td><code>Ctrl+Shift+E</code></td><td>Volver al contexto del proyecto</td></tr>
  <tr><td>Terminal</td><td><code>Ctrl+&#96;</code></td><td>Automatización o utilidades locales</td></tr>
  <tr><td>Debug genético</td><td><code>F5</code></td><td>Inspección paso a paso</td></tr>
  <tr><td>Outline</td><td><code>Ctrl+Shift+O</code></td><td>Saltar entre circuitos o funciones</td></tr>
  <tr><td>Tests</td><td><code>Ctrl+Shift+T</code></td><td>Ejecutar suite biológica</td></tr>
 </table>

<h3>Patrón de navegación útil</h3>
<div class="tut-code-block">
<div class="tut-code-title">Secuencia recomendada en iteraciones cortas</div>
<pre>Ctrl+N  → escribir circuito mínimo
Ctrl+Shift+B → compilar
Ctrl+Shift+G → abrir simulación
F5 → debug si la dinámica no cuadra
Ctrl+Shift+T → fijar el comportamiento en tests</pre>
</div>

<div class="tut-callout tut-callout-info">
  <strong>Consejo operativo:</strong> usa el panel inferior como consola de evidencia. No cierres Output, Problems y Protocol mientras iteras. Son tu rastro de decisión técnica.
</div>
      `,
    },

    {
      id: 'bioscript-sequences',
      part: 'II',
      icon: '🧬',
      title: 'Secuencias, anotaciones y constraints',
      subtitle: 'Cómo modelar ADN real sin caer en cadenas de texto sin semántica',
      duration: '12 min',
      level: 'Intermedio',
      goals: ['Definir secuencias reutilizables', 'Anotar dominios y restricciones', 'Evitar errores comunes de ensamblaje'],
      tags: ['sequence', 'dna', 'constraints', 'annotation'],
      content: `
<h2>🧬 Secuencias, anotaciones y constraints</h2>
<p class="tut-intro">En BioScript una secuencia no debería ser solo una cadena de bases. Debe tener propósito, contexto y restricciones verificables.</p>

<h3>Secuencias con intención</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Reutilizar secuencias bien nombradas</div>
<pre><span class="kw">sequence</span> <span class="fn">promoter_core</span> = <span class="str">"TTGACATCTAGACTGATAAT"</span>
<span class="kw">sequence</span> <span class="fn">rbs_standard</span> = <span class="str">"AGGAGG"</span>
<span class="kw">sequence</span> <span class="fn">gfp_cds</span> = <span class="str">"ATGCGTAAAGGAGAAGAACTTTTC..."</span>

<span class="kw">let</span> <span class="fn">expression_cassette</span> = promoter_core + rbs_standard + gfp_cds</pre>
</div>

<h3>Constraints útiles</h3>
<table class="tut-table">
  <tr><th>Constraint</th><th>Qué evita</th></tr>
  <tr><td><code>max_homopolymer</code></td><td>Runs largos difíciles de sintetizar</td></tr>
  <tr><td><code>forbid_site</code></td><td>Sitios de restricción incompatibles con ensamblaje</td></tr>
  <tr><td><code>gc_range</code></td><td>Extremos que dañan estabilidad o síntesis</td></tr>
  <tr><td><code>avoid_hairpins</code></td><td>Estructuras secundarias indeseadas</td></tr>
</table>

<div class="tut-code-block">
<div class="tut-code-title">📄 Declarar restricciones desde el diseño</div>
<pre><span class="kw">sequence</span> <span class="fn">assembly_ready_insert</span> = <span class="str">"ATGAAACCGGTT..."</span>

<span class="kw">verify</span>(assembly_ready_insert, {
    gc_range: [<span class="num">35</span>, <span class="num">65</span>],
    forbid_site: [<span class="str">"GAATTC"</span>, <span class="str">"GGTCTC"</span>],
    max_homopolymer: <span class="num">5</span>,
    avoid_hairpins: <span class="kw">true</span>
})</pre>
</div>

<div class="tut-callout tut-callout-warning">
  <strong>Error típico:</strong> pegar una CDS optimizada en un diseño nuevo sin revisar sitios de ensamblaje, contexto del RBS ni estructura secundaria del 5' UTR.
</div>
      `,
    },

    {
      id: 'bioscript-hosts',
      part: 'II',
      icon: '🦠',
      title: 'Hosts, chassis y compatibilidad',
      subtitle: 'Elegir organismo no es un metadato: condiciona expresión, seguridad y ensamblaje',
      duration: '11 min',
      level: 'Intermedio',
      goals: ['Escoger host con criterio', 'Entender compatibilidad promotor-host', 'Evitar portar diseños de un chassis a otro sin adaptar'],
      tags: ['host', 'organism', 'chassis', 'compatibility'],
      content: `
<h2>🦠 Hosts, chassis y compatibilidad</h2>
<p class="tut-intro">Un mismo circuito puede funcionar de forma excelente en un chassis y fallar por completo en otro. En SynBio Studio debes modelar el host como parte del diseño, no como decoración.</p>

<h3>Qué cambia cuando cambias de host</h3>
<ul>
  <li>Uso de codones y velocidad de traducción.</li>
  <li>Fuerza real de promotores y sigma factors disponibles.</li>
  <li>Estabilidad plasmídica y copy number.</li>
  <li>Compatibilidad de origen de replicación y marcadores.</li>
  <li>Bioseguridad y restricciones regulatorias.</li>
</ul>

<h3>Comparativa rápida</h3>
<table class="tut-table">
  <tr><th>Host</th><th>Ventaja</th><th>Riesgo principal</th></tr>
  <tr><td><code>E_coli</code></td><td>Toolbox enorme, prototipado rápido</td><td>Resultados no siempre trasladables a eucariotas</td></tr>
  <tr><td><code>S_cerevisiae</code></td><td>Excelente para rutas y ensamblaje modular</td><td>Regulación distinta a bacterias</td></tr>
  <tr><td><code>B_subtilis</code></td><td>Secreción y resistencia ambiental</td><td>Menor ecosistema que E. coli</td></tr>
  <tr><td><code>CHO</code></td><td>Producción terapéutica</td><td>Mayor coste y tiempos de validación</td></tr>
</table>

<div class="tut-code-block">
<div class="tut-code-title">📄 Expresar intención del host en BioScript</div>
<pre><span class="kw">device</span> <span class="fn">ProductionCassette</span> {
    <span class="kw">organism</span>: <span class="type">S_cerevisiae</span>
    <span class="kw">promoter</span>: <span class="str">pGAL1</span>
    <span class="kw">gene</span>: <span class="str">crtE</span>
    <span class="kw">terminator</span>: <span class="str">ADH1t</span>
}

<span class="kw">verify</span>(ProductionCassette, {
    host_compatibility: <span class="kw">true</span>,
    codon_usage: <span class="str">"optimize"</span>
})</pre>
</div>
      `,
    },

    {
      id: 'bioscript-modules',
      part: 'II',
      icon: '🧩',
      title: 'Módulos reutilizables y diseño componible',
      subtitle: 'Cómo evitar copiar y pegar circuitos enteros en cada proyecto',
      duration: '13 min',
      level: 'Intermedio',
      goals: ['Construir piezas reutilizables', 'Separar sensor, actuador y contención', 'Hacer diseños más mantenibles'],
      tags: ['module', 'reuse', 'architecture'],
      content: `
<h2>🧩 Módulos reutilizables y diseño componible</h2>
<p class="tut-intro">Si cada nuevo proyecto empieza duplicando circuitos previos, acabas con variantes difíciles de validar. La solución es pensar en módulos biológicos con interfaces claras.</p>

<h3>Patrón recomendado</h3>
<table class="tut-table">
  <tr><th>Módulo</th><th>Responsabilidad</th></tr>
  <tr><td>Sensor</td><td>Convertir una señal ambiental en estado interno</td></tr>
  <tr><td>Procesador</td><td>Filtrar, integrar o aplicar lógica</td></tr>
  <tr><td>Actuador</td><td>Producir la salida observable</td></tr>
  <tr><td>Containment</td><td>Limitar escape o mal uso</td></tr>
</table>

<div class="tut-code-block">
<div class="tut-code-title">📄 Separar responsabilidades en módulos</div>
<pre><span class="kw">module</span> <span class="fn">ArsenicSensor</span> { ... }
<span class="kw">module</span> <span class="fn">ThresholdLogic</span> { ... }
<span class="kw">module</span> <span class="fn">GFPReporter</span> { ... }
<span class="kw">module</span> <span class="fn">KillSwitch</span> { ... }

<span class="kw">device</span> <span class="fn">FieldBiosensor</span> {
    <span class="kw">use</span> ArsenicSensor
    <span class="kw">use</span> ThresholdLogic
    <span class="kw">use</span> GFPReporter
    <span class="kw">use</span> KillSwitch
}</pre>
</div>

<div class="tut-callout tut-callout-tip">
  <strong>Buena práctica:</strong> cuando un módulo cambia de función al moverse de un proyecto a otro, no es un módulo. Es una copia disfrazada.
</div>
      `,
    },

    {
      id: 'bioscript-testing',
      part: 'II',
      icon: '🧪',
      title: 'Testing biológico y especificaciones',
      subtitle: 'Convertir comportamiento esperado en tests repetibles',
      duration: '14 min',
      level: 'Intermedio',
      goals: ['Definir tests que importan', 'Detectar regresiones de diseño', 'Pasar de intuición a criterio reproducible'],
      tags: ['testing', 'qa', 'verification'],
      content: `
<h2>🧪 Testing biológico y especificaciones</h2>
<p class="tut-intro">Un diseño no está terminado porque “parece correcto”. Está terminado cuando pasa criterios explícitos que puedes volver a ejecutar.</p>

<h3>Qué merece un test</h3>
<ul>
  <li>Respuesta mínima de salida ante una entrada concreta.</li>
  <li>Tiempo máximo hasta estado útil.</li>
  <li>Ausencia de activación en condiciones de fondo.</li>
  <li>Compatibilidad de bioseguridad y containment.</li>
  <li>Estabilidad frente a cambios razonables de parámetros.</li>
</ul>

<div class="tut-code-block">
<div class="tut-code-title">📄 Suite de pruebas para un biosensor</div>
<pre><span class="kw">test</span> <span class="fn">detects_arsenic_above_threshold</span> {
    <span class="kw">given</span> As_III = <span class="num">25</span>
    <span class="kw">when</span> simulate(ArsenicSensor, { time: <span class="num">8</span> })
    <span class="kw">then</span> GFP.output > <span class="num">500</span>
}

<span class="kw">test</span> <span class="fn">stays_quiet_without_signal</span> {
    <span class="kw">given</span> As_III = <span class="num">0</span>
    <span class="kw">when</span> simulate(ArsenicSensor, { time: <span class="num">8</span> })
    <span class="kw">then</span> GFP.output < <span class="num">50</span>
}</pre>
</div>

<h3>Qué no debe hacer un test</h3>
<table class="tut-table">
  <tr><th>Mal test</th><th>Por qué falla</th></tr>
  <tr><td>“La simulación se ve bien”</td><td>No es verificable ni reproducible</td></tr>
  <tr><td>Comparar contra un único valor exacto</td><td>No tolera ruido ni variación biológica</td></tr>
  <tr><td>Testar cinco hipótesis en uno</td><td>No sabes qué rompió cuando falla</td></tr>
</table>
      `,
    },

    {
      id: 'bioscript-debugging',
      part: 'II',
      icon: '🐞',
      title: 'Debugging de diseños biológicos',
      subtitle: 'Cómo localizar por qué un circuito no hace lo que esperas',
      duration: '12 min',
      level: 'Intermedio',
      goals: ['Aislar fallos por capas', 'Saber distinguir error estructural de error paramétrico', 'Usar el debug paso a paso con criterio'],
      tags: ['debug', 'diagnostics', 'simulation'],
      content: `
<h2>🐞 Debugging de diseños biológicos</h2>
<p class="tut-intro">Depurar un circuito genético no consiste en mirar una curva y adivinar. Consiste en desmontar el sistema por hipótesis y evidencias.</p>

<h3>Estrategia de depuración</h3>
<ol class="tut-steps">
  <li>Comprueba estructura: orden promotor-RBS-CDS-terminador.</li>
  <li>Comprueba compatibilidad: host, promotores, copy number y orígenes.</li>
  <li>Comprueba parámetros: fuerza de expresión, degradación, inducción.</li>
  <li>Comprueba interacción: feedback, represión, competición por recursos.</li>
  <li>Comprueba seguridad: si el sistema está siendo bloqueado por reglas o containment.</li>
</ol>

<div class="tut-code-block">
<div class="tut-code-title">📄 Preguntas de depuración útiles</div>
<pre>¿No expresa nada?
→ ¿Hay promotor funcional en ese host?
→ ¿El RBS está presente?
→ ¿La CDS está en frame?

¿Expresa demasiado?
→ ¿El promotor es demasiado fuerte?
→ ¿Falta degradación?
→ ¿El plásmido tiene copy number alto?

¿Oscila mal?
→ ¿Los tiempos de degradación están desalineados?
→ ¿El feedback negativo es demasiado débil?</pre>
</div>
      `,
    },

    {
      id: 'bioscript-design-patterns',
      part: 'II',
      icon: '🏗️',
      title: 'Patrones de diseño genético',
      subtitle: 'Sensores, toggles, filtros y actuadores que se reutilizan una y otra vez',
      duration: '15 min',
      level: 'Intermedio',
      goals: ['Reconocer patrones útiles', 'Elegir arquitectura según problema', 'Reutilizar diseños probados en vez de improvisar'],
      tags: ['patterns', 'architecture', 'genetic-circuits'],
      content: `
<h2>🏗️ Patrones de diseño genético</h2>
<p class="tut-intro">Muchos sistemas de biología sintética complejos se pueden descomponer en unos pocos patrones recurrentes. Aprenderlos te ahorra diseño innecesario.</p>

<table class="tut-table">
  <tr><th>Patrón</th><th>Cuándo usarlo</th><th>Ejemplo</th></tr>
  <tr><td>Sensor + reportero</td><td>Detección simple</td><td>Biosensor de metal pesado</td></tr>
  <tr><td>Toggle switch</td><td>Memoria binaria</td><td>Estado terapéutico ON/OFF</td></tr>
  <tr><td>Oscilador</td><td>Señal periódica</td><td>Expresión pulsátil</td></tr>
  <tr><td>Band-pass</td><td>Respuesta en ventana</td><td>Activación solo a concentración intermedia</td></tr>
  <tr><td>Feed-forward</td><td>Filtrar ruido o acelerar respuesta</td><td>Detección robusta de señal transitoria</td></tr>
</table>

<div class="tut-callout tut-callout-info">
  <strong>Criterio de selección:</strong> el patrón correcto no es el más sofisticado. Es el que satisface la función con menos puntos de fallo y mejor trazabilidad experimental.
</div>
      `,
    },

    {
      id: 'project-toggle-switch',
      part: 'III',
      icon: '🎚️',
      title: 'Proyecto: Toggle switch bistable',
      subtitle: 'Construir memoria genética de dos estados con LacI y TetR',
      duration: '20 min',
      level: 'Aplicado',
      goals: ['Montar una arquitectura bistable', 'Ver qué parámetros rompen la biestabilidad', 'Convertir teoría clásica en implementación'],
      tags: ['project', 'toggle', 'memory'],
      content: `
<h2>🎚️ Proyecto: Toggle switch bistable</h2>
<p class="tut-intro">En este proyecto construirás un circuito con dos estados mutuamente excluyentes. Es una de las arquitecturas fundacionales de la biología sintética moderna.</p>

<h3>Objetivo</h3>
<p>Conseguir un sistema que mantenga el estado A o B tras retirar el inductor, en lugar de volver automáticamente a un equilibrio intermedio.</p>

<h3>Checklist del proyecto</h3>
<ol class="tut-steps">
  <li>Crear dos circuitos con represión cruzada.</li>
  <li>Asignar promotores inducibles compatibles.</li>
  <li>Simular barrido de concentración de IPTG y aTc.</li>
  <li>Verificar que existan dos estados estables separados.</li>
</ol>

<div class="tut-callout tut-callout-warning">
  <strong>Punto crítico:</strong> si ambos nodos se expresan demasiado fuerte o demasiado parecido, el sistema deja de comportarse como memoria y se convierte en un regulador ruidoso.
</div>
      `,
    },

    {
      id: 'project-crispri',
      part: 'III',
      icon: '🧯',
      title: 'Proyecto: CRISPRi para knockdown reversible',
      subtitle: 'Silenciar un gen sin cortarlo usando dCas9 y gRNA',
      duration: '18 min',
      level: 'Aplicado',
      goals: ['Diseñar un sistema CRISPRi limpio', 'Comparar target en promotor vs CDS', 'Introducir reversibilidad como criterio de diseño'],
      tags: ['project', 'crispri', 'repression'],
      content: `
<h2>🧯 Proyecto: CRISPRi para knockdown reversible</h2>
<p class="tut-intro">CRISPRi es útil cuando quieres regular expresión sin introducir roturas de ADN. Aquí construirás una versión inducible y reversible.</p>

<h3>Diseño mínimo</h3>
<div class="tut-code-block">
<div class="tut-code-title">📄 Esqueleto del proyecto</div>
<pre><span class="kw">device</span> <span class="fn">ReversibleCRISPRi</span> {
    <span class="kw">circuit</span> <span class="fn">dcas9</span> { ... }
    <span class="kw">circuit</span> <span class="fn">guide</span> { ... }
    <span class="kw">target</span>: <span class="str">"target_promoter"</span>
    <span class="kw">mode</span>: <span class="str">"repression"</span>
}</pre>
</div>

<h3>Qué debes comparar</h3>
<table class="tut-table">
  <tr><th>Target</th><th>Efecto esperado</th></tr>
  <tr><td>Promotor / -35 / -10</td><td>Bloqueo fuerte de iniciación</td></tr>
  <tr><td>5' de la CDS</td><td>Bloqueo de elongación / transcripción</td></tr>
  <tr><td>Demasiado aguas abajo</td><td>Efecto parcial o inconsistente</td></tr>
</table>
      `,
    },

    {
      id: 'project-metabolic-engineering',
      part: 'III',
      icon: '🏭',
      title: 'Proyecto: ruta metabólica de producción',
      subtitle: 'Balancear flujo, cuello de botella y burden celular en una pathway real',
      duration: '22 min',
      level: 'Aplicado',
      goals: ['Balancear niveles de expresión por paso', 'Usar FBA y ODE con criterio', 'Pensar en rendimiento y burden simultáneamente'],
      tags: ['project', 'metabolic', 'fba', 'pathway'],
      content: `
<h2>🏭 Proyecto: ruta metabólica de producción</h2>
<p class="tut-intro">Una ruta no falla solo por faltar una enzima. Falla por desbalance, consumo de recursos, acumulación de intermedios y competencia con el metabolismo nativo.</p>

<h3>Plan del proyecto</h3>
<ol class="tut-steps">
  <li>Definir sustrato de entrada y producto diana.</li>
  <li>Modelar pasos con sus parámetros básicos.</li>
  <li>Usar FBA para ver si el host puede sostener el flujo.</li>
  <li>Ajustar promotores y copy number del paso limitante.</li>
  <li>Comparar rendimiento con burden y crecimiento.</li>
</ol>

<div class="tut-callout tut-callout-info">
  <strong>Lectura correcta:</strong> maximizar producto sin mirar crecimiento casi siempre produce diseños inviables fuera del simulador.
</div>
      `,
    },

    {
      id: 'project-killswitch',
      part: 'III',
      icon: '🚨',
      title: 'Proyecto: kill switch con redundancia',
      subtitle: 'Diseñar contención multicapa que no dependa de un único punto de fallo',
      duration: '19 min',
      level: 'Aplicado',
      goals: ['Diseñar contención por capas', 'Entender trade-off entre seguridad y burden', 'Simular fallo de biocontención'],
      tags: ['project', 'killswitch', 'biosafety'],
      content: `
<h2>🚨 Proyecto: kill switch con redundancia</h2>
<p class="tut-intro">En aplicaciones de campo, una única capa de contención no es una estrategia suficiente. Este proyecto te obliga a diseñar para fallo, no para éxito ideal.</p>

<h3>Capas recomendadas</h3>
<ul>
  <li>Toxina-antitoxina primaria.</li>
  <li>Dependencia ambiental o nutriente sintético.</li>
  <li>Segunda capa ortogonal con mecanismo distinto.</li>
</ul>

<h3>Métrica útil</h3>
<p>No te quedes en “mata o no mata”. Evalúa <code>P(escape)</code>, tiempo hasta muerte y sensibilidad a mutaciones de pérdida de función.</p>
      `,
    },

    {
      id: 'project-cell-free',
      part: 'III',
      icon: '🧫',
      title: 'Proyecto: prototipo cell-free',
      subtitle: 'Diseñar un circuito primero fuera de célula para acelerar iteración',
      duration: '16 min',
      level: 'Aplicado',
      goals: ['Entender cuándo conviene un sistema cell-free', 'Reducir incertidumbre antes de ir a vivo', 'Separar fallos del circuito de fallos del host'],
      tags: ['project', 'cell-free', 'prototyping'],
      content: `
<h2>🧫 Proyecto: prototipo cell-free</h2>
<p class="tut-intro">Un sistema cell-free te permite validar arquitectura y respuesta básica antes de pagar el coste de ir a un organismo vivo.</p>

<h3>Qué validar primero en cell-free</h3>
<table class="tut-table">
  <tr><th>Pregunta</th><th>¿Vale para cell-free?</th></tr>
  <tr><td>¿El reportero responde?</td><td>Sí</td></tr>
  <tr><td>¿La lógica básica funciona?</td><td>Sí</td></tr>
  <tr><td>¿El circuito aguanta burden celular?</td><td>No</td></tr>
  <tr><td>¿Es estable varias generaciones?</td><td>No</td></tr>
</table>
      `,
    },

    {
      id: 'wetlab-validation',
      part: 'IV',
      icon: '🧪',
      title: 'Validación wet-lab paso a paso',
      subtitle: 'Traducir el diseño digital a un plan experimental defendible',
      duration: '17 min',
      level: 'Avanzado',
      goals: ['Convertir diseño en experimento', 'Definir controles correctos', 'Saber qué evidencia pide cada decisión'],
      tags: ['wetlab', 'validation', 'protocol'],
      content: `
<h2>🧪 Validación wet-lab paso a paso</h2>
<p class="tut-intro">El simulador te da hipótesis. El wet-lab te da realidad. El puente entre ambos son controles, métricas y un protocolo que no dependa de memoria oral.</p>

<h3>Controles mínimos</h3>
<ul>
  <li>Control negativo sin señal.</li>
  <li>Control positivo conocido.</li>
  <li>Backbone vacío o reporter-only si aplica.</li>
  <li>Réplicas biológicas y técnicas separadas.</li>
</ul>

<div class="tut-callout tut-callout-warning">
  <strong>Error clásico:</strong> validar solo la condición esperada y no medir fondo, leakiness o toxicidad del diseño.
</div>
      `,
    },

    {
      id: 'deployment-scaleup',
      part: 'IV',
      icon: '📈',
      title: 'Escalado y transferencia',
      subtitle: 'Qué cambia al pasar de prototipo a uso real o producción',
      duration: '15 min',
      level: 'Avanzado',
      goals: ['Pensar en robustez fuera del bench', 'Entender costes y reproducibilidad', 'Preparar transferencia técnica'],
      tags: ['scaleup', 'deployment', 'production'],
      content: `
<h2>📈 Escalado y transferencia</h2>
<p class="tut-intro">Lo que funciona en una placa o un matraz pequeño puede romperse al escalar por mezcla, oxígeno, burden o deriva genética. Diseñar para transferencia exige otra mentalidad.</p>

<h3>Preguntas que debes responder</h3>
<table class="tut-table">
  <tr><th>Pregunta</th><th>Por qué importa</th></tr>
  <tr><td>¿La salida sigue siendo legible con variación de lote?</td><td>Robustez operacional</td></tr>
  <tr><td>¿El diseño mantiene rendimiento tras varias generaciones?</td><td>Estabilidad genética</td></tr>
  <tr><td>¿El coste por muestra o litro es razonable?</td><td>Viabilidad económica</td></tr>
  <tr><td>¿La contención sigue siendo efectiva fuera del banco?</td><td>Seguridad real</td></tr>
</table>
      `,
    },

    {
      id: 'documentation-sources',
      part: 'IV',
      icon: '📚',
      title: 'Documentación viva y fuentes de verdad',
      subtitle: 'Qué documentos mirar y actualizar para que producto, tutorial y repo cuenten la misma historia',
      duration: '13 min',
      level: 'Avanzado',
      goals: ['Saber dónde vive cada tipo de documentación', 'Evitar que tutorial, README y producto diverjan', 'Cerrar una funcionalidad con documentación suficiente'],
      tags: ['documentation', 'governance', 'release'],
      content: `
<h2>📚 Documentación viva y fuentes de verdad</h2>
<p class="tut-intro">La pestaña de tutoriales no sustituye al resto de la documentación: la organiza. Cuando necesites bajar del flujo guiado al detalle técnico, estas son las fuentes que conviene consultar y mantener alineadas.</p>

<h3>Rutas que debes conocer</h3>
<table class="tut-table">
  <tr><th>Ruta</th><th>Qué cubre</th><th>Cuándo tocarla</th></tr>
  <tr><td><code>README.md</code></td><td>Visión global del proyecto SynBio-LLVM</td><td>Cuando cambia el alcance, la narrativa o el posicionamiento general</td></tr>
  <tr><td><code>TECHNICAL_README.md</code></td><td>Arquitectura y capacidades técnicas del sistema</td><td>Cuando una funcionalidad nueva afecta diseño, compilación o integración</td></tr>
  <tr><td><code>docs/</code></td><td>Documentación temática de gobernanza, cumplimiento y operación</td><td>Cuando cambian políticas, compliance o material institucional</td></tr>
  <tr><td><code>synbio-studio/README.md</code></td><td>Descripción específica de SynBio Studio como producto</td><td>Cuando cambian superficies principales, experiencia o distribución</td></tr>
  <tr><td><code>synbio-studio/docs/</code></td><td>Notas de distribución, telemetría y material de producto</td><td>Cuando cambian despliegue, entorno o material comercial/técnico</td></tr>
  <tr><td><code>client/docs/</code></td><td>Walkthroughs y documentación de la extensión/cliente</td><td>Cuando una capacidad del ecosistema se explica mejor fuera del desktop</td></tr>
  <tr><td><code>CHANGELOG.md</code> y <code>synbio-studio/CHANGELOG.md</code></td><td>Cambios visibles para usuarios</td><td>Cuando una entrega altera comportamiento, paneles o flujo</td></tr>
  <tr><td><code>SECURITY.md</code></td><td>Postura de seguridad y reporte</td><td>Cuando cambian supuestos de riesgo, divulgación o mitigaciones</td></tr>
</table>

<h3>Qué documento manda según el cambio</h3>
<table class="tut-table">
  <tr><th>Tipo de cambio</th><th>Fuente principal</th><th>Refuerzo necesario</th></tr>
  <tr><td>Nueva superficie del producto</td><td><code>synbio-studio/README.md</code></td><td>Tutoriales + changelog</td></tr>
  <tr><td>Cambio de arquitectura o compilación</td><td><code>TECHNICAL_README.md</code></td><td>Documentación del producto y tutorial si cambia el flujo</td></tr>
  <tr><td>Cambio de compliance o seguridad</td><td><code>docs/</code> o <code>SECURITY.md</code></td><td>Checklist de release y, si afecta UX, tutorial</td></tr>
  <tr><td>Cambio visible para usuarios</td><td><code>CHANGELOG.md</code></td><td>README o tutorial si cambia comprensión o uso</td></tr>
</table>

<h3>Checklist de documentación al cerrar una funcionalidad</h3>
<ol class="tut-steps">
  <li>Actualizar la pestaña de tutoriales si la función cambia el flujo del usuario.</li>
  <li>Actualizar README o documentación técnica si cambia la superficie del producto o su arquitectura.</li>
  <li>Reflejar el cambio en changelog si el usuario final lo va a notar.</li>
  <li>Revisar si seguridad, compliance o distribución también se ven afectados.</li>
</ol>

<h3>Preguntas antes de cerrar la documentación</h3>
<ul>
  <li><strong>¿La app, el tutorial y el README cuentan la misma historia?</strong></li>
  <li><strong>¿Una persona nueva sabría qué panel abrir después de leerlo?</strong></li>
  <li><strong>¿Queda claro qué cambió, por qué importa y qué limitaciones siguen abiertas?</strong></li>
</ul>

<div class="tut-callout tut-callout-warning">
  <strong>Señal de mala salud documental:</strong> cuando el tutorial describe una app pequeña, pero la Activity Bar, el toolbox o los workbenches ya cuentan otra historia. Ese desfase rompe onboarding y credibilidad técnica.
</div>
      `,
    },

    {
      id: 'compliance-release',
      part: 'IV',
      icon: '📋',
      title: 'Checklist de compliance y release',
      subtitle: 'Qué revisar antes de compartir un diseño, un paquete o un protocolo',
      duration: '14 min',
      level: 'Avanzado',
      goals: ['Cerrar un proyecto con trazabilidad', 'Preparar documentación mínima', 'No olvidar seguridad ni reproducibilidad al publicar'],
      tags: ['compliance', 'release', 'documentation'],
      content: `
<h2>📋 Checklist de compliance y release</h2>
<p class="tut-intro">Publicar o transferir un diseño sin checklist es la forma más rápida de perder trazabilidad, reproducibilidad y confianza técnica.</p>

<h3>Checklist mínimo</h3>
<ol class="tut-steps">
  <li>Diseño BioScript compila sin errores y con warnings entendidos.</li>
  <li>SBOL / GenBank / FASTA exportados y revisados.</li>
  <li>Protocolo experimental coherente con el diseño final.</li>
  <li>Resultados de simulación versionados.</li>
  <li>Evaluación de bioseguridad y containment documentada.</li>
  <li>Dependencias del host y condiciones de cultivo explicitadas.</li>
  <li>README, documentación técnica y changelog actualizados si la entrega cambia el producto o su uso.</li>
</ol>

<div class="tut-callout tut-callout-success">
  <strong>Salida profesional:</strong> un proyecto listo para revisión externa no solo incluye la secuencia. Incluye intención, contexto, validación y limitaciones conocidas.
</div>
      `,
    },

  ]; // END CHAPTERS

  /* ═══════════════════════════════════════════════════════════════════════
     RENDERING ENGINE
     ═══════════════════════════════════════════════════════════════════════ */

  const PARTS = {
    'I': { title: 'SynBio Studio — La Aplicación', color: '#58a6ff' },
    'II': { title: 'BioScript — El Lenguaje', color: '#3fb950' },
    'III': { title: 'Proyectos Guiados', color: '#d29922' },
    'IV': { title: 'Validación y Operación', color: '#f85149' },
  };

  const PART_DEFAULTS = {
    'I': { duration: '8 min', level: 'Fundamentos' },
    'II': { duration: '14 min', level: 'Intermedio' },
    'III': { duration: '18 min', level: 'Aplicado' },
    'IV': { duration: '16 min', level: 'Avanzado' },
  };

  const PART_SEQUENCE = Object.keys(PARTS);
  const CHAPTER_INDEX = new Map(CHAPTERS.map((chapter, index) => [chapter.id, index]));

  const TUTORIAL_STORAGE_KEY = 'synbio.studio.tutorials.v2';
  const _normalizedContentCache = new Map();
  const _chapterMetaCache = new Map();
  const _completedTutorials = new Set();
  const _bookmarkedTutorials = new Set();
  const _tutorialNotes = new Map();
  let _searchIndex = null;
  let _stylesInjected = false;
  let _workspaceBindingsInstalled = false;
  let _lessonRenderToken = 0;
  const _workspaceState = {
    chapterId: null,
    navWidth: 280,
  };
  const _homeState = {
    query: '',
    part: 'all',
    level: 'all',
    status: 'all',
  };

  function _partOrder(partId) {
    const index = PART_SEQUENCE.indexOf(partId);
    return index === -1 ? PART_SEQUENCE.length : index;
  }

  function _compareChapters(a, b) {
    return _partOrder(a.part) - _partOrder(b.part)
      || (CHAPTER_INDEX.get(a.id) ?? 0) - (CHAPTER_INDEX.get(b.id) ?? 0);
  }

  function _compareChapterEntries(a, b) {
    return _partOrder(a.chapter.part) - _partOrder(b.chapter.part)
      || a.index - b.index;
  }

  function getChapterMeta(chapter) {
    if (_chapterMetaCache.has(chapter.id)) return _chapterMetaCache.get(chapter.id);
    const defaults = PART_DEFAULTS[chapter.part] || PART_DEFAULTS.II;
    const meta = {
      duration: chapter.duration || defaults.duration,
      level: chapter.level || defaults.level,
      goals: Array.isArray(chapter.goals) ? chapter.goals : [],
      tags: Array.isArray(chapter.tags) ? chapter.tags : [],
    };
    _chapterMetaCache.set(chapter.id, meta);
    return meta;
  }

  function setActiveChapterItem(chapterId) {
    document.querySelectorAll('.tut-chapter-item').forEach((item) => {
      item.classList.toggle('active', item.dataset.chapter === chapterId);
    });
  }

  function buildGoalsBlock(goals) {
    if (!goals.length) return '';
    return `
      <div class="tut-learning-box">
        <div class="tut-learning-title">Qué aprenderás</div>
        <ul class="tut-learning-list">
          ${goals.map((goal) => `<li>${goal}</li>`).join('')}
        </ul>
      </div>
    `;
  }

  function partLessonCount(partId) {
    return CHAPTERS.filter((chapter) => chapter.part === partId).length;
  }

  function _slugify(value) {
    return String(value || '')
      .toLowerCase()
      .replace(/<[^>]+>/g, '')
      .replace(/&[^;]+;/g, '')
      .replace(/[^a-z0-9áéíóúüñ\s-]/gi, '')
      .trim()
      .replace(/\s+/g, '-');
  }

  function _escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function _safeParseJSON(raw, fallback) {
    try {
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function _loadTutorialState() {
    if (typeof localStorage === 'undefined') return;
    const data = _safeParseJSON(localStorage.getItem(TUTORIAL_STORAGE_KEY), null);
    if (!data || typeof data !== 'object') return;
    const validIds = new Set(CHAPTERS.map((chapter) => chapter.id));

    (Array.isArray(data.completed) ? data.completed : []).forEach((id) => {
      if (validIds.has(id)) _completedTutorials.add(id);
    });
    (Array.isArray(data.bookmarks) ? data.bookmarks : []).forEach((id) => {
      if (validIds.has(id)) _bookmarkedTutorials.add(id);
    });
    Object.entries(data.notes || {}).forEach(([id, note]) => {
      if (validIds.has(id) && typeof note === 'string') _tutorialNotes.set(id, note);
    });
    if (validIds.has(data.lastChapterId)) _workspaceState.chapterId = data.lastChapterId;
    if (Number.isFinite(data.navWidth)) _workspaceState.navWidth = Math.max(220, Math.min(420, data.navWidth));
  }

  function _persistTutorialState() {
    if (typeof localStorage === 'undefined') return;
    const notes = {};
    _tutorialNotes.forEach((value, key) => {
      if (value.trim()) notes[key] = value;
    });
    localStorage.setItem(TUTORIAL_STORAGE_KEY, JSON.stringify({
      completed: Array.from(_completedTutorials),
      bookmarks: Array.from(_bookmarkedTutorials),
      notes,
      lastChapterId: _workspaceState.chapterId,
      navWidth: _workspaceState.navWidth,
      savedAt: Date.now(),
    }));
  }

  function _stripHtml(value) {
    return String(value || '')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;|&#160;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function _getNormalizedContent(chapter) {
    if (_normalizedContentCache.has(chapter.id)) return _normalizedContentCache.get(chapter.id);
    const normalized = _normalizeTutorialContent(chapter.content);
    _normalizedContentCache.set(chapter.id, normalized);
    return normalized;
  }

  function _getSearchIndex() {
    if (_searchIndex) return _searchIndex;
    _searchIndex = CHAPTERS.map((chapter, index) => {
      const meta = getChapterMeta(chapter);
      const partInfo = PARTS[chapter.part] || { title: '' };
      const plainContent = _stripHtml(chapter.content);
      return {
        chapter,
        index,
        meta,
        plainContent,
        haystack: [
          chapter.id,
          chapter.title,
          chapter.subtitle,
          partInfo.title,
          meta.duration,
          meta.level,
          meta.tags.join(' '),
          meta.goals.join(' '),
          plainContent,
        ].join(' ').toLowerCase(),
      };
    });
    return _searchIndex;
  }

  function _scheduleIdle(callback) {
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(callback, { timeout: 180 });
      return;
    }
    setTimeout(callback, 0);
  }

  function _debounce(fn, delay) {
    let timer = null;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delay);
    };
  }

  function _getProgressSummary() {
    const total = CHAPTERS.length || 1;
    const done = _completedTutorials.size;
    const byPart = Object.keys(PARTS).map((partId) => {
      const lessons = CHAPTERS.filter((chapter) => chapter.part === partId);
      const completed = lessons.filter((chapter) => _completedTutorials.has(chapter.id)).length;
      return {
        partId,
        title: PARTS[partId].title,
        color: PARTS[partId].color,
        total: lessons.length,
        completed,
        pct: lessons.length ? Math.round((completed / lessons.length) * 100) : 0,
      };
    });

    return {
      total,
      done,
      pct: Math.round((done / total) * 100),
      byPart,
    };
  }

  function _getContinueChapter() {
    const last = CHAPTERS.find((chapter) => chapter.id === _workspaceState.chapterId);
    if (last && !_completedTutorials.has(last.id)) return last;
    return CHAPTERS.find((chapter) => !_completedTutorials.has(chapter.id)) || last || CHAPTERS[0];
  }

  function _getRecommendedChapters(snapshot) {
    const activeText = snapshot.source.toLowerCase();
    const scored = _getSearchIndex().map((entry) => {
      let score = 0;
      if (!_completedTutorials.has(entry.chapter.id)) score += 12;
      if (_bookmarkedTutorials.has(entry.chapter.id)) score += 8;
      if (snapshot.hasContent && entry.meta.tags.some((tag) => activeText.includes(tag.toLowerCase()))) score += 16;
      if (snapshot.circuits && entry.haystack.includes('circuit')) score += 8;
      if (snapshot.devices && entry.haystack.includes('device')) score += 8;
      if (snapshot.pathways && entry.haystack.includes('pathway')) score += 8;
      if (entry.chapter.part === 'III' && snapshot.hasContent) score += 5;
      return { entry, score };
    });
    return scored
      .sort((a, b) => b.score - a.score || a.entry.index - b.entry.index)
      .slice(0, 6)
      .map((item) => item.entry.chapter);
  }

  function _getFilteredChapters() {
    const query = _homeState.query.trim().toLowerCase();
    return _getSearchIndex().filter((entry) => {
      if (_homeState.part !== 'all' && entry.chapter.part !== _homeState.part) return false;
      if (_homeState.level !== 'all' && entry.meta.level !== _homeState.level) return false;
      if (_homeState.status === 'pending' && _completedTutorials.has(entry.chapter.id)) return false;
      if (_homeState.status === 'completed' && !_completedTutorials.has(entry.chapter.id)) return false;
      if (_homeState.status === 'bookmarked' && !_bookmarkedTutorials.has(entry.chapter.id)) return false;
      return !query || entry.haystack.includes(query);
    }).sort(_compareChapterEntries);
  }

  function _getUniqueLevels() {
    return Array.from(new Set(CHAPTERS.map((chapter) => getChapterMeta(chapter).level))).filter(Boolean);
  }

  function _buildProgressRings(summary) {
    return summary.byPart.map((part) => `
      <button class="tut-progress-route-card" data-open-part="${part.partId}" style="--route-color:${part.color}">
        <div class="tut-route-ring" style="--route-pct:${part.pct}%"><strong>${part.pct}%</strong></div>
        <div>
          <span>Parte ${part.partId}</span>
          <strong>${_escapeHtml(part.title)}</strong>
          <small>${part.completed}/${part.total} lecciones</small>
        </div>
      </button>
    `).join('');
  }

  function _buildCompactLessonCard(chapter, variant) {
    const meta = getChapterMeta(chapter);
    const completed = _completedTutorials.has(chapter.id);
    const bookmarked = _bookmarkedTutorials.has(chapter.id);
    return `
      <button class="tut-lesson-card ${variant || ''}" data-open-chapter="${chapter.id}">
        <div class="tut-lesson-card-top">
          <span class="tut-featured-icon">${chapter.icon}</span>
          <span class="tut-featured-part">Parte ${chapter.part}</span>
          <span class="tut-card-state">${completed ? 'Completada' : bookmarked ? 'Guardada' : meta.level}</span>
        </div>
        <strong>${_escapeHtml(chapter.title)}</strong>
        <p>${_escapeHtml(chapter.subtitle)}</p>
        <div class="tut-featured-meta">
          <span>${_escapeHtml(meta.duration)}</span>
          <span>${_escapeHtml(meta.level)}</span>
          ${meta.tags.slice(0, 2).map((tag) => `<span>${_escapeHtml(tag)}</span>`).join('')}
        </div>
      </button>
    `;
  }

  function _buildLibraryResults() {
    const matches = _getFilteredChapters().slice(0, 18);
    if (!matches.length) {
      return '<div class="tut-empty-results">No hay lecciones para ese filtro.</div>';
    }
    return matches.map((entry) => _buildCompactLessonCard(entry.chapter, 'tut-library-card')).join('');
  }

  function _buildHomeLibraryControls() {
    const levelOptions = _getUniqueLevels().map((level) => `<option value="${_escapeHtml(level)}" ${_homeState.level === level ? 'selected' : ''}>${_escapeHtml(level)}</option>`).join('');
    return `
      <div class="tut-library-controls">
        <input id="tutHomeSearch" class="tut-search-input tut-home-search" type="search" placeholder="Buscar concepto, panel, gen, protocolo..." value="${_escapeHtml(_homeState.query)}">
        <select id="tutHomePart" class="tut-filter-select">
          <option value="all" ${_homeState.part === 'all' ? 'selected' : ''}>Todas las rutas</option>
          ${Object.keys(PARTS).map((partId) => `<option value="${partId}" ${_homeState.part === partId ? 'selected' : ''}>Parte ${partId}</option>`).join('')}
        </select>
        <select id="tutHomeLevel" class="tut-filter-select">
          <option value="all" ${_homeState.level === 'all' ? 'selected' : ''}>Todos los niveles</option>
          ${levelOptions}
        </select>
        <select id="tutHomeStatus" class="tut-filter-select">
          <option value="all" ${_homeState.status === 'all' ? 'selected' : ''}>Todo</option>
          <option value="pending" ${_homeState.status === 'pending' ? 'selected' : ''}>Pendientes</option>
          <option value="completed" ${_homeState.status === 'completed' ? 'selected' : ''}>Completadas</option>
          <option value="bookmarked" ${_homeState.status === 'bookmarked' ? 'selected' : ''}>Guardadas</option>
        </select>
      </div>
    `;
  }

  function _summarizePreview(items, limit) {
    const safeItems = Array.isArray(items) ? items.filter(Boolean) : [];
    if (!safeItems.length) return '—';
    const preview = safeItems.slice(0, limit).join(', ');
    return safeItems.length > limit ? `${preview} +${safeItems.length - limit}` : preview;
  }

  const ACTIVITY_BAR_GUIDE = {
    explorer: {
      purpose: 'Centro de entrada al workspace: casos, documentos, protocolos, notebooks y activos del proyecto.',
      when: 'Al empezar una sesión, retomar contexto o abrir el activo correcto antes de trabajar.',
      trick: 'Si otra superficie parece desalineada, vuelve aquí y confirma que tienes abierto el caso o documento correcto.',
      example: 'Ejemplo: abrir un caso ejecutable, saltar a Lab Notebook y terminar en Protocol con el mismo contexto.',
    },
    'program-map': {
      purpose: 'Mapa estratégico del programa: frentes activos, dependencias, gates y prioridades.',
      when: 'Cuando necesitas orientación, priorización o explicar el estado general antes de ejecutar algo.',
      trick: 'Empieza la sesión aquí si no sabes qué frente tocar; te ahorra entrar en paneles sin pregunta clara.',
      example: 'Ejemplo: detectar un gate bloqueado y abrir desde ahí el workflow o tutorial que desbloquea el siguiente paso.',
    },
    workflows: {
      purpose: 'Checklist guiado por tarea para convertir una intención difusa en una secuencia operativa.',
      when: 'Cuando sabes el objetivo, pero no recuerdas el recorrido exacto entre diseño, simulación y ejecución.',
      trick: 'Ábrelo desde el mapa o desde el activo correcto; así el workflow nace con contexto y no como una lista genérica.',
      example: 'Ejemplo: lanzar un flujo de simulación y validación de variante sin olvidar QC, documentación ni review.',
    },
    search: {
      purpose: 'Búsqueda transversal en el workspace para términos, genes, documentación, protocolos y referencias.',
      when: 'Cuando conoces una palabra, una secuencia, un identificador o un archivo, pero no su ubicación exacta.',
      trick: 'Úsala para alcance global; si ya estás dentro del archivo correcto, Outline y Bookmarks suelen ser más rápidos.',
      example: 'Ejemplo: buscar un promotor, un run ID o una referencia de paper y abrir todas sus apariciones relevantes.',
    },
    parts: {
      purpose: 'Biblioteca curada de partes para seleccionar componentes biológicos con mejor criterio.',
      when: 'Al escoger promotores, CDS, reguladores, elementos CRISPR o alternativas de ensamblaje.',
      trick: 'No elijas la primera pieza disponible: compara familia, fuerza, host y compatibilidad antes de fijarla en el diseño.',
      example: 'Ejemplo: revisar varios promotores antes de decidir cuál alimenta mejor una variante sensible al contexto.',
    },
    simulation: {
      purpose: 'Simulación y digital twin para anticipar comportamiento, comparar variantes y reducir ensayo a ciegas.',
      when: 'Antes de wet-lab, al ajustar parámetros o al discutir si dos variantes se comportan de verdad distinto.',
      trick: 'Si dos diseños se parecen demasiado en texto, esta pestaña suele ser la forma más barata de encontrar diferencias reales.',
      example: 'Ejemplo: medir respuesta temporal, estabilidad o sensibilidad antes de decidir qué circuito merece un run real.',
    },
    canvas: {
      purpose: 'Diseñador visual para entender arquitectura, ensamblaje, dependencias y forma global del circuito.',
      when: 'Cuando la estructura cuesta verla en código o necesitas revisar la composición con otra persona.',
      trick: 'Úsalo para detectar piezas faltantes, relaciones mal conectadas o dependencias escondidas en el texto.',
      example: 'Ejemplo: comprobar visualmente si un sensor, un regulador y un output están realmente encadenados como creías.',
    },
    experiments: {
      purpose: 'Lab Run Center para preparar, seguir y cerrar campañas experimentales con trazabilidad.',
      when: 'Antes de ejecutar un run, durante la jornada experimental o al registrar desviaciones y evidencias.',
      trick: 'No cierres un run sin enlazar notas, condiciones y desvíos; si no queda rastro, luego el resultado pierde valor.',
      example: 'Ejemplo: organizar un batch del día, registrar incidencias y dejar listo el salto a Results.',
    },
    results: {
      purpose: 'Lectura de resultados, QC, ranking y comparación de variantes con evidencia experimental.',
      when: 'Cuando ya existen datos, necesitas priorizar variantes o explicar por qué una opción gana a otra.',
      trick: 'Empieza por QC antes del ranking; una variante atractiva con datos dudosos te puede llevar a una decisión mala.',
      example: 'Ejemplo: filtrar outliers, revisar fluorescencia y decidir qué constructo sigue vivo en el pipeline.',
    },
    translational: {
      purpose: 'Atlas translacional para validar hipótesis de mayor nivel, pertinencia y continuidad del programa.',
      when: 'Cuando la pregunta ya no es solo técnica y necesitas leer impacto, riesgo o valor de seguir avanzando.',
      trick: 'No lo abras demasiado pronto: sin evidencia suficiente puede convertirse en narrativa bonita pero vacía.',
      example: 'Ejemplo: conectar un hallazgo de bancada con una hipótesis de aplicación o con un siguiente paquete de trabajo.',
    },
    safety: {
      purpose: 'Bioseguridad y compliance para revisar contención, riesgo biológico y criterios de liberación.',
      when: 'Antes de compartir un diseño, pasar a ejecución o cerrar una variante como lista para transferencia.',
      trick: 'Trata los warnings como decisiones pendientes, no como ruido administrativo del final del proceso.',
      example: 'Ejemplo: detectar un problema de host, contención o screening antes de que llegue a protocolo o release.',
    },
    tutorials: {
      purpose: 'Onboarding operativo y documentación viva para entender qué hace cada superficie y cómo conectarlas.',
      when: 'Cuando hay un bloqueo conceptual, una incorporación nueva o una funcionalidad cuyo propósito no está claro.',
      trick: 'Ábrelo junto al panel que estés aprendiendo y úsalo como guía contextual, no como lectura aislada.',
      example: 'Ejemplo: leer la guía de Protocol o Results y abrir enseguida la pestaña real con una pregunta concreta.',
    },
    diff: {
      purpose: 'Comparación semántica de diseños y secuencias para revisar cambios con más contexto que un diff plano.',
      when: 'Antes de aceptar una variante, fusionar cambios o discutir si dos versiones son equivalentes.',
      trick: 'Haz diff antes de aprobar o ejecutar; después del run ya es tarde para descubrir que cambió algo crítico.',
      example: 'Ejemplo: comparar dos versiones de un circuito y detectar un CDS alterado o una región regulatoria perdida.',
    },
    bookmarks: {
      purpose: 'Marcadores de navegación para volver rápido a regiones clave, decisiones o zonas calientes del proyecto.',
      when: 'En archivos largos, revisiones repetitivas o sesiones donde varias personas vuelven a los mismos puntos.',
      trick: 'Marca decisiones y hotspots, no solo posiciones; un buen bookmark evita releer media sesión.',
      example: 'Ejemplo: guardar la sección CRISPR, el bloque de seguridad o el punto exacto donde quedó una duda abierta.',
    },
    outline: {
      purpose: 'Estructura del documento actual para moverte por circuitos, devices, bloques y secciones biológicas.',
      when: 'Cuando ya estás en el archivo correcto, pero necesitas recorrerlo sin buscar palabra por palabra.',
      trick: 'Si sabes qué bloque necesitas y no el término exacto, Outline suele ganarle a Search.',
      example: 'Ejemplo: saltar directo a un circuito concreto dentro de un diseño largo con múltiples módulos.',
    },
    scm: {
      purpose: 'Control de versiones para trazabilidad, revisión y snapshots útiles del trabajo biológico.',
      when: 'Antes de compartir, revisar, comparar, liberar o dejar un estado intermedio defendible.',
      trick: 'Haz cambios pequeños y frecuentes; los diffs biológicos son mucho más legibles cuando no mezclas diez ideas.',
      example: 'Ejemplo: revisar una variante antes de exportarla o etiquetar un release del programa.',
    },
    settings: {
      purpose: 'Configuración de entorno, integraciones, preferencias y comportamiento operativo de la plataforma.',
      when: 'Al preparar demos, entornos nuevos, distribución o cuando una capacidad depende de configuración externa.',
      trick: 'Revísala antes de culpar al producto por un fallo de entorno, rutas, providers o permisos.',
      example: 'Ejemplo: ajustar telemetría, conectores o parámetros del runtime antes de una demo o despliegue.',
    },
  };

  const BOTTOM_PANEL_GUIDE = {
    output: {
      purpose: 'Log narrativo del sistema: compilación, pasos ejecutados y contexto textual de lo que acaba de ocurrir.',
      when: 'Siempre que compiles, ejecutes un flujo o quieras entender en qué paso se produjo un cambio.',
      trick: 'Lee el mensaje raíz y sus líneas vecinas; el último error visible no siempre es la causa real.',
      example: 'Ejemplo: identificar en qué etapa del compilador falló el diseño y qué salida sí llegó a generarse.',
    },
    problems: {
      purpose: 'Lista accionable de errores y warnings para decidir qué corregir primero.',
      when: 'Antes de confiar en el resto de salidas o cuando necesitas priorizar la reparación del diseño.',
      trick: 'Corrige primero el error más estructural; muchos warnings posteriores desaparecen solos al arreglar la raíz.',
      example: 'Ejemplo: resolver una referencia inválida o una incompatibilidad de host antes de revisar salidas derivadas.',
    },
    terminal: {
      purpose: 'Terminal operativa para tooling científico, runtimes, automatización y depuración del entorno.',
      when: 'Cuando necesitas control fino, ejecutar binarios externos o encadenar pasos reproducibles.',
      trick: 'Úsala para operación libre y repetible; si un flujo es recurrente, quizá ya merece convertirse en extensión o comando guiado.',
      example: 'Ejemplo: lanzar una utilidad bioinformática, revisar el runtime o automatizar una tarea fuera del editor.',
    },
    ports: {
      purpose: 'Visibilidad sobre servicios y puertos activos que sostienen integraciones o runtimes locales.',
      when: 'Cuando algo depende de un servicio local, una API o un proceso que debería estar vivo.',
      trick: 'Si una integración no responde, mira aquí antes de asumir que el panel superior está roto.',
      example: 'Ejemplo: comprobar que el servicio Python o una API local sigue expuesto antes de relanzar medio entorno.',
    },
    'llvm-ir': {
      purpose: 'Representación de muy bajo nivel para depuración profunda, trazabilidad del compilador y validación interna.',
      when: 'Solo cuando la pregunta es cómo quedó formalizado el diseño por dentro, no cómo usarlo como usuario.',
      trick: 'No la uses como primera lectura: es potentísima, pero suele ser la vista equivocada para dudas de producto o biología.',
      example: 'Ejemplo: revisar cómo una construcción compleja se tradujo internamente cuando una simulación no encaja.',
    },
    'sbol-sbml': {
      purpose: 'Salida de intercambio estructurado para interoperar con otros ecosistemas y verificar la forma formal del diseño.',
      when: 'Cuando vas a compartir, exportar o comprobar que la traducción del diseño conserva la estructura esperada.',
      trick: 'Compárala con el diseño final antes de exportar; si aquí falta algo, el intercambio ya va cojo.',
      example: 'Ejemplo: validar que un circuito puede enviarse a otra herramienta sin perder sus componentes ni relaciones.',
    },
    opentrons: {
      purpose: 'Puente hacia automatización experimental y scripts ejecutables de laboratorio.',
      when: 'Cuando el diseño ya necesita bajar a una forma accionable por robot o flujo automatizado.',
      trick: 'No asumas que un protocolo legible equivale a un script listo para correr; esta pestaña te fuerza a concretarlo.',
      example: 'Ejemplo: convertir un protocolo en instrucciones compatibles con un setup automatizado.',
    },
    cost: {
      purpose: 'Lectura económica y operativa para saber si una variante es viable además de elegante.',
      when: 'Al comparar opciones, preparar transferencia o defender una decisión frente a restricciones reales.',
      trick: 'Mírala antes de enamorarte de una variante; muchas decisiones malas parecen brillantes hasta que aparece el coste.',
      example: 'Ejemplo: comparar dos rutas de construcción y elegir la que mantiene mejor equilibrio entre rendimiento y presupuesto.',
    },
    protocol: {
      purpose: 'Protocolo ejecutable o casi ejecutable que traduce el diseño a pasos concretos de laboratorio.',
      when: 'Justo antes de wet-lab o al revisar si el diseño ya está suficientemente definido para transferirse.',
      trick: 'Si una persona externa no podría ejecutarlo con seguridad, todavía no está listo aunque el diseño compile.',
      example: 'Ejemplo: revisar materiales, pasos y dependencias antes de dar el salto a la mesa o a Opentrons.',
    },
    analysis: {
      purpose: 'Capa de lectura técnica y comparativa para cerrar interpretación, no solo acumular datos.',
      when: 'Después de QC, cuando toca sintetizar qué significan los resultados y qué decisión soportan.',
      trick: 'Úsala para concluir, no para saltarte la validación de calidad; analizar basura rápido sigue siendo analizar basura.',
      example: 'Ejemplo: justificar por qué una variante avanza, se descarta o requiere un run complementario.',
    },
  };

  function _cleanUiLabel(label) {
    return String(label || '').replace(/\d+$/g, '').trim();
  }

  function _renderActivityBarOverview() {
    const icons = Array.from(document.querySelectorAll('#activityBar .activity-icon[data-panel]'));
    if (!icons.length) {
      return '<p>No se pudo leer la Activity Bar en esta sesión.</p>';
    }

    const rows = icons.map((node) => {
      const panelId = String(node.dataset.panel || '').trim();
      const title = String(node.getAttribute('title') || panelId || 'Panel').trim();
      const header = document.querySelector(`#panel-${panelId} .sidebar-header span`)?.textContent?.trim() || panelId || '—';
      const guide = ACTIVITY_BAR_GUIDE[panelId] || {
        purpose: 'Superficie del workspace para una tarea especializada dentro del flujo de SynBio Studio.',
        when: 'Úsala cuando la pregunta ya no se resuelve desde el editor principal.',
        trick: 'Ábrela con una pregunta concreta y vuelve al activo principal cuando cierres esa pregunta.',
        example: 'Ejemplo: entrar, resolver un bloqueo puntual y continuar el flujo en la siguiente superficie.',
      };
      return `
        <tr>
          <td><strong>${_escapeHtml(title)}</strong></td>
          <td>${_escapeHtml(header)}</td>
          <td>${_escapeHtml(guide.purpose)}</td>
          <td>${_escapeHtml(guide.when)}</td>
          <td><strong>Truco:</strong> ${_escapeHtml(guide.trick)}</td>
          <td>${_escapeHtml(guide.example)}</td>
        </tr>
      `;
    }).join('');

    return `
      <p>Esta guía no solo enumera pestañas: te dice <strong>para qué sirve cada una</strong>, <strong>cuándo abrirla</strong> y qué truco práctico suele ahorrar más tiempo.</p>
      <table class="tut-table">
        <tr><th>Superficie</th><th>Cabecera visible</th><th>Qué desbloquea</th><th>Cuándo abrirla</th><th>Truco o consejo</th><th>Ejemplo real</th></tr>
        ${rows}
      </table>
      <div class="tut-callout tut-callout-tip">
        <strong>Ruta rápida cuando no sabes por dónde empezar:</strong> Explorer para recuperar contexto, Mapa Vivo para priorizar, Workflows para convertir la intención en pasos y la pestaña especializada solo cuando ya sabes qué pregunta quieres responder.
      </div>
    `;
  }

  function _renderWorkspacePerspectivesOverview() {
    const perspectives = Array.isArray(window.SynBioData?.workspacePerspectives) ? window.SynBioData.workspacePerspectives : [];
    if (!perspectives.length) {
      return '<p>Las perspectivas del workspace no están disponibles en esta sesión.</p>';
    }

    return `
      <table class="tut-table">
        <tr><th>Perspectiva</th><th>Resumen</th><th>Acciones</th><th>Herramientas sugeridas</th></tr>
        ${perspectives.map((perspective) => `
          <tr>
            <td><strong>${_escapeHtml(perspective.label || perspective.id || 'Workspace')}</strong></td>
            <td>${_escapeHtml(perspective.summary || '—')}</td>
            <td>${_escapeHtml(_summarizePreview((perspective.actions || []).map((action) => action.label || action.id), 4))}</td>
            <td>${_escapeHtml(_summarizePreview(perspective.tools || [], 4))}</td>
          </tr>
        `).join('')}
      </table>
    `;
  }

  function _renderToolboxCategoryOverview() {
    const toolbox = Array.isArray(window.SynBioData?.toolbox) ? window.SynBioData.toolbox : [];
    if (!toolbox.length) {
      return '<p>El toolbox no está disponible en esta sesión.</p>';
    }

    return `
      <table class="tut-table">
        <tr><th>Categoría</th><th>Herramientas</th><th>Ejemplos</th></tr>
        ${toolbox.map((section) => {
          const tools = Array.isArray(section.tools) ? section.tools : [];
          return `
            <tr>
              <td><strong>${_escapeHtml(section.category || 'Toolbox')}</strong></td>
              <td>${tools.length}</td>
              <td>${_escapeHtml(_summarizePreview(tools.map((tool) => tool.name), 4))}</td>
            </tr>
          `;
        }).join('')}
      </table>
    `;
  }

  function _renderKnowledgeBaseOverview() {
    const partsCategories = Array.isArray(window.SynBioData?.partsLibrary) ? window.SynBioData.partsLibrary : [];
    const organismsCategories = Array.isArray(window.SynBioData?.organisms) ? window.SynBioData.organisms : [];
    const journals = Array.isArray(window.SynBioData?.literature) ? window.SynBioData.literature : [];
    const totalParts = partsCategories.reduce((sum, category) => sum + ((category.parts || []).length || 0), 0);
    const totalOrganisms = organismsCategories.reduce((sum, category) => sum + ((category.items || []).length || 0), 0);
    const totalPapers = journals.reduce((sum, journal) => sum + ((journal.papers || []).length || 0), 0);

    return `
      <table class="tut-table">
        <tr><th>Inventario</th><th>Cobertura</th><th>Qué te aporta</th></tr>
        <tr><td><strong>Biblioteca de partes</strong></td><td>${partsCategories.length} categorías / ${totalParts} entradas</td><td>Promotores, RBS, CDS, reguladores, CRISPR, biomédica, orígenes, selección y más</td></tr>
        <tr><td><strong>Organismos</strong></td><td>${organismsCategories.length} categorías / ${totalOrganisms} hosts</td><td>Contexto experimental y decisiones de chassis</td></tr>
        <tr><td><strong>Literatura</strong></td><td>${journals.length} colecciones / ${totalPapers} referencias</td><td>Papers curados para soporte conceptual y técnico</td></tr>
      </table>
    `;
  }

  function _renderBottomPanelOverview() {
    const tabs = Array.from(document.querySelectorAll('.bottom-tab[data-tab]'));
    if (!tabs.length) {
      return '<p>El panel inferior no está disponible en esta sesión.</p>';
    }

    return `
      <p>El panel inferior es donde SynBio Studio te devuelve evidencia. Cada pestaña responde una pregunta distinta y conviene leerlas en el orden correcto.</p>
      <table class="tut-table">
        <tr><th>Pestaña</th><th>ID interno</th><th>Qué te dice</th><th>Cuándo leerla</th><th>Truco o consejo</th><th>Ejemplo real</th></tr>
        ${tabs.map((tab) => `
          ${(() => {
            const tabId = String(tab.dataset.tab || '').trim();
            const rawLabel = (tab.textContent || '').trim() || 'Tab';
            const cleanLabel = _cleanUiLabel(rawLabel) || rawLabel;
            const guide = BOTTOM_PANEL_GUIDE[tabId] || {
              purpose: 'Salida o evidencia generada por una operación del workspace.',
              when: 'Léela cuando necesites verificar qué produjo una acción.',
              trick: 'No la leas aislada: compárala con Problems, Output o el diseño activo.',
              example: 'Ejemplo: revisar una salida puntual antes de seguir con la siguiente fase.',
            };
            return `
              <tr>
                <td><strong>${_escapeHtml(cleanLabel)}</strong></td>
                <td><code>${_escapeHtml(tabId || 'n/a')}</code></td>
                <td>${_escapeHtml(guide.purpose)}</td>
                <td>${_escapeHtml(guide.when)}</td>
                <td><strong>Consejo:</strong> ${_escapeHtml(guide.trick)}</td>
                <td>${_escapeHtml(guide.example)}</td>
              </tr>
            `;
          })()}
        `).join('')}
      </table>
      <div class="tut-callout tut-callout-info">
        <strong>Orden de lectura recomendado tras compilar o ejecutar:</strong> Problems para decidir, Output para contexto, SBOL/SBML o Protocol para la salida operativa, Cost/Analysis para elegir y solo después vistas avanzadas como LLVM IR si la pregunta es interna del compilador.
      </div>
    `;
  }

  const DYNAMIC_TUTORIAL_BLOCKS = {
    ACTIVITY_BAR_OVERVIEW: _renderActivityBarOverview,
    WORKSPACE_PERSPECTIVES_OVERVIEW: _renderWorkspacePerspectivesOverview,
    TOOLBOX_CATEGORY_OVERVIEW: _renderToolboxCategoryOverview,
    KNOWLEDGE_BASE_OVERVIEW: _renderKnowledgeBaseOverview,
    BOTTOM_PANEL_OVERVIEW: _renderBottomPanelOverview,
  };

  function _injectDynamicTutorialBlocks(content) {
    return String(content || '').replace(/\{\{([A-Z0-9_]+)\}\}/g, (full, token) => {
      const renderer = DYNAMIC_TUTORIAL_BLOCKS[token];
      if (typeof renderer !== 'function') return full;
      try {
        return renderer();
      } catch (_) {
        return '';
      }
    });
  }

  function _normalizeTutorialContent(content) {
    const headings = [];
    let count = 0;
    let html = _injectDynamicTutorialBlocks(content).replace(/<h([23])>([\s\S]*?)<\/h\1>/g, (full, level, inner) => {
      const text = inner.replace(/<[^>]+>/g, '').trim();
      const id = `tut-doc-${_slugify(text)}-${count++}`;
      headings.push({ level: Number(level), text, id });
      return `<h${level} id="${id}" class="tut-anchor-heading">${inner}</h${level}>`;
    });

    html = html.replace(/<table class="tut-table">([\s\S]*?)<\/table>/g, '<div class="tut-table-wrap"><table class="tut-table">$1</table></div>');
    return { html, headings };
  }

  function _getActiveDesignSnapshot() {
    const state = window._synbioState || {};
    const activeFile = state.activeFile || null;
    const editor = state.editor || null;
    const source = editor && typeof editor.getValue === 'function' ? editor.getValue() : '';
    const lines = source ? source.split('\n').length : 0;
    const circuits = (source.match(/\bcircuit\s+\w+/g) || []).length;
    const devices = (source.match(/\bdevice\s+\w+/g) || []).length;
    const pathways = (source.match(/\bpathway\s+\w+/g) || []).length;

    return {
      fileName: activeFile ? (activeFile.name || activeFile.path || 'Sin archivo') : 'Sin archivo activo',
      path: activeFile ? (activeFile.path || activeFile.name || '') : '',
      hasContent: Boolean(source.trim()),
      source,
      lines,
      circuits,
      devices,
      pathways,
    };
  }

  function _buildStudyTemplate(chapter) {
    const safeName = chapter.id.replace(/[^a-z0-9_-]/gi, '_');
    const header = `// Tutorial workspace: ${chapter.title}\n// Caso de estudio ejecutable generado desde documentación\n\n`;

    if (chapter.part === 'III') {
      return `${header}device ${safeName}_Study {\n    circuit sensor {\n        promoter: pTet\n        rbs: BBa_B0034\n        gene: BBa_E0040\n        terminator: BBa_B0015\n    }\n\n    organism: E_coli\n    biosafety: BSL-1\n}\n\nsimulate(${safeName}_Study, { time: 24, method: \"gillespie\" })\n`;
    }

    if (chapter.tags && chapter.tags.includes('protocol')) {
      return `${header}circuit ${safeName}_Validation {\n    promoter: BBa_J23100\n    rbs: BBa_B0034\n    gene: BBa_E0040\n    terminator: BBa_B0015\n\n    organism: E_coli\n    biosafety: BSL-1\n}\n\nverify(${safeName}_Validation, { bistability: false, deadlock_free: true })\n`;
    }

    return `${header}circuit ${safeName}_Workspace {\n    promoter: BBa_J23100\n    rbs: BBa_B0034\n    gene: BBa_E0040\n    terminator: BBa_B0015\n\n    organism: E_coli\n    biosafety: BSL-1\n}\n\ncompile(${safeName}_Workspace, \"sbol3\")\n`;
  }

  function _dispatchTutorialAction(action, payload) {
    document.dispatchEvent(new CustomEvent('synbio:tutorial-action', {
      detail: Object.assign({ action }, payload || {}),
    }));
  }

  function _buildNotebookCells(chapter, meta, snapshot) {
    const cells = [
      { type: 'markdown', title: 'Hipótesis', body: `Qué esperamos aprender con ${chapter.title} y qué variable del diseño activo queremos observar.` },
      { type: 'code', title: 'Diseño en BioScript', body: snapshot.hasContent ? snapshot.source.split('\n').slice(0, 12).join('\n') : _buildStudyTemplate(chapter) },
      { type: 'markdown', title: 'Observaciones', body: `Evidencia esperada: ${meta.goals.join('; ') || 'documentar resultados, fallos y decisiones.'}` },
    ];

    return cells.map((cell, index) => `
      <div class="tut-notebook-cell tut-notebook-${cell.type}">
        <div class="tut-notebook-head">
          <span class="tut-notebook-type">${cell.type}</span>
          <span class="tut-notebook-title">Celda ${index + 1}: ${_escapeHtml(cell.title)}</span>
        </div>
        <div class="tut-notebook-body">${cell.type === 'code' ? `<pre>${_escapeHtml(cell.body)}</pre>` : `<p>${_escapeHtml(cell.body)}</p>`}</div>
      </div>
    `).join('');
  }

  function _buildTroubleshootingRows(chapter, meta) {
    const baseRows = [
      ['No compila', 'Errores de sintaxis, tipos o bloque incompleto', 'Compilar diseño activo y revisar Problems + Output'],
      ['Compila pero no expresa', 'Promotor/RBS/host no compatibles', 'Validar host, promoter y topología mínima'],
      ['Salida ruidosa', 'Burden, copy number alto o ausencia de aislamiento', 'Reducir complejidad, revisar burden y controles'],
    ];

    if (meta.tags.includes('protocol')) {
      baseRows.push(['El protocolo no cierra', 'Diseño y ejecución no están alineados', 'Abrir Protocol Generator y comparar con el circuito actual']);
    }
    if (meta.tags.includes('debug')) {
      baseRows.push(['Resultado no reproducible', 'Se mezclaron fallo estructural y fallo paramétrico', 'Aislar una capa a la vez y volver al caso mínimo']);
    }
    if (chapter.part === 'III') {
      baseRows.push(['El caso de estudio no converge', 'Arquitectura inadecuada para el patrón elegido', 'Comparar con el patrón de referencia y reducir a sensor-actuador-contención']);
    }

    return baseRows.map((row) => `<tr><td>${row[0]}</td><td>${row[1]}</td><td>${row[2]}</td></tr>`).join('');
  }

  function _buildLiteratureCards(chapter, meta) {
    const refs = [];
    const title = chapter.title.toLowerCase();
    if (title.includes('toggle')) refs.push({ authors: 'Gardner, Cantor, Collins', year: '2000', journal: 'Nature', note: 'Referencia clásica de biestabilidad sintética.' });
    if (title.includes('crispr')) refs.push({ authors: 'Jinek et al.', year: '2012', journal: 'Science', note: 'Base experimental para edición con Cas9.' });
    if (title.includes('kill') || meta.tags.includes('biosafety')) refs.push({ authors: 'Stirling et al.', year: '2017', journal: 'Molecular Systems Biology', note: 'Redundancia y estabilidad de kill switches.' });
    if (meta.tags.includes('protocol')) refs.push({ authors: 'WHO Laboratory Biosafety Manual', year: '2020', journal: 'WHO', note: 'Marco de seguridad y operación.' });
    if (refs.length === 0) refs.push({ authors: 'SynBio Studio internal reference set', year: '2026', journal: 'Curated workspace notes', note: `Literatura conectada a ${chapter.title} y a los tags ${meta.tags.join(', ') || 'generales'}.` });

    return refs.map((ref) => `
      <div class="tut-lit-card">
        <strong>${_escapeHtml(ref.authors)} (${_escapeHtml(ref.year)})</strong>
        <div class="tut-lit-journal">${_escapeHtml(ref.journal)}</div>
        <p>${_escapeHtml(ref.note)}</p>
      </div>
    `).join('');
  }

  function _buildLessonSprint(chapter, meta, snapshot) {
    const goals = meta.goals.length ? meta.goals : [
      'Leer el documento con una pregunta concreta',
      'Ejecutar un caso mínimo en BioScript',
      'Registrar una decisión técnica verificable',
    ];
    const signals = [
      ['Contexto', snapshot.hasContent ? `Conectado a ${snapshot.fileName}` : 'Caso base del tutorial'],
      ['Tiempo', meta.duration],
      ['Nivel', meta.level],
      ['Salida', chapter.part === 'III' ? 'Diseño aplicable' : chapter.part === 'IV' ? 'Checklist defendible' : 'Conocimiento accionable'],
    ];

    return `
      <div class="tut-sprint-grid">
        <div class="tut-sprint-card tut-sprint-primary">
          <div class="tut-section-chip">siguiente mejor acción</div>
          <h3>${snapshot.hasContent ? 'Aplicar la lección al diseño activo' : 'Arrancar con plantilla ejecutable'}</h3>
          <p>${snapshot.hasContent ? 'Usa la lección para revisar el archivo activo y cerrar una decisión concreta.' : 'Carga el caso base, compila y convierte la lectura en evidencia.'}</p>
          <div class="tut-action-row">
            <button class="tut-action-btn tut-action-primary" data-doc-action="load-template" data-file-name="study-${chapter.id}.bio">Cargar caso</button>
            <button class="tut-action-btn" data-doc-action="compile-active">Compilar</button>
          </div>
        </div>
        <div class="tut-sprint-card">
          <div class="tut-case-title">Agenda de dominio</div>
          <ol class="tut-mini-steps">
            ${goals.slice(0, 4).map((goal) => `<li>${_escapeHtml(goal)}</li>`).join('')}
          </ol>
        </div>
        <div class="tut-sprint-card">
          <div class="tut-case-title">Señales rápidas</div>
          <div class="tut-signal-stack">
            ${signals.map(([label, value]) => `<div><span>${_escapeHtml(label)}</span><strong>${_escapeHtml(value)}</strong></div>`).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function _buildConceptMap(chapter, meta, headings) {
    const concepts = headings.slice(0, 6).map((heading) => heading.text);
    if (!concepts.length) concepts.push(chapter.title, meta.level, PARTS[chapter.part]?.title || 'Documentación');
    return `
      <div class="tut-concept-map">
        <div class="tut-concept-node tut-concept-main">${_escapeHtml(chapter.title)}</div>
        ${concepts.map((concept, index) => `
          <div class="tut-concept-node" style="--concept-delay:${index * 18}ms">${_escapeHtml(concept)}</div>
        `).join('')}
      </div>
    `;
  }

  function _buildMasteryChecklist(chapter, meta) {
    const checks = [
      `Puedo explicar ${chapter.title} sin depender del texto`,
      meta.goals[0] || 'Tengo una salida verificable del caso',
      'Sé qué panel de SynBio Studio usar para comprobarlo',
      'He anotado al menos una limitación o riesgo',
      'Puedo reutilizar la plantilla en otro diseño',
    ];
    return checks.map((check, index) => `
      <label class="tut-mastery-check">
        <input type="checkbox" data-mastery-check="${chapter.id}-${index}">
        <span>${_escapeHtml(check)}</span>
      </label>
    `).join('');
  }

  function _buildLessonNotes(chapter) {
    return `
      <textarea class="tut-notes-input" id="tutLessonNotes" placeholder="Notas de decisión, dudas, evidencia o próximos pasos...">${_escapeHtml(_tutorialNotes.get(chapter.id) || '')}</textarea>
      <div class="tut-notes-footer">
        <span id="tutNotesStatus">Notas guardadas localmente</span>
        <button class="tut-action-btn" id="tutCopyBriefBtn">Copiar brief</button>
      </div>
    `;
  }

  function _buildWorkspaceSections(chapter, meta, snapshot, normalizedContent) {
    const template = _buildStudyTemplate(chapter);
    const expectedEvidence = meta.tags.includes('protocol')
      ? 'Protocolo coherente, controles explícitos y salida compilada sin inconsistencias.'
      : 'Diseño activo compilable, evidencia en Output/Problems y una decisión técnica justificada.';

    return `
      <section class="tut-workspace-section" id="ws-overview">
        <div class="tut-section-card tut-section-hero-card">
          <div class="tut-lesson-part">Parte ${chapter.part}</div>
          <div class="tut-lesson-meta-row">
            <span class="tut-meta-pill">${meta.duration}</span>
            <span class="tut-meta-pill">${meta.level}</span>
            ${meta.tags.slice(0, 4).map((tag) => `<span class="tut-meta-pill tut-meta-pill-soft">${_escapeHtml(tag)}</span>`).join('')}
          </div>
          <h1 class="tut-lesson-title">${chapter.icon} ${chapter.title}</h1>
          <p class="tut-lesson-subtitle">${chapter.subtitle}</p>
          ${buildGoalsBlock(meta.goals)}
        </div>
      </section>

      <section class="tut-workspace-section" id="ws-sprint">
        <div class="tut-section-card">
          <div class="tut-section-header-inline">
            <h2>Sprint de aprendizaje</h2>
            <span class="tut-section-chip">acción inmediata</span>
          </div>
          ${_buildLessonSprint(chapter, meta, snapshot)}
        </div>
      </section>

      <section class="tut-workspace-section" id="ws-map">
        <div class="tut-section-card">
          <div class="tut-section-header-inline">
            <h2>Mapa de conceptos</h2>
            <span class="tut-section-chip">navegación mental</span>
          </div>
          ${_buildConceptMap(chapter, meta, normalizedContent.headings)}
        </div>
      </section>

      <section class="tut-workspace-section" id="ws-mastery">
        <div class="tut-section-card">
          <div class="tut-section-header-inline">
            <h2>Dominio verificable</h2>
            <span class="tut-section-chip">criterios</span>
          </div>
          <div class="tut-mastery-grid">
            ${_buildMasteryChecklist(chapter, meta)}
          </div>
        </div>
      </section>

      <section class="tut-workspace-section" id="ws-notes">
        <div class="tut-section-card">
          <div class="tut-section-header-inline">
            <h2>Notas de decisión</h2>
            <span class="tut-section-chip">persistente</span>
          </div>
          ${_buildLessonNotes(chapter)}
        </div>
      </section>

      <section class="tut-workspace-section" id="ws-document">
        <div class="tut-section-card">
          <div class="tut-section-header-inline">
            <h2>Documento operativo</h2>
            <span class="tut-section-chip">lectura anclada</span>
          </div>
          <div class="tut-article-body">${normalizedContent.html}</div>
        </div>
      </section>

      <section class="tut-workspace-section" id="ws-case-study">
        <div class="tut-section-card">
          <div class="tut-section-header-inline">
            <h2>Caso de estudio ejecutable</h2>
            <span class="tut-section-chip">workspace activo</span>
          </div>
          <p>Convierte esta lección en una iteración real: carga una plantilla, compila el diseño activo y usa Output/Problems como evidencia.</p>
          <div class="tut-case-grid">
            <div class="tut-case-card">
              <div class="tut-case-title">Escenario</div>
              <p>Aplicar ${chapter.title} sobre ${snapshot.hasContent ? _escapeHtml(snapshot.fileName) : 'un caso base del tutorial'} sin perder trazabilidad ni contexto experimental.</p>
            </div>
            <div class="tut-case-card">
              <div class="tut-case-title">Objetivo</div>
              <p>${meta.goals[0] || 'Pasar de lectura a decisión de diseño reproducible.'}</p>
            </div>
            <div class="tut-case-card">
              <div class="tut-case-title">Evidencia esperada</div>
              <p>${expectedEvidence}</p>
            </div>
          </div>
          <div class="tut-action-row">
            <button class="tut-action-btn tut-action-primary" data-doc-action="load-template" data-file-name="study-${chapter.id}.bio">Cargar plantilla del caso</button>
            <button class="tut-action-btn" data-doc-action="compile-active">Compilar diseño activo</button>
            <button class="tut-action-btn" data-doc-action="open-problems">Abrir Problems</button>
          </div>
          <div class="tut-template-preview">
            <div class="tut-code-title">Plantilla sugerida</div>
            <pre id="tutTemplatePreview">${_escapeHtml(template)}</pre>
          </div>
        </div>
      </section>

      <section class="tut-workspace-section" id="ws-protocol">
        <div class="tut-section-card">
          <div class="tut-section-header-inline">
            <h2>Protocolo guiado</h2>
            <span class="tut-section-chip">wet-lab bridge</span>
          </div>
          <div class="tut-checklist-grid">
            <div class="tut-checklist-card"><strong>1. Preparar</strong><span>Define host, partes, controles y criterio de éxito antes de tocar el bench.</span></div>
            <div class="tut-checklist-card"><strong>2. Ejecutar</strong><span>Compila primero. Si el diseño no pasa por Output y Problems, el protocolo nace roto.</span></div>
            <div class="tut-checklist-card"><strong>3. Verificar</strong><span>Registra desviaciones, fondo, leakiness y burden en vez de documentar solo la condición esperada.</span></div>
          </div>
          <div class="tut-action-row">
            <button class="tut-action-btn tut-action-primary" data-doc-action="open-protocol">Abrir Protocol Generator</button>
            <button class="tut-action-btn" data-doc-action="compile-active">Regenerar salidas</button>
            <button class="tut-action-btn" data-doc-action="open-output">Abrir Output</button>
          </div>
        </div>
      </section>

      <section class="tut-workspace-section" id="ws-notebook">
        <div class="tut-section-card">
          <div class="tut-section-header-inline">
            <h2>Notebook de diseño</h2>
            <span class="tut-section-chip">decisión + evidencia</span>
          </div>
          <p>Este notebook sirve como bitácora del caso: hipótesis, diseño, observaciones y siguiente decisión.</p>
          <div class="tut-notebook-stack">
            ${_buildNotebookCells(chapter, meta, snapshot)}
          </div>
        </div>
      </section>

      <section class="tut-workspace-section" id="ws-troubleshooting">
        <div class="tut-section-card">
          <div class="tut-section-header-inline">
            <h2>Troubleshooting</h2>
            <span class="tut-section-chip">fallos típicos</span>
          </div>
          <div class="tut-table-wrap">
            <table class="tut-table">
              <tr><th>Síntoma</th><th>Causa probable</th><th>Acción recomendada</th></tr>
              ${_buildTroubleshootingRows(chapter, meta)}
            </table>
          </div>
        </div>
      </section>

      <section class="tut-workspace-section" id="ws-literature">
        <div class="tut-section-card">
          <div class="tut-section-header-inline">
            <h2>Literatura conectada</h2>
            <span class="tut-section-chip">contexto científico</span>
          </div>
          <div class="tut-lit-grid">
            ${_buildLiteratureCards(chapter, meta)}
          </div>
        </div>
      </section>
    `;
  }

  function _buildWorkbenchNav(headings) {
    return `
      <div class="tut-nav-sticky">
        <div class="tut-nav-section">
          <div class="tut-nav-title">Workspace</div>
          <button class="tut-nav-link" data-scroll-target="ws-overview">Resumen</button>
          <button class="tut-nav-link" data-scroll-target="ws-sprint">Sprint</button>
          <button class="tut-nav-link" data-scroll-target="ws-map">Mapa</button>
          <button class="tut-nav-link" data-scroll-target="ws-mastery">Dominio</button>
          <button class="tut-nav-link" data-scroll-target="ws-notes">Notas</button>
          <button class="tut-nav-link" data-scroll-target="ws-document">Documento</button>
          <button class="tut-nav-link" data-scroll-target="ws-case-study">Caso ejecutable</button>
          <button class="tut-nav-link" data-scroll-target="ws-protocol">Protocolo</button>
          <button class="tut-nav-link" data-scroll-target="ws-notebook">Notebook</button>
          <button class="tut-nav-link" data-scroll-target="ws-troubleshooting">Troubleshooting</button>
          <button class="tut-nav-link" data-scroll-target="ws-literature">Literatura</button>
        </div>
        <div class="tut-nav-section">
          <div class="tut-nav-title">Índice del documento</div>
          ${headings.map((heading) => `<button class="tut-nav-link tut-doc-link level-${heading.level}" data-scroll-target="${heading.id}">${_escapeHtml(heading.text)}</button>`).join('') || '<div class="tut-empty-note">Sin secciones detectadas</div>'}
        </div>
      </div>
    `;
  }

  function _buildContextAside(snapshot, chapter) {
    return `
      <div class="tut-context-grid">
        <div class="tut-context-card">
          <div class="tut-context-label">Diseño activo</div>
          <strong id="tutActiveDesignFile">${_escapeHtml(snapshot.fileName)}</strong>
          <span id="tutActiveDesignStats">${snapshot.hasContent ? `${snapshot.lines} líneas · ${snapshot.circuits} circuitos · ${snapshot.devices} devices · ${snapshot.pathways} pathways` : 'No hay diseño activo todavía'}</span>
        </div>
        <div class="tut-context-card">
          <div class="tut-context-label">Modo</div>
          <strong>Workspace documental</strong>
          <span>Documentación, caso, protocolo, notebook y literatura en una misma superficie.</span>
        </div>
        <div class="tut-context-card">
          <div class="tut-context-label">Lección</div>
          <strong>${_escapeHtml(chapter.title)}</strong>
          <span>Usa este panel como espacio de trabajo, no como lectura pasiva.</span>
        </div>
      </div>
    `;
  }

  function _installWorkspaceBindings() {
    if (_workspaceBindingsInstalled) return;
    _workspaceBindingsInstalled = true;

    window.addEventListener('editor-content-change', () => {
      const fileEl = document.getElementById('tutActiveDesignFile');
      const statsEl = document.getElementById('tutActiveDesignStats');
      if (!fileEl || !statsEl) return;
      const snapshot = _getActiveDesignSnapshot();
      fileEl.textContent = snapshot.fileName;
      statsEl.textContent = snapshot.hasContent
        ? `${snapshot.lines} líneas · ${snapshot.circuits} circuitos · ${snapshot.devices} devices · ${snapshot.pathways} pathways`
        : 'No hay diseño activo todavía';
    });
  }

  function openTutorialHome() {
    const toolPanel = document.getElementById('toolPanelContainer');
    const editorContainer = document.getElementById('editorContainer');
    const welcomeScreen = document.getElementById('welcomeScreen');
    if (!toolPanel) return;

    _injectStyles();
    _installWorkspaceBindings();
    toolPanel.style.display = 'flex';
    if (editorContainer) editorContainer.style.display = 'none';
    if (welcomeScreen) welcomeScreen.style.display = 'none';

    const snapshot = _getActiveDesignSnapshot();
    const summary = _getProgressSummary();
    const continueChapter = _getContinueChapter();
    const recommended = _getRecommendedChapters(snapshot);

    toolPanel.innerHTML = `
      <div class="tut-hub-view">
        <div class="tut-hub-hero">
          <div>
            <div class="tut-hub-kicker">Workspace documental</div>
            <h2>Documentación tratada como espacio de trabajo</h2>
            <p>Lee, ejecuta, documenta y conecta literatura con el diseño activo sin salir del mismo entorno operativo.</p>
          </div>
          <div class="tut-hub-stats">
            <div class="tut-stat-card"><strong>${summary.done}/${summary.total}</strong><span>Completadas</span></div>
            <div class="tut-stat-card"><strong>${summary.pct}%</strong><span>Progreso global</span></div>
            <div class="tut-stat-card"><strong>${snapshot.hasContent ? snapshot.lines : 0}</strong><span>Líneas en diseño activo</span></div>
          </div>
        </div>
        <div class="tut-workspace-banner">
          <strong>Diseño conectado:</strong>
          <span>${_escapeHtml(snapshot.fileName)}</span>
          <button class="tut-action-btn" data-doc-action="compile-active">Compilar diseño activo</button>
        </div>
        <div class="tut-hub-section">
          <div class="tut-hub-section-title">Continuar</div>
          <div class="tut-continue-grid">
            ${_buildCompactLessonCard(continueChapter, 'tut-continue-card')}
            <div class="tut-study-plan-card">
              <div class="tut-case-title">Plan vivo</div>
              <strong>${summary.pct < 35 ? 'Construir base' : summary.pct < 75 ? 'Profundizar y aplicar' : 'Cerrar dominio'}</strong>
              <p>${summary.pct < 35 ? 'Prioriza rutas IDE y BioScript para ganar velocidad inmediata.' : summary.pct < 75 ? 'Alterna casos guiados con validación para convertir lectura en práctica.' : 'Completa pendientes, revisa guardadas y exporta decisiones.'}</p>
              <button class="tut-action-btn" id="tutCopyPlanBtn">Copiar plan</button>
            </div>
          </div>
        </div>
        <div class="tut-hub-section">
          <div class="tut-hub-section-title">Progreso por ruta</div>
          <div class="tut-route-progress-grid">
            ${_buildProgressRings(summary)}
          </div>
        </div>
        <div class="tut-hub-section">
          <div class="tut-hub-section-title">Recomendadas por contexto</div>
          <div class="tut-featured-grid">
            ${recommended.map((chapter) => _buildCompactLessonCard(chapter)).join('')}
          </div>
        </div>
        <div class="tut-hub-section tut-library-section">
          <div class="tut-hub-section-title">Biblioteca instantánea</div>
          ${_buildHomeLibraryControls()}
          <div class="tut-featured-grid" id="tutLibraryResults">
            ${_buildLibraryResults()}
          </div>
        </div>
      </div>
    `;

    toolPanel.querySelectorAll('[data-open-chapter]').forEach((button) => {
      button.addEventListener('click', () => openTutorial(button.dataset.openChapter));
    });
    toolPanel.querySelectorAll('[data-open-part]').forEach((button) => {
      button.addEventListener('click', () => {
        const firstInPart = CHAPTERS.find((chapter) => chapter.part === button.dataset.openPart);
        if (firstInPart) openTutorial(firstInPart.id);
      });
    });
    toolPanel.querySelectorAll('[data-doc-action]').forEach((button) => {
      button.addEventListener('click', () => _dispatchTutorialAction(button.dataset.docAction));
    });
    _bindHomeControls(toolPanel, summary, snapshot);
  }

  function _bindHomeControls(toolPanel, summary, snapshot) {
    const resultsEl = toolPanel.querySelector('#tutLibraryResults');
    const refreshResults = () => {
      if (resultsEl) resultsEl.innerHTML = _buildLibraryResults();
      resultsEl?.querySelectorAll('[data-open-chapter]').forEach((button) => {
        button.addEventListener('click', () => openTutorial(button.dataset.openChapter));
      });
    };
    const debouncedRefresh = _debounce(refreshResults, 80);

    const search = toolPanel.querySelector('#tutHomeSearch');
    const part = toolPanel.querySelector('#tutHomePart');
    const level = toolPanel.querySelector('#tutHomeLevel');
    const status = toolPanel.querySelector('#tutHomeStatus');

    search?.addEventListener('input', () => {
      _homeState.query = search.value;
      debouncedRefresh();
    });
    part?.addEventListener('change', () => {
      _homeState.part = part.value;
      refreshResults();
    });
    level?.addEventListener('change', () => {
      _homeState.level = level.value;
      refreshResults();
    });
    status?.addEventListener('change', () => {
      _homeState.status = status.value;
      refreshResults();
    });

    toolPanel.querySelector('#tutCopyPlanBtn')?.addEventListener('click', async () => {
      const next = _getContinueChapter();
      const plan = [
        'Plan de estudio SynBio Studio',
        `Progreso: ${summary.done}/${summary.total} (${summary.pct}%)`,
        `Diseño activo: ${snapshot.fileName}`,
        `Siguiente lección: ${next.title}`,
        '',
        'Rutas:',
        ...summary.byPart.map((partSummary) => `- Parte ${partSummary.partId}: ${partSummary.completed}/${partSummary.total} (${partSummary.pct}%)`),
      ].join('\n');
      try {
        await navigator.clipboard?.writeText(plan);
      } catch (_) {
        _dispatchTutorialAction('copy-text', { content: plan });
      }
    });
  }

  function renderSidebar(container) {
    _injectStyles();
    _installWorkspaceBindings();

    const summary = _getProgressSummary();
    const continueChapter = _getContinueChapter();
    let html = `
      <div class="tut-sidebar-header">
        <div class="tut-logo">🧬</div>
        <div class="tut-title-block">
          <div class="tut-main-title">Workspace Documental</div>
          <div class="tut-subtitle">${CHAPTERS.length} lecciones · índice, casos, protocolos y notebooks</div>
        </div>
      </div>
      <div class="tut-hero-card">
        <div class="tut-hero-copy">
          <strong>Documentación operativa</strong>
          <span>Usa tutoriales como mesa de trabajo: lectura, ejecución, troubleshooting y evidencia.</span>
        </div>
        <button class="tut-hero-button" id="tutOpenHomeBtn">Abrir workbench</button>
      </div>
      <button class="tut-sidebar-continue" id="tutContinueBtn">
        <span>Continuar</span>
        <strong>${_escapeHtml(continueChapter.title)}</strong>
        <small>${summary.done}/${summary.total} completadas · ${summary.pct}%</small>
      </button>
      <div class="tut-quick-actions">
        <button class="tut-quick-btn" data-open-part="I">Ruta IDE</button>
        <button class="tut-quick-btn" data-open-part="II">Ruta BioScript</button>
        <button class="tut-quick-btn" data-open-part="III">Casos</button>
        <button class="tut-quick-btn" data-open-part="IV">Validación</button>
      </div>
      <div class="tut-side-status-filters">
        <button class="tut-side-filter active" data-side-status="all">Todo</button>
        <button class="tut-side-filter" data-side-status="pending">Pendiente</button>
        <button class="tut-side-filter" data-side-status="bookmarked">Guardado</button>
      </div>
      <div class="tut-search-box">
        <input type="text" id="tutSearchInput" placeholder="Buscar en tutoriales..." class="tut-search-input">
      </div>
      <div class="tut-progress-bar">
        <div class="tut-progress-fill" id="tutProgressFill" style="width:0%"></div>
      </div>
      <div class="tut-progress-text" id="tutProgressText">0 / ${CHAPTERS.length} completadas</div>
    `;

    const orderedChapters = [...CHAPTERS].sort(_compareChapters);
    let currentPart = '';
    for (let i = 0; i < orderedChapters.length; i++) {
      const ch = orderedChapters[i];
      if (ch.part !== currentPart) {
        currentPart = ch.part;
        const partInfo = PARTS[currentPart];
        html += `
          <div class="tut-part-header" style="border-left: 3px solid ${partInfo.color}">
            <span class="tut-part-label">PARTE ${currentPart}</span>
            <span class="tut-part-title">${partInfo.title}</span>
          </div>
        `;
      }
      html += `
        <div class="tut-chapter-item" data-chapter="${ch.id}" data-idx="${i}">
          <span class="tut-ch-icon">${ch.icon}</span>
          <div class="tut-ch-info">
            <div class="tut-ch-title">${ch.title}</div>
            <div class="tut-ch-sub">${ch.subtitle}</div>
            <div class="tut-ch-meta">
              <span>${getChapterMeta(ch).duration}</span>
              <span>${getChapterMeta(ch).level}</span>
            </div>
          </div>
          <span class="tut-ch-check" id="tutCheck_${ch.id}">○</span>
        </div>
      `;
    }

    container.innerHTML = html;
    container.querySelectorAll('.tut-chapter-item').forEach((el) => {
      el.addEventListener('click', () => openTutorial(el.dataset.chapter));
    });
    container.querySelector('#tutOpenHomeBtn')?.addEventListener('click', () => openTutorialHome());
    container.querySelector('#tutContinueBtn')?.addEventListener('click', () => openTutorial(continueChapter.id));
    container.querySelectorAll('[data-open-part]').forEach((button) => {
      button.addEventListener('click', () => {
        const firstInPart = CHAPTERS.find((chapter) => chapter.part === button.dataset.openPart);
        if (firstInPart) openTutorial(firstInPart.id);
      });
    });

    const searchInput = container.querySelector('#tutSearchInput');
    let sideStatus = 'all';
    const applySidebarFilters = () => {
      const q = (searchInput?.value || '').toLowerCase();
      container.querySelectorAll('.tut-chapter-item').forEach((el) => {
        const idx = parseInt(el.dataset.idx, 10);
        const ch = CHAPTERS[idx];
        const entry = _getSearchIndex()[idx];
        const visibleByQuery = !q || entry.haystack.includes(q);
        const visibleByStatus = sideStatus === 'all'
          || (sideStatus === 'pending' && !_completedTutorials.has(ch.id))
          || (sideStatus === 'bookmarked' && _bookmarkedTutorials.has(ch.id));
        el.style.display = visibleByQuery && visibleByStatus ? '' : 'none';
      });
    };
    if (searchInput) {
      searchInput.addEventListener('input', _debounce(applySidebarFilters, 70));
    }
    container.querySelectorAll('[data-side-status]').forEach((button) => {
      button.addEventListener('click', () => {
        sideStatus = button.dataset.sideStatus;
        container.querySelectorAll('[data-side-status]').forEach((item) => item.classList.toggle('active', item === button));
        applySidebarFilters();
      });
    });

    _updateProgress();
  }

  function openTutorial(chapterId) {
    const chapter = CHAPTERS.find((item) => item.id === chapterId);
    if (!chapter) return;

    const meta = getChapterMeta(chapter);
    const normalizedContent = _getNormalizedContent(chapter);
    const snapshot = _getActiveDesignSnapshot();
    const chapterIndex = CHAPTERS.indexOf(chapter);
    const previousChapter = chapterIndex > 0 ? CHAPTERS[chapterIndex - 1] : null;
    const nextChapter = chapterIndex < CHAPTERS.length - 1 ? CHAPTERS[chapterIndex + 1] : null;
    const toolPanel = document.getElementById('toolPanelContainer');
    const editorContainer = document.getElementById('editorContainer');
    const welcomeScreen = document.getElementById('welcomeScreen');
    if (!toolPanel) return;

    _workspaceState.chapterId = chapterId;
  _persistTutorialState();
    _injectStyles();
    _installWorkspaceBindings();
    toolPanel.style.display = 'flex';
    if (editorContainer) editorContainer.style.display = 'none';
    if (welcomeScreen) welcomeScreen.style.display = 'none';

    toolPanel.innerHTML = `
      <div class="tut-workbench-shell">
        <div class="tut-view-header">
          <div class="tut-view-breadcrumb">
            <span class="tut-bc-home" id="tutGoHome">📚 Tutoriales</span>
            <span class="tut-bc-sep">›</span>
            <span class="tut-bc-part">Parte ${chapter.part}</span>
            <span class="tut-bc-sep">›</span>
            <span class="tut-bc-current">${chapter.icon} ${chapter.title}</span>
          </div>
          <button class="tut-close-btn" id="tutCloseBtn" title="Cerrar tutorial">✕</button>
        </div>
        <div class="tut-workbench-layout">
          <aside class="tut-workbench-nav" id="tutWorkbenchNav" style="width:${_workspaceState.navWidth}px;">
            ${_buildWorkbenchNav(normalizedContent.headings)}
          </aside>
          <div class="tut-workbench-divider" id="tutWorkbenchDivider" title="Redimensionar panel"></div>
          <main class="tut-workbench-main">
            <div class="tut-workbench-toolbar">
              <div class="tut-workbench-toolbar-left">
                <button class="tut-action-btn tut-action-primary" data-doc-action="load-template" data-file-name="study-${chapter.id}.bio">Usar este caso</button>
                <button class="tut-action-btn" data-doc-action="compile-active">Compilar diseño activo</button>
                <button class="tut-action-btn" data-doc-action="open-protocol">Abrir protocolo</button>
                <button class="tut-action-btn" id="tutRefreshDesignBtn">Sincronizar diseño</button>
                <button class="tut-action-btn" id="tutBookmarkBtn">${_bookmarkedTutorials.has(chapter.id) ? '★ Guardada' : '☆ Guardar'}</button>
              </div>
              <div class="tut-workbench-toolbar-right">
                <button class="tut-nav-btn" ${previousChapter ? `data-ch="${previousChapter.id}"` : 'disabled'}>${previousChapter ? `← ${previousChapter.title}` : '← Inicio'}</button>
                <button class="tut-complete-btn" data-ch="${chapter.id}" id="tutCompleteBtn">${_completedTutorials.has(chapter.id) ? '✓ Completado' : '☐ Marcar completado'}</button>
                <button class="tut-nav-btn" ${nextChapter ? `data-ch="${nextChapter.id}"` : 'disabled'}>${nextChapter ? `${nextChapter.title} →` : 'Fin →'}</button>
              </div>
            </div>
            <div class="tut-workbench-content" id="tutWorkbenchContent">
              ${_buildContextAside(snapshot, chapter)}
              <div id="tutDeferredLessonContent" class="tut-deferred-content">
                ${_buildLessonSkeleton(chapter)}
              </div>
            </div>
          </main>
        </div>
      </div>
    `;

    setActiveChapterItem(chapter.id);
    toolPanel.querySelector('#tutCloseBtn')?.addEventListener('click', () => {
      toolPanel.style.display = 'none';
      if (welcomeScreen) welcomeScreen.style.display = '';
    });
    toolPanel.querySelector('#tutGoHome')?.addEventListener('click', () => openTutorialHome());
    toolPanel.querySelector('#tutCompleteBtn')?.addEventListener('click', (event) => {
      const id = event.currentTarget.dataset.ch;
      if (_completedTutorials.has(id)) {
        _completedTutorials.delete(id);
        event.currentTarget.textContent = '☐ Marcar completado';
      } else {
        _completedTutorials.add(id);
        event.currentTarget.textContent = '✓ Completado';
      }
      _updateProgress();
      _persistTutorialState();
    });
    toolPanel.querySelectorAll('.tut-nav-btn[data-ch]').forEach((button) => {
      button.addEventListener('click', () => openTutorial(button.dataset.ch));
    });
    toolPanel.querySelectorAll('[data-doc-action]').forEach((button) => {
      if (button.dataset.boundTutorialAction) return;
      button.dataset.boundTutorialAction = '1';
      button.addEventListener('click', () => {
        const action = button.dataset.docAction;
        if (action === 'load-template') {
          _dispatchTutorialAction(action, {
            fileName: button.dataset.fileName,
            language: 'bioscript',
            content: _buildStudyTemplate(chapter),
          });
          return;
        }
        _dispatchTutorialAction(action);
      });
    });
    toolPanel.querySelectorAll('[data-scroll-target]').forEach((button) => {
      button.addEventListener('click', () => {
        const target = toolPanel.querySelector(`#${button.dataset.scrollTarget}`);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
    toolPanel.querySelector('#tutRefreshDesignBtn')?.addEventListener('click', () => {
      const fileEl = document.getElementById('tutActiveDesignFile');
      const statsEl = document.getElementById('tutActiveDesignStats');
      const liveSnapshot = _getActiveDesignSnapshot();
      if (fileEl) fileEl.textContent = liveSnapshot.fileName;
      if (statsEl) {
        statsEl.textContent = liveSnapshot.hasContent
          ? `${liveSnapshot.lines} líneas · ${liveSnapshot.circuits} circuitos · ${liveSnapshot.devices} devices · ${liveSnapshot.pathways} pathways`
          : 'No hay diseño activo todavía';
      }
    });
    toolPanel.querySelector('#tutBookmarkBtn')?.addEventListener('click', (event) => {
      if (_bookmarkedTutorials.has(chapter.id)) {
        _bookmarkedTutorials.delete(chapter.id);
        event.currentTarget.textContent = '☆ Guardar';
      } else {
        _bookmarkedTutorials.add(chapter.id);
        event.currentTarget.textContent = '★ Guardada';
      }
      _persistTutorialState();
    });
    _bindWorkbenchDivider(toolPanel);
    _renderLessonContentDeferred(toolPanel, chapter, meta, snapshot, normalizedContent);
  }

  function _buildLessonSkeleton(chapter) {
    return `
      <div class="tut-loading-panel">
        <div class="tut-loading-title">${_escapeHtml(chapter.title)}</div>
        <div class="tut-skeleton-line wide"></div>
        <div class="tut-skeleton-line"></div>
        <div class="tut-skeleton-grid">
          <div class="tut-skeleton-card"></div>
          <div class="tut-skeleton-card"></div>
          <div class="tut-skeleton-card"></div>
        </div>
      </div>
    `;
  }

  function _renderLessonContentDeferred(toolPanel, chapter, meta, snapshot, normalizedContent) {
    const token = ++_lessonRenderToken;
    _scheduleIdle(() => {
      if (token !== _lessonRenderToken) return;
      const target = toolPanel.querySelector('#tutDeferredLessonContent');
      if (!target) return;
      target.innerHTML = _buildWorkspaceSections(chapter, meta, snapshot, normalizedContent);
      _bindDeferredLessonControls(toolPanel, chapter);
    });
  }

  function _bindDeferredLessonControls(toolPanel, chapter) {
    toolPanel.querySelectorAll('[data-doc-action]').forEach((button) => {
      if (button.dataset.boundTutorialAction) return;
      button.dataset.boundTutorialAction = '1';
      button.addEventListener('click', () => {
        const action = button.dataset.docAction;
        if (action === 'load-template') {
          _dispatchTutorialAction(action, {
            fileName: button.dataset.fileName,
            language: 'bioscript',
            content: _buildStudyTemplate(chapter),
          });
          return;
        }
        _dispatchTutorialAction(action);
      });
    });

    const notes = toolPanel.querySelector('#tutLessonNotes');
    const status = toolPanel.querySelector('#tutNotesStatus');
    if (notes && !notes.dataset.boundNotes) {
      notes.dataset.boundNotes = '1';
      const persistNotes = _debounce(() => {
        _tutorialNotes.set(chapter.id, notes.value);
        _persistTutorialState();
        if (status) status.textContent = 'Notas guardadas';
      }, 160);
      notes.addEventListener('input', () => {
        if (status) status.textContent = 'Guardando...';
        persistNotes();
      });
    }

    toolPanel.querySelector('#tutCopyBriefBtn')?.addEventListener('click', async () => {
      const meta = getChapterMeta(chapter);
      const brief = [
        `Tutorial: ${chapter.title}`,
        `Parte: ${chapter.part}`,
        `Nivel: ${meta.level}`,
        `Duración: ${meta.duration}`,
        `Objetivos: ${meta.goals.join('; ') || 'documentar aprendizaje aplicado'}`,
        `Notas: ${(notes?.value || '').trim() || 'sin notas'}`,
      ].join('\n');
      try {
        await navigator.clipboard?.writeText(brief);
        if (status) status.textContent = 'Brief copiado';
      } catch (_) {
        _dispatchTutorialAction('copy-text', { content: brief });
      }
    });
  }

  function _bindWorkbenchDivider(toolPanel) {
    const divider = toolPanel.querySelector('#tutWorkbenchDivider');
    const nav = toolPanel.querySelector('#tutWorkbenchNav');
    const layout = toolPanel.querySelector('.tut-workbench-layout');
    if (!divider || !nav || !layout) return;

    divider.onmousedown = (downEvent) => {
      downEvent.preventDefault();
      const bounds = layout.getBoundingClientRect();
      function onMove(moveEvent) {
        const width = Math.max(220, Math.min(420, moveEvent.clientX - bounds.left));
        _workspaceState.navWidth = width;
        nav.style.width = width + 'px';
      }
      function onUp() {
        _persistTutorialState();
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      }
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    };
  }

  function _updateProgress() {
    const total = CHAPTERS.length;
    const done = _completedTutorials.size;
    const pct = Math.round(done / total * 100);
    const fill = document.getElementById('tutProgressFill');
    const text = document.getElementById('tutProgressText');
    if (fill) fill.style.width = pct + '%';
    if (text) text.textContent = `${done} / ${total} completadas (${pct}%)`;

    for (const chapter of CHAPTERS) {
      const el = document.getElementById('tutCheck_' + chapter.id);
      if (el) el.textContent = _completedTutorials.has(chapter.id) ? '●' : '○';
    }
  }

  function _injectStyles() {
    if (_stylesInjected || document.getElementById('synbio-tutorials-styles')) {
      _stylesInjected = true;
      return;
    }
    _stylesInjected = true;

    const style = document.createElement('style');
    style.id = 'synbio-tutorials-styles';
    style.textContent = `
      .tut-sidebar-header { padding: 16px 14px 10px; border-bottom: 1px solid #21262d; display: flex; gap: 10px; align-items: center; }
      .tut-logo { font-size: 28px; }
      .tut-main-title { font-size: 14px; font-weight: 700; color: #e6edf3; }
      .tut-subtitle { font-size: 11px; color: #8b949e; margin-top: 2px; }
      .tut-hero-card { margin: 12px; padding: 12px; border: 1px solid #30363d; border-radius: 12px; background: linear-gradient(180deg, #111827 0%, #0d1117 100%); }
      .tut-hero-copy { display: flex; flex-direction: column; gap: 4px; color: #c9d1d9; font-size: 12px; }
      .tut-hero-copy strong { color: #f0f6fc; font-size: 13px; }
      .tut-hero-button, .tut-action-btn, .tut-quick-btn, .tut-nav-btn, .tut-complete-btn { transition: background 0.15s, border-color 0.15s, color 0.15s, transform 0.15s; }
      .tut-hero-button { margin-top: 10px; width: 100%; border: 1px solid #1f6feb; background: #1f6feb22; color: #8ecbff; border-radius: 8px; padding: 8px 10px; cursor: pointer; font-size: 12px; font-weight: 600; }
      .tut-hero-button:hover { background: #1f6feb33; }
      .tut-quick-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 0 12px 10px; }
      .tut-quick-btn { border: 1px solid #30363d; background: #161b22; color: #c9d1d9; border-radius: 8px; padding: 8px 10px; cursor: pointer; font-size: 11px; }
      .tut-quick-btn:hover { background: #1b2330; color: #f0f6fc; }
      .tut-sidebar-continue { margin: 12px; width: calc(100% - 24px); text-align: left; display: flex; flex-direction: column; gap: 4px; border: 1px solid #2f6f48; background: #102018; color: #c9d1d9; border-radius: 8px; padding: 10px 12px; cursor: pointer; }
      .tut-sidebar-continue span, .tut-sidebar-continue small { color: #9fb0c0; font-size: 11px; }
      .tut-sidebar-continue strong { color: #f0f6fc; font-size: 13px; line-height: 1.35; }
      .tut-side-status-filters { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; padding: 0 12px 8px; }
      .tut-side-filter { border: 1px solid #30363d; background: #0d1117; color: #9fb0c0; border-radius: 8px; padding: 6px 8px; cursor: pointer; font-size: 10px; }
      .tut-side-filter.active, .tut-side-filter:hover { border-color: #d29922; color: #f0d28a; background: #2b2110; }
      .tut-search-box { padding: 8px 12px; }
      .tut-search-input { width: 100%; background: #161b22; border: 1px solid #30363d; color: #e6edf3; padding: 6px 10px; border-radius: 6px; font-size: 12px; outline: none; }
      .tut-search-input:focus { border-color: #58a6ff; }
      .tut-progress-bar { margin: 0 12px 4px; height: 4px; background: #21262d; border-radius: 2px; overflow: hidden; }
      .tut-progress-fill { height: 100%; background: linear-gradient(90deg, #3fb950, #58a6ff); border-radius: 2px; transition: width 0.3s; }
      .tut-progress-text { padding: 0 14px 10px; font-size: 10px; color: #8b949e; border-bottom: 1px solid #21262d; }
      .tut-part-header { padding: 12px 14px 6px; margin-top: 6px; }
      .tut-part-label { font-size: 10px; font-weight: 700; color: #8b949e; letter-spacing: 0.5px; display: block; }
      .tut-part-title { font-size: 12px; color: #e6edf3; font-weight: 600; }
      .tut-chapter-item { display: flex; align-items: center; gap: 8px; padding: 8px 14px; cursor: pointer; transition: background 0.15s; border-left: 3px solid transparent; }
      .tut-chapter-item:hover { background: #161b22; }
      .tut-chapter-item.active { background: #1f6feb15; border-left-color: #58a6ff; }
      .tut-ch-icon { font-size: 16px; flex-shrink: 0; }
      .tut-ch-info { flex: 1; min-width: 0; }
      .tut-ch-title { font-size: 12px; color: #e6edf3; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .tut-ch-sub { font-size: 10px; color: #8b949e; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .tut-ch-meta { display: flex; gap: 6px; margin-top: 5px; font-size: 10px; color: #7d8590; }
      .tut-ch-meta span { padding: 2px 6px; border-radius: 999px; background: #0d1117; border: 1px solid #21262d; }
      .tut-ch-check { color: #484f58; font-size: 14px; flex-shrink: 0; }

      .tut-view-header { display: flex; justify-content: space-between; align-items: center; padding: 10px 20px; background: #161b22; border-bottom: 1px solid #21262d; flex-shrink: 0; }
      .tut-view-breadcrumb { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #8b949e; }
      .tut-bc-home { cursor: pointer; color: #58a6ff; }
      .tut-bc-home:hover { text-decoration: underline; }
      .tut-bc-sep { color: #484f58; }
      .tut-bc-current { color: #e6edf3; font-weight: 600; }
      .tut-close-btn { background: none; border: none; color: #8b949e; font-size: 18px; cursor: pointer; padding: 4px 8px; border-radius: 4px; }
      .tut-close-btn:hover { background: #21262d; color: #e6edf3; }

      .tut-workbench-shell { display: flex; flex-direction: column; width: 100%; height: 100%; background: #0d1117; color: #c9d1d9; }
      .tut-workbench-layout { display: flex; flex: 1; min-height: 0; overflow: hidden; }
      .tut-workbench-nav { flex-shrink: 0; min-width: 220px; max-width: 420px; border-right: 1px solid #21262d; background: #0f141b; overflow-y: auto; }
      .tut-workbench-divider { width: 6px; cursor: ew-resize; background: linear-gradient(180deg, transparent 0%, #1f6feb44 50%, transparent 100%); }
      .tut-workbench-main { flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden; }
      .tut-workbench-toolbar { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; padding: 12px 18px; border-bottom: 1px solid #21262d; background: rgba(13,17,23,0.96); backdrop-filter: blur(10px); position: sticky; top: 0; z-index: 4; }
      .tut-workbench-toolbar-left, .tut-workbench-toolbar-right { display: flex; gap: 8px; flex-wrap: wrap; }
      .tut-workbench-content { flex: 1; overflow: auto; padding: 18px 22px 42px; }
      .tut-nav-sticky { position: sticky; top: 0; padding: 14px 12px 22px; }
      .tut-nav-section { margin-bottom: 18px; }
      .tut-nav-title { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #8b949e; margin-bottom: 8px; font-weight: 700; }
      .tut-nav-link { width: 100%; text-align: left; border: 1px solid #21262d; background: #0d1117; color: #c9d1d9; border-radius: 8px; padding: 8px 10px; margin-bottom: 6px; cursor: pointer; font-size: 12px; }
      .tut-nav-link:hover { background: #161b22; color: #f0f6fc; border-color: #30363d; }
      .tut-doc-link.level-3 { margin-left: 12px; width: calc(100% - 12px); font-size: 11px; }
      .tut-empty-note { font-size: 11px; color: #7d8590; padding: 6px 0; }

      .tut-context-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-bottom: 16px; }
      .tut-context-card, .tut-section-card, .tut-stat-card, .tut-path-card, .tut-featured-card, .tut-case-card, .tut-checklist-card, .tut-lit-card { border: 1px solid #21262d; background: #11161d; border-radius: 14px; }
      .tut-context-card { padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; }
      .tut-context-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: #8b949e; }
      .tut-context-card strong { color: #f0f6fc; font-size: 14px; }
      .tut-context-card span { color: #95a4b3; font-size: 12px; line-height: 1.5; }

      .tut-workspace-section { margin-bottom: 18px; scroll-margin-top: 88px; }
      .tut-section-card { padding: 18px 20px; overflow: visible; }
      .tut-section-header-inline { display: flex; align-items: center; justify-content: space-between; gap: 10px; position: sticky; top: -1px; background: linear-gradient(180deg, #11161d 0%, rgba(17,22,29,0.96) 100%); padding-bottom: 12px; margin-bottom: 12px; z-index: 2; }
      .tut-section-header-inline h2, .tut-view-body h2, .tut-article-body h2 { margin: 0; font-size: 26px; color: #f0f6fc; }
      .tut-article-body h2 { padding-top: 6px; margin-bottom: 16px; border-bottom: 1px solid #21262d; padding-bottom: 10px; }
      .tut-article-body h3 { margin-top: 26px; margin-bottom: 10px; font-size: 18px; color: #e6edf3; scroll-margin-top: 88px; }
      .tut-section-chip { display: inline-flex; align-items: center; padding: 4px 10px; border-radius: 999px; background: #0d1117; border: 1px solid #30363d; color: #8ecbff; font-size: 11px; }
      .tut-lesson-part { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #8b949e; margin-bottom: 8px; }
      .tut-lesson-meta-row { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
      .tut-meta-pill { display: inline-flex; align-items: center; padding: 4px 10px; border-radius: 999px; border: 1px solid #30363d; background: #161b22; color: #c9d1d9; font-size: 11px; }
      .tut-meta-pill-soft { color: #8ecbff; }
      .tut-lesson-title { margin: 0 0 8px; font-size: 32px; line-height: 1.2; color: #f0f6fc; }
      .tut-lesson-subtitle { margin: 0; font-size: 15px; color: #9fb0c0; }
      .tut-learning-box { margin-top: 16px; padding: 16px 18px; border-radius: 14px; border: 1px solid #21262d; background: #10151c; }
      .tut-learning-title { font-size: 12px; font-weight: 700; color: #8ecbff; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 10px; }
      .tut-learning-list { margin: 0; padding-left: 18px; }

      .tut-article-body { line-height: 1.72; color: #c9d1d9; font-size: 14px; }
      .tut-article-body p { margin-bottom: 14px; }
      .tut-article-body ul, .tut-article-body ol { padding-left: 24px; margin-bottom: 14px; }
      .tut-article-body li { margin-bottom: 6px; }
      .tut-article-body code, .tut-workbench-content code { background: #161b22; color: #79c0ff; padding: 2px 6px; border-radius: 4px; font-size: 13px; font-family: 'Cascadia Code','Fira Code',monospace; }
      .tut-intro { font-size: 15px; color: #c9d1d9; background: #161b22; padding: 16px; border-radius: 8px; border-left: 4px solid #58a6ff; margin-bottom: 20px; }

      .tut-callout { padding: 14px 18px; border-radius: 8px; margin: 16px 0; font-size: 13px; line-height: 1.6; }
      .tut-callout-info { background: #0c2d6b33; border: 1px solid #1f6feb55; color: #a5d6ff; }
      .tut-callout-success { background: #0d331a33; border: 1px solid #238636; color: #7ee787; }
      .tut-callout-warning { background: #3d2b0033; border: 1px solid #d29922; color: #e3b341; }
      .tut-callout-tip { background: #1a0b3e33; border: 1px solid #8b5cf6; color: #c4b5fd; }

      .tut-code-block { margin: 16px 0; background: #0d1117; border: 1px solid #30363d; border-radius: 8px; overflow: hidden; }
      .tut-code-title { background: #161b22; padding: 8px 14px; font-size: 12px; color: #8b949e; border-bottom: 1px solid #21262d; font-weight: 600; }
      .tut-code-block pre, .tut-template-preview pre, .tut-notebook-body pre { margin: 0; padding: 14px 16px; font-family: 'Cascadia Code','Fira Code',monospace; font-size: 13px; line-height: 1.6; overflow-x: auto; color: #e6edf3; white-space: pre; }
      .tut-code-block .kw { color: #bc8cff; font-weight: bold; }
      .tut-code-block .fn { color: #d2a8ff; }
      .tut-code-block .str { color: #a5d6ff; }
      .tut-code-block .cm { color: #484f58; font-style: italic; }
      .tut-code-block .type { color: #ffa657; }
      .tut-code-block .num { color: #79c0ff; }
      .tut-code-block .op { color: #ff7b72; }

      .tut-table-wrap { width: 100%; overflow-x: auto; border-radius: 10px; }
      .tut-table { width: 100%; min-width: 640px; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
      .tut-table th { position: sticky; top: 0; background: #161b22; color: #e6edf3; padding: 10px 12px; text-align: left; border: 1px solid #21262d; font-weight: 600; }
      .tut-table td { padding: 10px 12px; border: 1px solid #21262d; color: #c9d1d9; vertical-align: top; }
      .tut-table tr:hover td { background: #161b2280; }

      .tut-diagram { background: #161b22; padding: 16px; border-radius: 8px; text-align: center; font-family: monospace; color: #3fb950; margin: 14px 0; font-size: 14px; line-height: 1.8; }
      .tut-steps li { padding: 4px 0; }
      .tut-action-row { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 14px; }
      .tut-action-btn { border: 1px solid #30363d; background: #161b22; color: #e6edf3; border-radius: 10px; padding: 9px 12px; cursor: pointer; font-size: 12px; font-weight: 600; }
      .tut-action-btn:hover { background: #1c2430; border-color: #58a6ff55; }
      .tut-action-primary { background: #1f6feb; border-color: #1f6feb; color: #ffffff; }
      .tut-action-primary:hover { background: #388bfd; border-color: #388bfd; }

      .tut-deferred-content { min-height: 420px; }
      .tut-loading-panel { border: 1px solid #21262d; background: #11161d; border-radius: 12px; padding: 20px; overflow: hidden; }
      .tut-loading-title { color: #f0f6fc; font-size: 18px; font-weight: 700; margin-bottom: 16px; }
      .tut-skeleton-line, .tut-skeleton-card { position: relative; overflow: hidden; background: #1a222c; border-radius: 8px; }
      .tut-skeleton-line { height: 12px; width: 64%; margin-bottom: 10px; }
      .tut-skeleton-line.wide { width: 86%; }
      .tut-skeleton-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 18px; }
      .tut-skeleton-card { height: 112px; border: 1px solid #21262d; }
      .tut-skeleton-line::after, .tut-skeleton-card::after { content: ''; position: absolute; inset: 0; transform: translateX(-100%); background: linear-gradient(90deg, transparent, rgba(255,255,255,0.07), transparent); animation: tut-shimmer 1.1s infinite; }
      @keyframes tut-shimmer { 100% { transform: translateX(100%); } }

      .tut-sprint-grid { display: grid; grid-template-columns: minmax(260px, 1.15fr) repeat(2, minmax(220px, 0.85fr)); gap: 12px; }
      .tut-sprint-card { border: 1px solid #21262d; background: #10161d; border-radius: 12px; padding: 16px; }
      .tut-sprint-primary { border-color: #2f6f48; background: linear-gradient(180deg, #102018 0%, #10161d 100%); }
      .tut-sprint-card h3 { margin: 12px 0 8px; color: #f0f6fc; font-size: 20px; }
      .tut-sprint-card p { color: #aab7c4; line-height: 1.55; }
      .tut-mini-steps { margin: 8px 0 0; padding-left: 18px; color: #c9d1d9; }
      .tut-mini-steps li { margin-bottom: 8px; }
      .tut-signal-stack { display: grid; gap: 8px; }
      .tut-signal-stack div { display: flex; justify-content: space-between; gap: 10px; border-bottom: 1px solid #21262d; padding-bottom: 7px; }
      .tut-signal-stack span { color: #8b949e; font-size: 11px; }
      .tut-signal-stack strong { color: #f0f6fc; text-align: right; font-size: 12px; }
      .tut-concept-map { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
      .tut-concept-node { border: 1px solid #30363d; background: #151b23; color: #c9d1d9; border-radius: 999px; padding: 9px 12px; font-size: 12px; animation: tut-concept-in 0.22s ease-out both; animation-delay: var(--concept-delay, 0ms); }
      .tut-concept-main { border-color: #d29922; color: #f0d28a; background: #2b2110; font-weight: 700; }
      @keyframes tut-concept-in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
      .tut-mastery-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 10px; }
      .tut-mastery-check { display: flex; align-items: flex-start; gap: 10px; border: 1px solid #21262d; background: #0d1117; border-radius: 10px; padding: 12px; color: #c9d1d9; font-size: 13px; line-height: 1.45; }
      .tut-mastery-check input { margin-top: 2px; accent-color: #3fb950; }
      .tut-notes-input { width: 100%; min-height: 150px; resize: vertical; border: 1px solid #30363d; background: #0d1117; color: #e6edf3; border-radius: 10px; padding: 12px; font: 13px/1.55 'Cascadia Code','Fira Code',monospace; outline: none; }
      .tut-notes-input:focus { border-color: #3fb950; box-shadow: 0 0 0 1px #3fb95044; }
      .tut-notes-footer { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-top: 10px; color: #8b949e; font-size: 12px; }

      .tut-case-grid, .tut-checklist-grid, .tut-lit-grid { display: grid; gap: 12px; }
      .tut-case-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); margin-top: 10px; }
      .tut-checklist-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .tut-lit-grid { grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }
      .tut-case-card, .tut-checklist-card, .tut-lit-card { padding: 14px 16px; }
      .tut-case-title { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #8ecbff; margin-bottom: 8px; font-weight: 700; }
      .tut-template-preview { margin-top: 14px; border: 1px solid #21262d; border-radius: 10px; overflow: hidden; background: #0d1117; }
      .tut-notebook-stack { display: flex; flex-direction: column; gap: 12px; }
      .tut-notebook-cell { border: 1px solid #21262d; border-radius: 12px; overflow: hidden; background: #0d1117; }
      .tut-notebook-head { display: flex; gap: 10px; align-items: center; padding: 10px 12px; border-bottom: 1px solid #21262d; background: #141a22; }
      .tut-notebook-type { padding: 3px 8px; border-radius: 999px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; background: #1f6feb22; color: #8ecbff; }
      .tut-notebook-title { font-size: 12px; color: #e6edf3; font-weight: 600; }
      .tut-notebook-body p { margin: 0; padding: 14px 16px; color: #c9d1d9; }
      .tut-lit-card strong { color: #f0f6fc; display: block; margin-bottom: 4px; }
      .tut-lit-journal { color: #8ecbff; font-size: 12px; margin-bottom: 8px; }
      .tut-workspace-banner { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; padding: 14px 16px; border: 1px solid #21262d; border-radius: 14px; background: #11161d; }
      .tut-workspace-banner strong { color: #f0f6fc; }

      .tut-hub-view { display: flex; flex-direction: column; gap: 18px; width: 100%; padding: 28px 32px 40px; overflow-y: auto; background: #0d1117; color: #c9d1d9; }
      .tut-hub-hero { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(280px, 0.8fr); gap: 18px; padding: 22px; border: 1px solid #21262d; border-radius: 18px; background: radial-gradient(circle at top left, #3fb9501f, transparent 30%), radial-gradient(circle at bottom right, #58a6ff1f, transparent 35%), linear-gradient(180deg, #11161d 0%, #0d1117 100%); }
      .tut-hub-kicker { color: #8ecbff; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 10px; }
      .tut-hub-hero h2 { margin: 0 0 10px; font-size: 32px; line-height: 1.15; color: #f0f6fc; }
      .tut-hub-hero p { margin: 0; max-width: 62ch; color: #9fb0c0; }
      .tut-hub-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; align-self: start; }
      .tut-stat-card { display: flex; flex-direction: column; gap: 4px; padding: 16px; }
      .tut-stat-card strong { font-size: 24px; color: #f0f6fc; }
      .tut-stat-card span { font-size: 12px; color: #8b949e; }
      .tut-hub-section { display: flex; flex-direction: column; gap: 12px; }
      .tut-hub-section-title { font-size: 14px; font-weight: 700; color: #f0f6fc; }
      .tut-continue-grid, .tut-route-progress-grid, .tut-path-grid, .tut-featured-grid { display: grid; gap: 12px; }
      .tut-continue-grid { grid-template-columns: minmax(260px, 1.1fr) minmax(260px, 0.9fr); }
      .tut-route-progress-grid { grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }
      .tut-path-grid { grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); }
      .tut-featured-grid { grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
      .tut-path-card, .tut-featured-card, .tut-lesson-card, .tut-progress-route-card, .tut-study-plan-card { text-align: left; padding: 16px; color: #c9d1d9; cursor: pointer; border: 1px solid #21262d; background: #11161d; border-radius: 14px; }
      .tut-study-plan-card { cursor: default; display: flex; flex-direction: column; gap: 8px; }
      .tut-study-plan-card strong { color: #f0f6fc; font-size: 18px; }
      .tut-study-plan-card p { margin: 0; color: #9fb0c0; line-height: 1.55; }
      .tut-path-card:hover, .tut-featured-card:hover, .tut-lesson-card:hover, .tut-progress-route-card:hover, .tut-action-btn:hover { transform: translateY(-1px); }
      .tut-path-card { border-left: 4px solid var(--part-color); }
      .tut-path-label, .tut-featured-part { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #8b949e; }
      .tut-path-card strong, .tut-featured-card strong, .tut-lesson-card strong { display: block; margin: 8px 0 6px; color: #f0f6fc; font-size: 16px; }
      .tut-featured-top, .tut-lesson-card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
      .tut-featured-icon { font-size: 20px; }
      .tut-featured-card p, .tut-lesson-card p { margin: 0 0 12px; color: #96a6b5; font-size: 13px; line-height: 1.55; }
      .tut-featured-meta { display: flex; gap: 8px; flex-wrap: wrap; font-size: 11px; color: #8b949e; }
      .tut-featured-meta span { padding: 4px 8px; border-radius: 999px; border: 1px solid #21262d; background: #0d1117; }
      .tut-card-state { margin-left: auto; padding: 3px 8px; border-radius: 999px; border: 1px solid #30363d; color: #f0d28a; background: #2b2110; font-size: 10px; white-space: nowrap; }
      .tut-progress-route-card { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 14px; cursor: pointer; }
      .tut-progress-route-card span, .tut-progress-route-card small { display: block; color: #8b949e; font-size: 11px; }
      .tut-progress-route-card strong { color: #f0f6fc; font-size: 14px; }
      .tut-route-ring { width: 58px; height: 58px; border-radius: 50%; display: grid; place-items: center; background: conic-gradient(var(--route-color) var(--route-pct), #21262d 0); position: relative; }
      .tut-route-ring::after { content: ''; position: absolute; inset: 7px; border-radius: 50%; background: #11161d; }
      .tut-route-ring strong { position: relative; z-index: 1; font-size: 12px; }
      .tut-library-controls { display: grid; grid-template-columns: minmax(260px, 1.4fr) repeat(3, minmax(150px, 0.6fr)); gap: 10px; }
      .tut-home-search { height: 36px; padding: 8px 12px; }
      .tut-filter-select { height: 36px; border: 1px solid #30363d; background: #161b22; color: #e6edf3; border-radius: 8px; padding: 0 10px; outline: none; }
      .tut-filter-select:focus { border-color: #3fb950; }
      .tut-empty-results { border: 1px dashed #30363d; border-radius: 12px; padding: 18px; color: #8b949e; background: #0d1117; }

      @media (max-width: 1100px) {
        .tut-context-grid, .tut-case-grid, .tut-checklist-grid, .tut-sprint-grid { grid-template-columns: 1fr; }
        .tut-library-controls { grid-template-columns: 1fr 1fr; }
      }

      @media (max-width: 900px) {
        .tut-hub-hero { grid-template-columns: 1fr; }
        .tut-continue-grid { grid-template-columns: 1fr; }
        .tut-hub-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        .tut-workbench-layout { flex-direction: column; }
        .tut-workbench-nav { width: 100% !important; max-width: none; min-width: 0; border-right: none; border-bottom: 1px solid #21262d; }
        .tut-workbench-divider { display: none; }
        .tut-workbench-toolbar { position: static; }
      }

      @media (max-width: 640px) {
        .tut-quick-actions { grid-template-columns: 1fr; }
        .tut-side-status-filters { grid-template-columns: 1fr; }
        .tut-hub-view { padding: 18px 16px 30px; }
        .tut-hub-stats { grid-template-columns: 1fr; }
        .tut-library-controls { grid-template-columns: 1fr; }
        .tut-skeleton-grid { grid-template-columns: 1fr; }
        .tut-workbench-content { padding: 14px 14px 30px; }
        .tut-workbench-toolbar { padding: 12px 14px; }
        .tut-workbench-toolbar-left, .tut-workbench-toolbar-right { width: 100%; }
        .tut-action-btn, .tut-nav-btn, .tut-complete-btn { width: 100%; justify-content: center; }
      }
    `;
    document.head.appendChild(style);
  }

  /* ═══════════════════════════════════════════════════════════════════════
     PUBLIC API
     ═══════════════════════════════════════════════════════════════════════ */
    _loadTutorialState();

  return {
    CHAPTERS,
    PARTS,
    renderSidebar,
    openTutorialHome,
    openTutorial,
  };

})();
