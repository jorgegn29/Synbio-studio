/**
 * llm-integration.js — Real LLM API integration for SynBio Studio
 * Connects to OpenAI (GPT-4/3.5) and Anthropic (Claude) APIs
 * Uses window.synbio.fetchUrl() to route through Electron's net module
 */
'use strict';

window.LLMIntegration = (function () {

  // ── Configuration ──────────────────────────────────────────────────
  const CONFIG_KEY = 'synbio-llm-config';
  const LOCAL_AI_DEFAULT_ENDPOINT = 'http://127.0.0.1:8765';

  function defaultConfig() {
    return {
      provider: 'openai',
      apiKey: '',
      model: '',
      endpoint: LOCAL_AI_DEFAULT_ENDPOINT,
    };
  }

  function loadConfig() {
    try {
      const raw = localStorage.getItem(CONFIG_KEY);
      return raw ? { ...defaultConfig(), ...JSON.parse(raw) } : defaultConfig();
    } catch { return defaultConfig(); }
  }

  function saveConfig(cfg) {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg));
  }

  function isConfigured() {
    const cfg = loadConfig();
    if (cfg.provider === 'synbio-local') return !!String(cfg.endpoint || '').trim();
    return !!(cfg.apiKey && cfg.apiKey.length > 10);
  }

  function getLiveEditorContext() {
    const appState = window._synbioState || {};
    const editor = appState.editor;
    const model = editor?.getModel?.();
    const content = model?.getValue?.() || '';
    const selection = editor?.getSelection?.();
    let selectedText = '';
    if (selection && model && !selection.isEmpty?.()) {
      selectedText = model.getValueInRange(selection);
    }
    const cursor = editor?.getPosition?.();
    return {
      fileName: appState.activeFile?.name || 'draft.bio',
      filePath: appState.activeFile?.path || '',
      language: appState.activeFile?.name ? String(appState.activeFile.name).split('.').pop().toLowerCase() : 'bioscript',
      cursorLine: cursor?.lineNumber || 1,
      selectedText,
      content,
    };
  }

  function buildContextualUserMessage(userMessage) {
    const context = getLiveEditorContext();
    if (!context.content.trim()) return userMessage;
    const selectedBlock = context.selectedText.trim()
      ? `\n[Selected BioScript]\n${context.selectedText.trim()}\n[/Selected BioScript]`
      : '';
    const clipped = context.content.length > 5000 ? `${context.content.slice(0, 5000)}\n...` : context.content;
    return [
      userMessage,
      '',
      `[Active File] ${context.fileName}`,
      `[Cursor] line ${context.cursorLine}`,
      selectedBlock,
      '[Current BioScript Buffer]',
      clipped,
      '[/Current BioScript Buffer]'
    ].filter(Boolean).join('\n');
  }

  function stripMarkdownFences(text) {
    let clean = String(text || '').trim();
    clean = clean.replace(/^```[A-Za-z0-9_-]*\s*/u, '');
    clean = clean.replace(/```$/u, '');
    return clean.trim();
  }

  function normalizeInlineCompletion(rawText, request = {}) {
    let text = stripMarkdownFences(rawText)
      .replace(/^Modo:.*$/gmi, '')
      .replace(/^(Respuesta|Response|Completion|Suggestion|Sugerencia)\s*:\s*/i, '')
      .trim();

    if (!text) return '';

    const prefixTail = String(request.prefix || '').slice(-200);
    if (prefixTail) {
      for (let size = Math.min(prefixTail.length, text.length); size > 0; size -= 1) {
        if (prefixTail.endsWith(text.slice(0, size))) {
          text = text.slice(size);
          break;
        }
      }
    }

    const suffixHead = String(request.suffix || '').slice(0, 200);
    if (suffixHead) {
      for (let size = Math.min(suffixHead.length, text.length); size > 0; size -= 1) {
        if (suffixHead.startsWith(text.slice(-size))) {
          text = text.slice(0, -size);
          break;
        }
      }
    }

    const maxLines = Math.max(1, Number(request.maxLines) || 6);
    const maxChars = Math.max(40, Number(request.maxChars) || 240);
    text = text.split(/\r?\n/).slice(0, maxLines).join('\n');
    if (text.length > maxChars) text = text.slice(0, maxChars);

    text = text.replace(/^\s*[-*]\s+/u, '').trimEnd();

    if (!text.trim()) return '';
    if (/^(no puedo|no tengo suficiente contexto|here is|aqui tienes|explicaci[oó]n)/i.test(text) && !/[{}();:=]/.test(text)) {
      return '';
    }

    return text;
  }


  // ── System Prompt ──────────────────────────────────────────────────
  const SYSTEM_PROMPT = `You are SynBio Copilot, an expert AI assistant for synthetic biology and genetic engineering.

Your expertise includes:
- Genetic circuit design (promoters, RBS, terminators, regulatory elements)
- DNA/RNA/Protein sequence analysis and optimization
- Cloning strategies (Gibson Assembly, Golden Gate, restriction/ligation, SLIC, InFusion)
- CRISPR-Cas9/Cas12a guide RNA design and off-target analysis
- Codon optimization for various organisms (E. coli, yeast, CHO, human)
- Metabolic pathway engineering and Flux Balance Analysis
- Biosafety and biosecurity (BSL levels, dual-use concerns, export compliance)
- Stochastic and deterministic modeling (Gillespie SSA, ODE systems)
- Protein expression optimization (folding, solubility, purification)
- BioScript language and SynBio-LLVM compiler

Guidelines:
- Respond in the same language the user writes in (Spanish or English)
- Be specific with part numbers (BBa_ prefix for iGEM Registry)
- Provide BioScript code examples when relevant
- Include safety considerations when discussing pathogenic organisms
- Reference real literature and databases (NCBI, UniProt, iGEM, Addgene)
- When suggesting constructs, include all genetic elements needed
- Format code with \`\`\` blocks and use markdown for structure`;


  // ── Knowledge Base for Offline Fallback ────────────────────────────
  const KNOWLEDGE_BASE = {
    // Keywords → detailed answers for offline mode
    'promotor|promoter|expresión alta|high expression': {
      title: 'Promotores para alta expresión en E. coli',
      answer: `**Promotores recomendados para alta expresión en E. coli:**

1. **pT7** (T7 RNAP) — máxima expresión, requiere cepa BL21(DE3), inducible con IPTG
   - Secuencia: \`TAATACGACTCACTATAGGG\`
   - Uso: Producción de proteínas recombinantes

2. **BBa_J23100** — constitutivo fuerte, Anderson collection (RPU = 1.0)
   - Secuencia: \`TTGACGGCTAGCTCAGTCCTAGGTACAGTGCTAGC\`
   - Uso: Expresión constitutiva máxima

3. **BBa_J23119** — constitutivo fuerte, nivel similar a J23100
   - Secuencia: \`TTGACAGCTAGCTCAGTCCTAGGTATAATGCTAGC\`

4. **Ptrc** — inducible con IPTG, regulación intermedia
   - Uso: Expresión regulable, bueno para proteínas tóxicas

5. **pBAD** — inducible con arabinosa, ON/OFF limpio
   - Ventaja: Regulación todo-o-nada, ideal para proteínas difíciles

💡 **Tip:** Para proteínas tóxicas, usa pBAD con cepa arabinosa-negativa (MG1655).
Para escalar producción, empieza con Ptrc y optimiza con titulación de IPTG.`
    },

    'optimizar expresión|optimize expression|chaperone|solubili': {
      title: 'Optimización de expresión proteica',
      answer: `**Estrategias para optimizar expresión de proteínas:**

1. **Codones:** Optimiza la adaptación del CDS para tu organismo host
  - Prioriza adaptación global al host y estabilidad del CDS, no solo frecuencia por codón
  - Usa nuestro Codon Optimizer con CodonBERT y fine-tuning por organismo objetivo

2. **RBS:** Ajusta la fuerza de traducción
   - BBa_B0034 (fuerte) — TIR ~5000 au
   - BBa_B0032 (medio) — TIR ~600 au
   - Usa el calculador de RBS del Salis Lab

3. **Temperatura de inducción:**
   - 37°C: Máxima producción, posible inclusión bodies
   - 25-30°C: Mejor folding, más soluble
   - 16-18°C: Excelente para proteínas difíciles (overnight)

4. **Chaperones moleculares:**
   - GroEL/ES: Proteínas con folding complejo
   - DnaK/DnaJ/GrpE: Prevención de agregación
   - Trigger Factor: Co-expresión con pTf16

5. **Fusiones de solubilidad:**
   - MBP (maltose-binding protein): Mejor solubilizador
   - SUMO: Fácil remoción, mejora folding
   - Thioredoxin (Trx): Para proteínas con disulfuros`
    },

    'represilador|repressilator|oscilador|oscillat': {
      title: 'Diseño del Represilador',
      answer: `**Represilador (Elowitz & Leibler, Nature 2000):**

Oscilador genético con tres represores en cascada circular:

\`\`\`
circuit repressilator {
  gene lacI { promoter: Ptet,  rbs: B0034, cds: lacI, terminator: B0015 }
  gene tetR { promoter: Plac,  rbs: B0034, cds: tetR, terminator: B0015 }
  gene cI   { promoter: PlacI, rbs: B0034, cds: cI,   terminator: B0015 }
  
  // Topología de represión circular:
  // lacI ⊣ Plac → tetR ⊣ Ptet → cI ⊣ PlacI → lacI
  
  reporter gfp { promoter: Ptet, rbs: B0034, cds: gfp, terminator: B0015 }
}
\`\`\`

**Parámetros típicos:**
- Período de oscilación: ~150 min (E. coli, 37°C)
- Requiere ajuste fino de fuerzas de represores
- Amplitud depende de cooperatividad (Hill coefficient n ≈ 2-3)

**Partes iGEM:**
- BBa_C0012 (lacI), BBa_C0040 (tetR), BBa_C0051 (cI)
- BBa_R0010 (Plac), BBa_R0040 (Ptet), BBa_R0051 (PlacI)`
    },

    'toggle switch|interruptor|biestable|bistab': {
      title: 'Toggle Switch Genético',
      answer: `**Toggle Switch (Gardner et al., Nature 2000):**

Biestable genético con dos estados estables:

\`\`\`
circuit toggle_switch {
  gene repA { promoter: Ptet,  rbs: B0034, cds: lacI, terminator: B0015 }
  gene repB { promoter: Plac,  rbs: B0034, cds: tetR, terminator: B0015 }
  
  // Estado A: lacI activo (añadir aTc para switch a Estado B)
  // Estado B: tetR activo (añadir IPTG para switch a Estado A)
  
  reporter { promoter: Plac, rbs: B0034, cds: gfp, terminator: B0015 }
}
\`\`\`

**Switches:**
- IPTG → Estado A (GFP OFF)
- aTc → Estado B (GFP ON)

**Condiciones para biestabilidad:**
- Cooperatividad de represores (n > 1)
- Tasas de degradación balanceadas
- Sin fuga (leakiness) excesiva`
    },

    'gibson|assembly|clon': {
      title: 'Gibson Assembly vs Golden Gate',
      answer: `**Comparación de métodos de clonación:**

| Aspecto | Gibson Assembly | Golden Gate | Restriction/Ligation |
|---------|----------------|-------------|---------------------|
| Enzimas | T5 exo + Phusion + Taq ligase | BsaI + T4 ligase | RE + T4 ligase |
| Fragmentos | 2-6 óptimo | 2-20+ | 2-3 |
| Scarless | ✅ Sí | 4bp scar | Depende |
| Costo | Medio | Bajo | Bajo |
| Eficiencia | 90%+ (2-4 frags) | 95%+ (modular) | 80%+ |
| Tiempo rxn | 1h @ 50°C | Cycling 37°C/16°C | 1-16h @ RT/16°C |
| Diseño primers | 20bp overlap + binding | BsaI sites | Sitios RE naturales |

**Recomendaciones:**
- **<4 fragmentos:** Gibson Assembly (simple, scarless)
- **>4 fragmentos / modular:** Golden Gate (MoClo, CIDAR)
- **Simple insert:** Restriction/Ligation (EcoRI/HindIII)
- **Mutagénesis:** SLIC o QuikChange`
    },

    'bioseguridad|biosafety|bsl|containment': {
      title: 'Bioseguridad y Niveles BSL',
      answer: `**Niveles de Bioseguridad (BSL):**

**BSL-1:** Organismos NO patogénicos
- E. coli K-12, B. subtilis 168, S. cerevisiae
- Bata + guantes + gafas
- Autoclave de residuos

**BSL-2:** Patógenos de riesgo moderado
- S. aureus, Salmonella, VIH (cultivos)
- Cabina de seguridad biológica (BSC) Clase II
- Protocolo de derrames

**BSL-3:** Agentes potencialmente letales
- M. tuberculosis, SARS-CoV-2
- Acceso controlado, presión negativa
- Equipos de protección respiratoria

**Para biología sintética (BSL-1):**
- ✅ Usar cepas K-12 (DH5α, Top10, BL21)
- ✅ Kill switch en organismos modificados
- ✅ Evaluación IBC antes de experimentos
- ⚠️ Genes de virulencia → BSL-2 mínimo
- ❌ Selección negativa de toxinas`
    },

    'crispr|cas9|guía|guide rna|grna': {
      title: 'Diseño de gRNA CRISPR',
      answer: `**Diseño de guías CRISPR-Cas9:**

**Reglas de diseño:**
1. **PAM:** NGG para SpCas9 (3' del target)
2. **Longitud guía:** 20 nt (óptimo)
3. **GC%:** 40-70% (ideal 50-60%)
4. **Evitar:** Runs de 4+ T (terminador Pol III)
5. **Off-targets:** Verificar con Cas-OFFinder

**Scoring (basado en Doench 2016):**
- Posición 20 (N20): G preferido
- Posiciones 17-20: GC alto beneficioso
- Evitar poly-T en posiciones 1-4

**Herramientas complementarias:**
- CRISPOR (crispor.tefor.net)
- Benchling CRISPR tool
- CRISPRscan

**En SynBio Studio:**
Usa el CRISPR Designer con tu secuencia target para encontrar
todos los sitios PAM y sus guías asociadas con scoring.`
    },
  };


  // ── API Calls ──────────────────────────────────────────────────────

  /**
   * Send a message to OpenAI's Chat Completions API
   */
  async function callOpenAI(messages, cfg) {
    const model = cfg.model || 'gpt-4o-mini';
    const body = JSON.stringify({
      model,
      messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
      max_tokens: 1500,
      temperature: 0.7,
    });

    const response = await window.synbio.fetchUrl('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${cfg.apiKey}`,
      },
      body,
    });

    const data = JSON.parse(response);
    if (data.error) throw new Error(data.error.message || 'OpenAI API error');
    return data.choices?.[0]?.message?.content || 'Sin respuesta.';
  }

  /**
   * Send a message to Anthropic's Messages API
   */
  async function callAnthropic(messages, cfg) {
    const model = cfg.model || 'claude-sonnet-4-20250514';
    const body = JSON.stringify({
      model,
      system: SYSTEM_PROMPT,
      messages: messages.map(m => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content,
      })),
      max_tokens: 1500,
    });

    const response = await window.synbio.fetchUrl('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cfg.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body,
    });

    const data = JSON.parse(response);
    if (data.error) throw new Error(data.error.message || 'Anthropic API error');
    return data.content?.[0]?.text || 'Sin respuesta.';
  }

  async function callSynBioLocal(messages, cfg) {
    const endpointBase = String(cfg.endpoint || LOCAL_AI_DEFAULT_ENDPOINT).replace(/\/$/, '');
    const latestUserMessage = [...messages].reverse().find(message => message.role === 'user')?.content || '';
    const response = await window.synbio.fetchUrl(`${endpointBase}/api/ai/tutor/ask`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        question: latestUserMessage,
        audience: 'intermediate',
        max_results: 4,
      }),
    });

    const data = JSON.parse(response);
    if (data.detail) {
      throw new Error(typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail));
    }

    const sources = Array.isArray(data.sources) && data.sources.length
      ? `\n\nFuentes:\n${data.sources.map(source => `- ${source.title || source.relative_path || source.url || 'Referencia'}${source.relative_path ? ` (${source.relative_path})` : ''}`).join('\n')}`
      : '';
    const related = Array.isArray(data.related_questions) && data.related_questions.length
      ? `\n\nPreguntas relacionadas:\n${data.related_questions.slice(0, 3).map(item => `- ${item.question || item}`).join('\n')}`
      : '';
    const header = data.mode ? `Modo: ${data.mode}` : 'Modo: synbio-local';
    return `${header}\n\n${data.answer || 'Sin respuesta del tutor local.'}${sources}${related}`;
  }

  async function callSynBioLocalInline(request, cfg) {
    const endpointBase = String(cfg.endpoint || LOCAL_AI_DEFAULT_ENDPOINT).replace(/\/$/, '');
    const prefix = String(request.prefix || '');
    const suffix = String(request.suffix || '');
    const prompt = [
      'Actua como un motor de completado inline tipo Copilot para BioScript.',
      'Devuelve unicamente el texto que debe insertarse en el cursor.',
      'No expliques nada. No uses markdown. No repitas el prefijo existente.',
      `Archivo: ${request.fileName || 'draft.bio'}`,
      `Cursor: linea ${request.cursorLine || 1}, columna ${request.cursorColumn || 1}`,
      `Limite aproximado: ${request.maxLines || 6} lineas y ${request.maxChars || 240} caracteres.`,
      '',
      '[Prefijo antes del cursor]',
      prefix.slice(-4000),
      '[/Prefijo antes del cursor]',
      '',
      '[Sufijo despues del cursor]',
      suffix.slice(0, 1200),
      '[/Sufijo despues del cursor]',
    ].join('\n');

    const response = await window.synbio.fetchUrl(`${endpointBase}/api/ai/tutor/ask`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        question: prompt,
        audience: 'advanced',
        max_results: 2,
      }),
    });

    const data = JSON.parse(response);
    if (data.detail) {
      throw new Error(typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail));
    }

    return normalizeInlineCompletion(data.answer || '', request);
  }

  async function inlineComplete(request = {}) {
    const cfg = loadConfig();
    if (cfg.provider !== 'synbio-local') return '';
    if (!String(cfg.endpoint || '').trim()) return '';
    return callSynBioLocalInline(request, cfg);
  }


  // ── Chat Interface ─────────────────────────────────────────────────

  /**
   * Send a chat message. Tries API first, falls back to knowledge base.
   * @param {string} userMessage
   * @param {Array<{role:string, content:string}>} history
   * @returns {Promise<string>} Assistant response
   */
  async function chat(userMessage, history = []) {
    const cfg = loadConfig();
    const contextualMessage = buildContextualUserMessage(userMessage);
    const messages = [...history, { role: 'user', content: contextualMessage }];

    // If API key configured, try real API
    if (cfg.provider === 'synbio-local' || (cfg.apiKey && cfg.apiKey.length > 10)) {
      try {
        if (cfg.provider === 'synbio-local') {
          return await callSynBioLocal(messages, cfg);
        } else if (cfg.provider === 'anthropic') {
          return await callAnthropic(messages, cfg);
        } else {
          return await callOpenAI(messages, cfg);
        }
      } catch (err) {
        console.error('LLM API error:', err);
        // Fall back to knowledge base
        return knowledgeBaseLookup(userMessage) ||
          `⚠️ Error de API: ${err.message}\n\nUsando base de conocimiento local como respaldo.`;
      }
    }

    // No API key — use knowledge base
    const kbAnswer = knowledgeBaseLookup(userMessage);
    if (kbAnswer) return kbAnswer;

    return `💡 **Modo offline** — No hay API key configurada.

Para conectar con OpenAI GPT-4 o Claude:
1. Abre **Settings** (⚙️) en la barra de actividades
2. Sección **LLM Configuration**
3. Introduce tu API key

Mientras tanto, puedo responder preguntas sobre:
• Promotores y RBS
• Gibson Assembly vs Golden Gate
• Diseño CRISPR
• Bioseguridad BSL
• Represiladores y toggle switches
• Optimización de expresión

Prueba las **preguntas rápidas** de abajo.`;
  }

  /**
   * Search knowledge base for matching answer
   */
  function knowledgeBaseLookup(query) {
    const q = query.toLowerCase();
    for (const [keywords, entry] of Object.entries(KNOWLEDGE_BASE)) {
      const parts = keywords.split('|');
      if (parts.some(kw => q.includes(kw))) {
        return entry.answer;
      }
    }
    return null;
  }


  // ── Settings UI ────────────────────────────────────────────────────

  /**
   * Generate HTML for LLM settings panel
   */
  function settingsHTML() {
    const cfg = loadConfig();
    return `
      <div class="tp-section">
        <h3>🤖 Configuración LLM</h3>
        <p class="tp-desc">Conecta SynBio Studio con OpenAI, Anthropic o tu propio backend local para asistencia AI contextual.</p>
        <div class="tp-field">
          <label>Proveedor</label>
          <select id="llmProvider" class="search-input">
            <option value="openai" ${cfg.provider === 'openai' ? 'selected' : ''}>OpenAI (GPT-4o / GPT-4o-mini)</option>
            <option value="anthropic" ${cfg.provider === 'anthropic' ? 'selected' : ''}>Anthropic (Claude Sonnet / Opus)</option>
            <option value="synbio-local" ${cfg.provider === 'synbio-local' ? 'selected' : ''}>SynBio Local (tu IA / Python engine)</option>
          </select>
        </div>
        <div class="tp-field">
          <label>API Key</label>
          <input type="password" id="llmApiKey" class="search-input"
            placeholder="${cfg.provider === 'anthropic' ? 'sk-ant-...' : cfg.provider === 'synbio-local' ? 'No requerida para local' : 'sk-...'}" 
            value="${cfg.apiKey ? '••••••••' + cfg.apiKey.slice(-4) : ''}">
          <small style="color:#8b949e;">Para SynBio Local no hace falta API key. Para proveedores remotos, la clave se almacena localmente.</small>
        </div>
        <div class="tp-field">
          <label>Endpoint local</label>
          <input type="text" id="llmEndpoint" class="search-input" placeholder="http://127.0.0.1:8765" value="${cfg.endpoint || LOCAL_AI_DEFAULT_ENDPOINT}">
          <small style="color:#8b949e;">Solo se usa con SynBio Local. Debe exponer un endpoint compatible en /api/ai/tutor/ask o el que adaptes despues.</small>
        </div>
        <div class="tp-field">
          <label>Modelo</label>
          <select id="llmModel" class="search-input">
            ${cfg.provider === 'anthropic' ? `
              <option value="claude-sonnet-4-20250514" ${cfg.model === 'claude-sonnet-4-20250514' ? 'selected' : ''}>Claude Sonnet 4</option>
              <option value="claude-3-5-sonnet-20241022" ${cfg.model === 'claude-3-5-sonnet-20241022' ? 'selected' : ''}>Claude 3.5 Sonnet</option>
              <option value="claude-3-haiku-20240307" ${cfg.model === 'claude-3-haiku-20240307' ? 'selected' : ''}>Claude 3 Haiku (rápido)</option>
            ` : cfg.provider === 'synbio-local' ? `
              <option value="synbio-tutor-local" ${cfg.model === 'synbio-tutor-local' ? 'selected' : ''}>SynBio Tutor Local</option>
              <option value="custom-local" ${cfg.model === 'custom-local' ? 'selected' : ''}>Custom Local Adapter</option>
            ` : `
              <option value="gpt-4o-mini" ${cfg.model === 'gpt-4o-mini' ? 'selected' : ''}>GPT-4o Mini (recomendado)</option>
              <option value="gpt-4o" ${cfg.model === 'gpt-4o' ? 'selected' : ''}>GPT-4o</option>
              <option value="gpt-4-turbo" ${cfg.model === 'gpt-4-turbo' ? 'selected' : ''}>GPT-4 Turbo</option>
              <option value="gpt-3.5-turbo" ${cfg.model === 'gpt-3.5-turbo' ? 'selected' : ''}>GPT-3.5 Turbo (económico)</option>
            `}
          </select>
        </div>
        <div class="tp-actions">
          <button class="tp-btn tp-btn-primary" id="llmSave">💾 Guardar</button>
          <button class="tp-btn" id="llmTest">🔗 Probar Conexión</button>
          <button class="tp-btn" id="llmClear">🗑️ Borrar Key</button>
        </div>
        <div id="llmStatus" style="margin-top:8px;"></div>
      </div>
    `;
  }

  /**
   * Wire up settings panel event handlers
   */
  function initSettingsHandlers() {
    const providerEl = document.getElementById('llmProvider');
    const modelEl = document.getElementById('llmModel');
    const keyEl = document.getElementById('llmApiKey');
    const endpointEl = document.getElementById('llmEndpoint');

    // Update model options when provider changes
    if (providerEl) {
      providerEl.addEventListener('change', () => {
        const p = providerEl.value;
        if (p === 'anthropic') {
          modelEl.innerHTML = `
            <option value="claude-sonnet-4-20250514">Claude Sonnet 4</option>
            <option value="claude-3-5-sonnet-20241022">Claude 3.5 Sonnet</option>
            <option value="claude-3-haiku-20240307">Claude 3 Haiku (rápido)</option>
          `;
          keyEl.placeholder = 'sk-ant-...';
        } else if (p === 'synbio-local') {
          modelEl.innerHTML = `
            <option value="synbio-tutor-local">SynBio Tutor Local</option>
            <option value="custom-local">Custom Local Adapter</option>
          `;
          keyEl.placeholder = 'No requerida para local';
        } else {
          modelEl.innerHTML = `
            <option value="gpt-4o-mini">GPT-4o Mini (recomendado)</option>
            <option value="gpt-4o">GPT-4o</option>
            <option value="gpt-4-turbo">GPT-4 Turbo</option>
            <option value="gpt-3.5-turbo">GPT-3.5 Turbo (económico)</option>
          `;
          keyEl.placeholder = 'sk-...';
        }
      });
    }

    // Save
    document.getElementById('llmSave')?.addEventListener('click', () => {
      const key = keyEl.value;
      const realKey = key.startsWith('••') ? loadConfig().apiKey : key;
      saveConfig({
        provider: providerEl.value,
        apiKey: realKey,
        model: modelEl.value,
        endpoint: endpointEl?.value?.trim() || LOCAL_AI_DEFAULT_ENDPOINT,
      });
      document.getElementById('llmStatus').innerHTML =
        '<span style="color:#3fb950;">✅ Configuración guardada</span>';
    });

    // Test connection
    document.getElementById('llmTest')?.addEventListener('click', async () => {
      const status = document.getElementById('llmStatus');
      status.innerHTML = '<span style="color:#d29922;">🔄 Probando conexión...</span>';
      try {
        const response = await chat('Responde solo con "Conexión exitosa" en una línea.');
        if (response.includes('Error') || response.includes('offline')) {
          status.innerHTML = `<span style="color:#f85149;">❌ ${response.substring(0, 100)}</span>`;
        } else {
          status.innerHTML = `<span style="color:#3fb950;">✅ Conexión exitosa — ${loadConfig().provider} ${loadConfig().model || ''}</span>`;
        }
      } catch (err) {
        status.innerHTML = `<span style="color:#f85149;">❌ Error: ${err.message}</span>`;
      }
    });

    // Clear
    document.getElementById('llmClear')?.addEventListener('click', () => {
      saveConfig({ ...defaultConfig(), provider: 'openai', apiKey: '', model: '' });
      keyEl.value = '';
      if (endpointEl) endpointEl.value = LOCAL_AI_DEFAULT_ENDPOINT;
      document.getElementById('llmStatus').innerHTML =
        '<span style="color:#8b949e;">🗑️ API key eliminada</span>';
    });
  }


  // ── Public API ─────────────────────────────────────────────────────
  return {
    chat,
    inlineComplete,
    isConfigured,
    loadConfig,
    saveConfig,
    settingsHTML,
    initSettingsHandlers,
    SYSTEM_PROMPT,
    KNOWLEDGE_BASE,
  };

})();
