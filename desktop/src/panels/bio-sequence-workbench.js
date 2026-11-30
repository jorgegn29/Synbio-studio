/* ══════════════════════════════════════════════════════════════════════════════
 *  BioSequenceWorkbench — Sequence Intelligence Lab (Vanguard Edition)
 *  SynBio Studio · Integrated in the Biological Outline panel
 *
 *  A research-grade, fully-local sequence workbench for synthetic biologists,
 *  scientists and researchers. No network, no services — every algorithm runs
 *  in the browser on top of the RealAlgorithms engine that already ships with
 *  the Studio, plus a set of additional, peer-reviewed heuristics implemented
 *  here for advanced analyses.
 *
 *  Sections (tabs):
 *    · Overview      → Multi-metric dashboard · dinucleotide table · GC slide · GC-skew
 *    · ORFs          → 6-frame ORF scan with strand, frame, translation, export
 *    · Translate     → 6-frame translation and back-translation (E. coli codons)
 *    · Enzymes       → 200+ REBASE-style enzyme panel, fragment ladder, uniqueness map
 *    · Primers       → Tm-matched primer design + hairpin/self-dimer + primer-dimer QC
 *    · CRISPR        → SpCas9 / SaCas9 / Cas12a guide finder · Doench/Moreno-Mateos score
 *    · Assembly      → Gibson overlap designer · Golden Gate overhang set generator
 *    · Alignment     → Needleman-Wunsch pairwise alignment vs. reference
 *    · Protein       → MW · pI · GRAVY · ε280 · Kyte-Doolittle hydropathy plot · Chou-Fasman
 *    · Codon         → CAI per organism · codon-usage heatmap · rare-codon clusters
 *    · Biosafety     → Local pathogen & engineering-signature scan (FOI / BSL)
 *    · Export        → FASTA · GenBank-lite · JSON report · clipboard · .bio snippet
 * ══════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const RA = () => window.RealAlgorithms || null;

  /* ─── Complete genetic code (standard NCBI table 1) ─────────────────────── */
  const CODE_STD = {
    TTT:'F',TTC:'F',TTA:'L',TTG:'L', CTT:'L',CTC:'L',CTA:'L',CTG:'L',
    ATT:'I',ATC:'I',ATA:'I',ATG:'M', GTT:'V',GTC:'V',GTA:'V',GTG:'V',
    TCT:'S',TCC:'S',TCA:'S',TCG:'S', CCT:'P',CCC:'P',CCA:'P',CCG:'P',
    ACT:'T',ACC:'T',ACA:'T',ACG:'T', GCT:'A',GCC:'A',GCA:'A',GCG:'A',
    TAT:'Y',TAC:'Y',TAA:'*',TAG:'*', CAT:'H',CAC:'H',CAA:'Q',CAG:'Q',
    AAT:'N',AAC:'N',AAA:'K',AAG:'K', GAT:'D',GAC:'D',GAA:'E',GAG:'E',
    TGT:'C',TGC:'C',TGA:'*',TGG:'W', CGT:'R',CGC:'R',CGA:'R',CGG:'R',
    AGT:'S',AGC:'S',AGA:'R',AGG:'R', GGT:'G',GGC:'G',GGA:'G',GGG:'G',
  };
  // Inverse amino-acid → codon group
  const AA_TO_CODONS = (() => {
    const m = {}; for (const c in CODE_STD) { const aa = CODE_STD[c]; (m[aa] = m[aa] || []).push(c); } return m;
  })();

  /* ─── State ─────────────────────────────────────────────────────────────── */
  const S = {
    rawInput: '',
    sequence: '',
    alphabet: 'empty',            // 'dna' | 'protein' | 'empty'
    fastaHeader: '',
    activeSection: 'overview',
    // advanced controls
    orfMin: 75,
    primerTm: 60,
    primerLenMin: 18, primerLenMax: 30,
    enzymePreset: 'common',
    enzymeOnlyUnique: false,
    cdsOrganism: 'E. coli K-12',
    crisprSystem: 'SpCas9',       // SpCas9 (NGG) · SaCas9 (NNGRRT) · Cas12a (TTTV)
    crisprStrand: 'both',
    gibsonOverlap: 40,
    gibsonTargetTm: 62,
    alignRef: '',
    // external refs
    editor: null, monaco: null, host: null,
  };

  /* ─── Enzyme panels (extends RealAlgorithms database) ───────────────────── */
  const PRESETS = {
    common:     ['EcoRI','BamHI','HindIII','NotI','XbaI','SpeI','PstI','SalI','XhoI','NheI','KpnI','SacI','SphI','NcoI','NdeI','BglII','MluI','AflII','AvrII'],
    goldenGate: ['BsaI','BbsI','BsmBI','SapI'],
    blunt:      ['EcoRV','SmaI','ScaI','StuI','DraI','PvuII','SwaI'],
    eightCutter:['NotI','AscI','FseI','PacI','SwaI','SbfI'],
    moClo:      ['BsaI','BpiI','BbsI'],
    all:        null,
  };

  /* ─── CRISPR PAM definitions ────────────────────────────────────────────── */
  const CRISPR_SYSTEMS = {
    SpCas9:  { pam: 'NGG',     pamLen: 3, protoLen: 20, cutOffset: -3,  direction: '3prime', score: 'doench' },
    SaCas9:  { pam: 'NNGRRT',  pamLen: 6, protoLen: 21, cutOffset: -3,  direction: '3prime', score: 'simple' },
    Cas12a:  { pam: 'TTTV',    pamLen: 4, protoLen: 23, cutOffset: 18,  direction: '5prime', score: 'simple' },
  };
  const IUPAC_RE = { A:'A', C:'C', G:'G', T:'T', U:'T',
    R:'[AG]', Y:'[CT]', S:'[GC]', W:'[AT]', K:'[GT]', M:'[AC]',
    B:'[CGT]', D:'[AGT]', H:'[ACT]', V:'[ACG]', N:'[ACGT]' };
  function iupacToRegex(s) { return new RegExp(s.split('').map(c => IUPAC_RE[c] || c).join(''), 'g'); }

  function closestElement(node, selector) {
    let cur = node;
    while (cur) {
      if (cur.matches && cur.matches(selector)) return cur;
      cur = cur.parentElement || cur.parentNode;
    }
    return null;
  }

  function currentHost() {
    if (S.host && S.host.isConnected) return S.host;
    const host = document.getElementById('boWorkbenchHost') || document.querySelector('.bo-workbench-host');
    if (host) S.host = host;
    return host || null;
  }

  function syncControlState(target) {
    if (!target || !target.id) return false;
    switch (target.id) {
      case 'bswbOrfMin':
        S.orfMin = Math.max(30, parseInt(target.value, 10) || 75);
        return true;
      case 'bswbTmTarget':
        S.primerTm = Math.max(45, Math.min(75, parseInt(target.value, 10) || 60));
        return true;
      case 'bswbLenMin':
        S.primerLenMin = Math.max(14, Math.min(40, parseInt(target.value, 10) || 18));
        return true;
      case 'bswbLenMax':
        S.primerLenMax = Math.max(14, Math.min(40, parseInt(target.value, 10) || 30));
        return true;
      case 'bswbGibOv':
        S.gibsonOverlap = Math.max(15, Math.min(60, parseInt(target.value, 10) || 40));
        return true;
      case 'bswbGibTm':
        S.gibsonTargetTm = Math.max(50, Math.min(75, parseInt(target.value, 10) || 62));
        return true;
      case 'bswbEnzPreset':
        S.enzymePreset = target.value;
        return true;
      case 'bswbOrgSel':
        S.cdsOrganism = target.value;
        return true;
      case 'bswbCrisprSys':
        S.crisprSystem = target.value;
        return true;
      case 'bswbCrisprStrand':
        S.crisprStrand = target.value;
        return true;
      case 'bswbEnzUniq':
        S.enzymeOnlyUnique = !!target.checked;
        return true;
      default:
        return false;
    }
  }

  function safePaint(fn, label) {
    try {
      fn();
    } catch (error) {
      console.error(`[Workbench] ${label} failed:`, error);
    }
  }

  /* ─── Mount ─────────────────────────────────────────────────────────────── */
  function mount(container, options) {
    if (!container) return;
    options = options || {};
    injectStyles();
    installGlobalDelegation();        // <── document-level, only once
    S.host = container;
    if (options.editor) S.editor = options.editor;
    if (options.monaco) S.monaco = options.monaco;
    if (typeof options.initialSequence === 'string' && options.initialSequence.trim()) ingest(options.initialSequence);
    render();
  }

  /* ─── Global delegation (installed once on document) ───────────────────── */
  let _globalBound = false;
  function installGlobalDelegation() {
    if (_globalBound) return;
    _globalBound = true;
    document.addEventListener('click', (ev) => {
      const root = closestElement(ev.target, '.bswb-root');
      if (!root) return;
      const sec = closestElement(ev.target, '[data-section]');
      if (sec && root.contains(sec)) {
        ev.preventDefault();
        S.activeSection = sec.dataset.section;
        render();
        return;
      }
      const act = closestElement(ev.target, '[data-action]');
      if (act && root.contains(act)) {
        ev.preventDefault();
        try { handleAction(act.dataset.action, act, ev); }
        catch (e) { console.error('[Workbench] action error:', e); toast('Error: ' + (e.message || e), 'bad'); }
      }
    }, true);  // capture = true, nothing can stop it

    document.addEventListener('change', (ev) => {
      const t = ev.target;
      if (!t || !t.id) return;
      const root = closestElement(t, '.bswb-root');
      if (!root) return;
      if (t.id === 'bswbFile') {
        onFile(ev);
        return;
      }
      if (syncControlState(t)) render();
    }, true);

    document.addEventListener('input', (ev) => {
      const t = ev.target;
      if (!t || !t.id) return;
      if (!closestElement(t, '.bswb-root')) return;
      if (t.id === 'bswbInput')    S.rawInput = t.value;
      if (t.id === 'bswbAlignRef') S.alignRef = t.value;
    }, true);

    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && ev.ctrlKey && ev.target && ev.target.id === 'bswbInput') {
        ev.preventDefault();
        if (S.host) {
          const ta = S.host.querySelector('#bswbInput');
          if (ta) { ingest(ta.value); S.activeSection = 'overview'; render(); toast('Secuencia analizada'); }
        }
      }
    }, true);
  }
  function setSequence(seq) { ingest(seq || ''); render(); }
  function getSequence() { return S.sequence; }

  /* ─── Ingestion (FASTA-aware + alphabet auto-detection) ─────────────────── */
  function ingest(raw) {
    S.rawInput = String(raw || '');
    let body = S.rawInput, header = '';
    const t = body.trim();
    if (t.startsWith('>')) {
      const nl = t.indexOf('\n');
      header = nl > 0 ? t.substring(1, nl).trim() : t.substring(1).trim();
      body = nl > 0 ? t.substring(nl + 1) : '';
    }
    const clean = body.replace(/[^A-Za-z]/g, '').toUpperCase();
    if (!clean) { S.sequence = ''; S.alphabet = 'empty'; S.fastaHeader = header; return; }
    const dnaLike = (clean.match(/[ACGTUN]/g) || []).length / clean.length;
    if (dnaLike >= 0.9) { S.sequence = clean.replace(/U/g, 'T'); S.alphabet = 'dna'; }
    else                { S.sequence = clean; S.alphabet = 'protein'; }
    S.fastaHeader = header;
  }

  /* ─── Render orchestrator ───────────────────────────────────────────────── */
  function render() {
    const host = currentHost();
    if (!host) return;
    S.host = host;
    host.innerHTML = renderShell();
    bindEvents();
    // Post-mount paint for canvases
    safePaint(paintGcSkew, 'paintGcSkew');
    safePaint(paintHydropathy, 'paintHydropathy');
    safePaint(paintCodonHeatmap, 'paintCodonHeatmap');
    safePaint(paintEnzymeMap, 'paintEnzymeMap');
    safePaint(paintTmProfile, 'paintTmProfile');
  }

  function renderShell() {
    const sec = S.activeSection;
    return `
      <div class="bswb-root">
        ${renderIntake()}
        ${renderMetaBar()}
        ${renderSectionTabs()}
        <div class="bswb-body">
          ${sec==='overview'  ? renderOverview()   : ''}
          ${sec==='orfs'      ? renderORFs()       : ''}
          ${sec==='translate' ? renderTranslate()  : ''}
          ${sec==='enzymes'   ? renderEnzymes()    : ''}
          ${sec==='primers'   ? renderPrimers()    : ''}
          ${sec==='crispr'    ? renderCRISPR()     : ''}
          ${sec==='assembly'  ? renderAssembly()   : ''}
          ${sec==='alignment' ? renderAlignment()  : ''}
          ${sec==='protein'   ? renderProtein()    : ''}
          ${sec==='codon'     ? renderCodon()      : ''}
          ${sec==='biosafety' ? renderBiosafety()  : ''}
          ${sec==='export'    ? renderExport()     : ''}
        </div>
      </div>`;
  }

  /* ─── Intake ────────────────────────────────────────────────────────────── */
  function renderIntake() {
    return `
      <div class="bswb-intake">
        <div class="bswb-intake-head">
          <span class="bswb-intake-title">
            <svg viewBox="0 0 20 20" width="14" height="14" style="vertical-align:-2px">
              <path d="M4 3c0 4 6 5 6 7s-6 3-6 7" stroke="#22d3ee" stroke-width="1.5" fill="none"/>
              <path d="M16 3c0 4-6 5-6 7s6 3 6 7" stroke="#a855f7" stroke-width="1.5" fill="none"/>
            </svg>
            Sequence Workbench <span class="bswb-badge-ng">VANGUARD</span>
          </span>
          <span class="bswb-intake-sub">DNA · RNA · proteína · FASTA · multi-record</span>
        </div>
        <textarea id="bswbInput" class="bswb-input" spellcheck="false"
                  placeholder=">my_cds&#10;ATGAAAAAATTAGCTGTA...&#10;&#10;o proteína: MKKLAV..."
                  rows="4">${escHtml(S.rawInput)}</textarea>
        <div class="bswb-intake-actions">
          <button class="bswb-btn" data-action="load-editor">📄 Editor</button>
          <button class="bswb-btn" data-action="load-selection">✂ Selección</button>
          <button class="bswb-btn" data-action="load-file">📂 Archivo…</button>
          <button class="bswb-btn" data-action="sample-dna">🧬 GFP DNA</button>
          <button class="bswb-btn" data-action="sample-protein">🟠 GFP prot.</button>
          <button class="bswb-btn" data-action="sample-plasmid">⊚ pUC19</button>
          <button class="bswb-btn bswb-btn-primary" data-action="analyze">▶ Analizar</button>
          <button class="bswb-btn" data-action="clear">✕ Limpiar</button>
          <input type="file" id="bswbFile" class="bswb-file-hidden"
                 accept=".fa,.fasta,.fna,.faa,.txt,.bio,.bioscript,.gb,.genbank"/>
        </div>
      </div>`;
  }

  /* ─── Meta bar ──────────────────────────────────────────────────────────── */
  function renderMetaBar() {
    const s = S.sequence;
    if (!s) return `<div class="bswb-meta bswb-meta-empty">Pega una secuencia y pulsa <b>Analizar</b> para empezar.</div>`;
    if (S.alphabet === 'dna') {
      const gc  = RA()?.gcContent ? RA().gcContent(s).toFixed(2) : '—';
      const win = s.substring(0, Math.min(60, s.length));
      const tm  = RA()?.calculateTm ? RA().calculateTm(win).toFixed(1) : '—';
      const dg  = RA()?.calculateDeltaG ? RA().calculateDeltaG(win).toFixed(2) : '—';
      const mw  = (s.length * 650).toLocaleString();
      const cplx = shannonEntropy(s).toFixed(2);
      return `
        <div class="bswb-meta">
          <span class="bswb-mchip bswb-mchip-dna">DNA</span>
          <span class="bswb-mchip">${s.length.toLocaleString()} bp</span>
          <span class="bswb-mchip" title="Contenido GC">GC ${gc}%</span>
          <span class="bswb-mchip" title="Tm de los primeros 60 nt (Nearest-Neighbor)">Tm ${tm}°C</span>
          <span class="bswb-mchip" title="ΔG 37°C">ΔG ${dg}</span>
          <span class="bswb-mchip" title="Peso molecular aproximado (dsDNA)">${mw} Da</span>
          <span class="bswb-mchip" title="Entropía de Shannon por nucleótido (bits, máx 2.0)">H ${cplx}</span>
          ${S.fastaHeader ? `<span class="bswb-mchip bswb-mchip-name" title="${escAttr(S.fastaHeader)}">${escHtml(truncate(S.fastaHeader, 28))}</span>` : ''}
        </div>`;
    }
    const mw = RA()?.proteinMW ? RA().proteinMW(s).toLocaleString() : '—';
    const pi = RA()?.proteinPI ? RA().proteinPI(s).toFixed(2) : '—';
    return `
      <div class="bswb-meta">
        <span class="bswb-mchip bswb-mchip-prot">PROTEIN</span>
        <span class="bswb-mchip">${s.length.toLocaleString()} aa</span>
        <span class="bswb-mchip">${mw} Da</span>
        <span class="bswb-mchip">pI ${pi}</span>
        ${S.fastaHeader ? `<span class="bswb-mchip bswb-mchip-name" title="${escAttr(S.fastaHeader)}">${escHtml(truncate(S.fastaHeader, 28))}</span>` : ''}
      </div>`;
  }

  /* ─── Section tabs (adaptive by alphabet) ───────────────────────────────── */
  function renderSectionTabs() {
    const isP = S.alphabet === 'protein';
    const tabs = isP
      ? [
          ['overview','Overview','◈'],
          ['protein','Proteína','⬡'],
          ['translate','Retro-traducir','⇄'],
          ['alignment','Alineamiento','≡'],
          ['biosafety','Bioseguridad','⛨'],
          ['export','Export','⤓'],
        ]
      : [
          ['overview','Overview','◈'],
          ['orfs','ORFs','▷'],
          ['translate','Traducir','⎘'],
          ['enzymes','Enzimas','✂'],
          ['primers','Primers','↔'],
          ['crispr','CRISPR','✦'],
          ['assembly','Assembly','⊞'],
          ['alignment','Alineamiento','≡'],
          ['protein','Proteína','⬡'],
          ['codon','Codones','⚗'],
          ['biosafety','Bioseguridad','⛨'],
          ['export','Export','⤓'],
        ];
    return `<div class="bswb-tabs">
      ${tabs.map(([id,label,icon]) => `<button class="bswb-tab ${S.activeSection===id?'is-active':''}" data-section="${id}"><span class="bswb-tab-icon">${icon}</span>${label}</button>`).join('')}
    </div>`;
  }

  /* ══════════════════════════════════════════════════════════════════════════
     OVERVIEW
  ══════════════════════════════════════════════════════════════════════════ */
  function renderOverview() {
    const s = S.sequence;
    if (!s) return renderEmpty('Sin secuencia cargada.');
    if (S.alphabet === 'protein') {
      const stats = proteinStats(s);
      return `
        <div class="bswb-grid">
          ${metric('Longitud', stats.length + ' aa')}
          ${metric('MW', stats.mw.toLocaleString() + ' Da')}
          ${metric('pI', stats.pi.toFixed(2))}
          ${metric('GRAVY', stats.gravy.toFixed(3))}
          ${metric('ε280 red', stats.ext280_red.toLocaleString())}
          ${metric('ε280 oxid', stats.ext280_ox.toLocaleString())}
          ${metric('Carga @pH7', stats.charge7.toFixed(1))}
          ${metric('Instab.', stats.instability.toFixed(1))}
        </div>
        ${renderSeqBlock(s, 60, 'AA')}
      `;
    }
    const ra = RA(); if (!ra?.analyzeSequence) return renderSeqBlock(s, 60, 'NT');
    const a = ra.analyzeSequence(s);
    const gcWin = gcSlidingWindow(s, Math.max(20, Math.floor(s.length / 40)));
    const dinuc = dinucTable(s);
    const skewTotal = cumulativeGCSkew(s);
    const oriGuess = skewTotal.minIdx;
    const terGuess = skewTotal.maxIdx;
    return `
      <div class="bswb-grid">
        ${metric('Longitud', a.length.toLocaleString() + ' bp')}
        ${metric('GC%', a.gc.toFixed(2) + '%')}
        ${metric('AT%', a.at.toFixed(2) + '%')}
        ${metric('A', a.counts.A.toLocaleString())}
        ${metric('C', a.counts.C.toLocaleString())}
        ${metric('G', a.counts.G.toLocaleString())}
        ${metric('T', a.counts.T.toLocaleString())}
        ${metric('ORFs', a.orfs.length)}
        ${metric('Entropía', shannonEntropy(s).toFixed(2))}
        ${metric('CpG obs/esp', cpgOE(s).toFixed(3))}
      </div>

      <div class="bswb-card">
        <div class="bswb-card-title">GC% sliding window (${gcWin.window} bp)</div>
        ${renderSparkline(gcWin.values, '#22d3ee')}
      </div>

      <div class="bswb-card">
        <div class="bswb-card-title">Cumulative GC-skew — pista sobre origen (<span class="bswb-good">mín</span>) y término (<span class="bswb-warn">máx</span>)</div>
        <canvas id="bswbGcSkew" width="640" height="90" class="bswb-canvas"></canvas>
        <div class="bswb-spark-meta">Origin (mín GC-skew) ≈ pos <b>${oriGuess.toLocaleString()}</b> · Terminus (máx) ≈ pos <b>${terGuess.toLocaleString()}</b></div>
      </div>

      <div class="bswb-card">
        <div class="bswb-card-title">Frecuencia dinucleotídica (16 pares)</div>
        ${renderDinucTable(dinuc)}
      </div>

      ${a.repeats && a.repeats.length ? `
      <div class="bswb-card">
        <div class="bswb-card-title">Top repeats (≥6 bp)</div>
        <table class="bswb-table">
          <thead><tr><th>Secuencia</th><th>len</th><th>copias</th></tr></thead>
          <tbody>${a.repeats.slice(0, 10).map(r => `<tr><td class="mono">${r.sequence}</td><td>${r.length}</td><td>${r.count}</td></tr>`).join('')}</tbody>
        </table>
      </div>` : ''}

      ${renderSeqBlock(s, 60, 'NT')}
    `;
  }

  function renderDinucTable(d) {
    const bases = ['A','C','G','T'];
    let html = '<table class="bswb-table bswb-dinuc"><thead><tr><th></th>';
    for (const b of bases) html += `<th>${b}</th>`;
    html += '</tr></thead><tbody>';
    const maxV = Math.max(...Object.values(d));
    for (const r of bases) {
      html += `<tr><th>${r}</th>`;
      for (const c of bases) {
        const k = r + c; const v = d[k] || 0;
        const int = Math.min(1, v / Math.max(1, maxV));
        const bg = `rgba(34,211,238,${(0.08 + int * 0.55).toFixed(2)})`;
        html += `<td style="background:${bg}" title="${k}">${v.toLocaleString()}</td>`;
      }
      html += '</tr>';
    }
    return html + '</tbody></table>';
  }

  /* ══════════════════════════════════════════════════════════════════════════
     ORFs
  ══════════════════════════════════════════════════════════════════════════ */
  function renderORFs() {
    const s = S.sequence;
    if (!s || S.alphabet !== 'dna') return renderEmpty('Los ORFs requieren DNA.');
    const ra = RA(); if (!ra?.findORFs) return renderEmpty('Motor no disponible.');
    const fwd = ra.findORFs(s, S.orfMin).map(o => ({ ...o, strand: '+' }));
    const rc = ra.reverseComplement(s);
    const rev = ra.findORFs(rc, S.orfMin).map(o => ({
      ...o, strand: '-', start: s.length - o.end + 1, end: s.length - o.start + 1,
    }));
    const all = [...fwd, ...rev].sort((a, b) => b.length - a.length);

    return `
      <div class="bswb-row">
        <label class="bswb-lbl">Min longitud (nt)</label>
        <input id="bswbOrfMin" type="number" class="bswb-num" min="30" step="15" value="${S.orfMin}">
        <span class="bswb-row-hint">${all.length} ORF${all.length === 1 ? '' : 's'} · 6 marcos</span>
      </div>
      <div class="bswb-card">
        <div class="bswb-card-title">Mapa de ORFs por marco</div>
        ${renderFrameMap(s.length, all)}
      </div>
      ${all.length === 0 ? renderEmpty('Sin ORFs detectados.') : `
      <table class="bswb-table">
        <thead><tr><th>#</th><th>±</th><th>F</th><th>Start</th><th>End</th><th>Length</th><th>Proteína (N-term)</th><th></th></tr></thead>
        <tbody>
          ${all.slice(0, 80).map((o, i) => `
            <tr>
              <td>${i + 1}</td><td>${o.strand}</td><td>${o.frame}</td>
              <td>${o.start.toLocaleString()}</td><td>${o.end.toLocaleString()}</td>
              <td>${o.length.toLocaleString()} bp · ${Math.floor(o.length/3)-1} aa</td>
              <td class="mono bswb-trunc">${escHtml((o.protein || '').slice(0, 32))}${(o.protein||'').length>32?'…':''}</td>
              <td>
                <button class="bswb-mini" data-action="orf-use" data-protein="${escAttr(o.protein || '')}">→ Prot</button>
                <button class="bswb-mini" data-action="orf-copy" data-protein="${escAttr(o.protein || '')}">⎘</button>
              </td>
            </tr>`).join('')}
        </tbody>
      </table>`}
    `;
  }

  function renderFrameMap(total, orfs) {
    if (!total) return '';
    const H = 84, W = 640, rowH = 8;
    const rows = { '+1': 0, '+2': 1, '+3': 2, '-1': 3, '-2': 4, '-3': 5 };
    let bars = '';
    for (const o of orfs) {
      const y = 6 + rows[o.strand + o.frame] * (rowH + 4);
      const x1 = (o.start / total) * W;
      const x2 = (o.end   / total) * W;
      const w = Math.max(2, x2 - x1);
      const color = o.strand === '+' ? '#3fb950' : '#f85149';
      bars += `<rect x="${x1.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="${rowH}" fill="${color}" opacity="0.75"><title>${o.strand}${o.frame} · ${o.start}-${o.end} · ${o.length} bp</title></rect>`;
    }
    const labels = Object.keys(rows).map(k => `<text x="2" y="${6 + rows[k] * (rowH + 4) + 7}" font-size="8" fill="#8b949e">${k}</text>`).join('');
    return `<svg viewBox="0 0 ${W} ${H}" class="bswb-framemap">
      <rect x="0" y="0" width="${W}" height="${H}" fill="#010409"/>
      ${labels}${bars}
      <line x1="0" y1="${H-1}" x2="${W}" y2="${H-1}" stroke="#21262d"/>
    </svg>`;
  }

  /* ══════════════════════════════════════════════════════════════════════════
     TRANSLATE
  ══════════════════════════════════════════════════════════════════════════ */
  function renderTranslate() {
    const s = S.sequence;
    if (!s) return renderEmpty('Sin secuencia.');
    const ra = RA();
    if (S.alphabet === 'protein') {
      const dna = backTranslateCommon(s);
      return `
        <div class="bswb-row">
          <span class="bswb-row-hint">Retro-traducción con códones frecuentes en <i>E. coli</i>.</span>
          <button class="bswb-btn bswb-btn-sm" data-action="copy" data-text="${escAttr(dna)}">⎘ Copiar DNA</button>
          <button class="bswb-btn bswb-btn-sm" data-action="use-sequence" data-text="${escAttr(dna)}">↺ Usar</button>
        </div>
        ${renderSeqBlock(dna, 60, 'NT')}
      `;
    }
    if (!ra?.translateDNA) return renderEmpty('Motor no disponible.');
    const frames = {};
    for (let f = 0; f < 3; f++) frames['+' + (f+1)] = ra.translateDNA(s.substring(f));
    const rc = ra.reverseComplement(s);
    for (let f = 0; f < 3; f++) frames['-' + (f+1)] = ra.translateDNA(rc.substring(f));
    return `
      <div class="bswb-row"><span class="bswb-row-hint">Traducción en los 6 marcos · * = stop</span></div>
      ${Object.entries(frames).map(([k, p]) => `
        <div class="bswb-card">
          <div class="bswb-card-title">Frame ${k} <small>(${p.length} aa · ${(p.match(/\*/g)||[]).length} stops)</small>
            <button class="bswb-mini" data-action="copy" data-text="${escAttr(p)}">⎘</button>
            <button class="bswb-mini" data-action="use-protein" data-text="${escAttr(p)}">→ Prot</button>
          </div>
          <div class="mono bswb-protein">${colorProtein(p)}</div>
        </div>
      `).join('')}
    `;
  }

  /* ══════════════════════════════════════════════════════════════════════════
     ENZYMES — panel + uniqueness map + fragment ladder
  ══════════════════════════════════════════════════════════════════════════ */
  function renderEnzymes() {
    const s = S.sequence;
    if (!s || S.alphabet !== 'dna') return renderEmpty('Requiere DNA.');
    const ra = RA();
    if (!ra?.findRestrictionSites) return renderEmpty('Motor no disponible.');

    const enzymeList = PRESETS[S.enzymePreset];
    let hits = ra.findRestrictionSites(s, enzymeList);
    if (S.enzymeOnlyUnique) hits = hits.filter(h => h.count === 1);
    const totalEnzymes = ra.RESTRICTION_ENZYMES ? Object.keys(ra.RESTRICTION_ENZYMES).length : 0;
    const singleCutters = hits.filter(h => h.count === 1).length;
    // Fragment ladder (double digest): take two most frequent as example? We give per-enzyme ladder.

    return `
      <div class="bswb-row">
        <label class="bswb-lbl">Panel</label>
        <select id="bswbEnzPreset" class="bswb-sel">
          <option value="common" ${S.enzymePreset==='common'?'selected':''}>Clásicas (${PRESETS.common.length})</option>
          <option value="goldenGate" ${S.enzymePreset==='goldenGate'?'selected':''}>Golden Gate (${PRESETS.goldenGate.length})</option>
          <option value="blunt" ${S.enzymePreset==='blunt'?'selected':''}>Corte romo (${PRESETS.blunt.length})</option>
          <option value="eightCutter" ${S.enzymePreset==='eightCutter'?'selected':''}>8-cutters</option>
          <option value="moClo" ${S.enzymePreset==='moClo'?'selected':''}>MoClo</option>
          <option value="all" ${S.enzymePreset==='all'?'selected':''}>Todas (${totalEnzymes})</option>
        </select>
        <label class="bswb-check">
          <input type="checkbox" id="bswbEnzUniq" ${S.enzymeOnlyUnique?'checked':''}/> sólo single-cutters
        </label>
        <span class="bswb-row-hint">${hits.length} enzimas · <b>${singleCutters}</b> single-cutter${singleCutters===1?'':'s'}</span>
      </div>
      <div class="bswb-card">
        <div class="bswb-card-title">Mapa lineal de sitios</div>
        <canvas id="bswbEnzMap" width="640" height="110" class="bswb-canvas"></canvas>
      </div>
      ${hits.length === 0 ? renderEmpty('Ningún sitio encontrado.') : `
      <table class="bswb-table">
        <thead><tr><th>Enzima</th><th>Sitio</th><th>Overhang</th><th>#</th><th>Posiciones</th><th>Fragmentos (bp)</th><th></th></tr></thead>
        <tbody>
          ${hits.slice(0, 80).map(h => `
            <tr ${h.count === 1 ? 'class="bswb-row-good"' : ''}>
              <td><b>${h.enzyme}</b></td>
              <td class="mono">${h.site}</td>
              <td>${h.overhang}</td>
              <td>${h.count}</td>
              <td class="mono bswb-trunc">${h.positions.slice(0, 8).join(', ')}${h.positions.length>8?', …':''}</td>
              <td class="mono bswb-trunc">${h.fragments.slice(0, 6).join(' · ')}${h.fragments.length>6?' …':''}</td>
              <td><button class="bswb-mini" data-action="gel" data-frags="${escAttr(h.fragments.join(','))}" data-enz="${escAttr(h.enzyme)}">🧫 Gel</button></td>
            </tr>`).join('')}
        </tbody>
      </table>`}
    `;
  }

  function paintEnzymeMap() {
    const cnv = S.host?.querySelector('#bswbEnzMap'); if (!cnv) return;
    const ra = RA(); if (!ra?.findRestrictionSites) return;
    const s = S.sequence; if (!s) return;
    const list = PRESETS[S.enzymePreset];
    const hits = ra.findRestrictionSites(s, list).filter(h => !S.enzymeOnlyUnique || h.count === 1);
    const ctx = cnv.getContext('2d'); const W = cnv.width, H = cnv.height;
    ctx.clearRect(0, 0, W, H);
    // baseline
    ctx.strokeStyle = '#30363d'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(10, H/2); ctx.lineTo(W-10, H/2); ctx.stroke();
    // ticks
    ctx.fillStyle = '#484f58'; ctx.font = '9px monospace';
    for (let i = 0; i <= 10; i++) {
      const x = 10 + ((W - 20) * i) / 10;
      ctx.fillRect(x, H/2 - 3, 1, 6);
      ctx.fillText(Math.round((s.length * i) / 10).toString(), x - 8, H/2 + 16);
    }
    const palette = ['#3fb950','#58a6ff','#d29922','#f85149','#bc8cff','#22d3ee','#fb923c','#a855f7','#ec4899','#eab308'];
    const rows = {};
    let colorIdx = 0;
    for (const h of hits.slice(0, 12)) {
      const color = palette[colorIdx++ % palette.length];
      rows[h.enzyme] = color;
      for (const p of h.positions) {
        const x = 10 + ((W - 20) * p) / Math.max(1, s.length);
        ctx.strokeStyle = color; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, 12); ctx.lineTo(x, H - 12); ctx.stroke();
        ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, H/2, 2.5, 0, Math.PI * 2); ctx.fill();
      }
    }
    // legend
    let lx = 10, ly = 8;
    ctx.font = '9px monospace';
    for (const [k, c] of Object.entries(rows)) {
      ctx.fillStyle = c; ctx.fillRect(lx, ly - 6, 8, 2);
      ctx.fillText(k, lx + 10, ly);
      lx += ctx.measureText(k).width + 22;
      if (lx > W - 40) { lx = 10; ly += 10; }
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════
     PRIMERS — with hairpin, self-dimer, heterodimer, Tm profile
  ══════════════════════════════════════════════════════════════════════════ */
  function renderPrimers() {
    const s = S.sequence;
    if (!s || S.alphabet !== 'dna') return renderEmpty('Requiere DNA.');
    const ra = RA(); if (!ra?.designPrimers) return renderEmpty('Motor no disponible.');
    const p = ra.designPrimers(s, { targetTm: S.primerTm, minLength: S.primerLenMin, maxLength: S.primerLenMax });
    const fwdQC = primerQC(p.forward);
    const revQC = primerQC(p.reverse);
    const dimerCls = p.dimerScore >= 8 ? 'bswb-bad' : p.dimerScore >= 5 ? 'bswb-warn' : 'bswb-good';
    return `
      <div class="bswb-row">
        <label class="bswb-lbl">Tm obj.</label>
        <input id="bswbTmTarget" type="number" class="bswb-num" min="45" max="75" step="1" value="${S.primerTm}">
        <label class="bswb-lbl">Len</label>
        <input id="bswbLenMin" type="number" class="bswb-num bswb-num-sm" min="14" max="40" step="1" value="${S.primerLenMin}">
        <span class="bswb-lbl">–</span>
        <input id="bswbLenMax" type="number" class="bswb-num bswb-num-sm" min="14" max="40" step="1" value="${S.primerLenMax}">
        <span class="bswb-row-hint">Producto: <b>${p.productSize.toLocaleString()} bp</b></span>
      </div>
      <div class="bswb-grid bswb-grid-2">
        ${primerCard('Forward (5′→3′)', p.forward, fwdQC)}
        ${primerCard('Reverse (5′→3′)', p.reverse, revQC)}
      </div>
      <div class="bswb-card">
        <div class="bswb-card-title">QC del par</div>
        <div class="bswb-qc">
          <span class="bswb-qc-item">ΔTm: <b>${p.tmDifference.toFixed(2)}°C</b> ${p.tmDifference<=2?'<span class="bswb-good">ok</span>':p.tmDifference<=5?'<span class="bswb-warn">revisar</span>':'<span class="bswb-bad">desequilibrio</span>'}</span>
          <span class="bswb-qc-item">Hetero-dimer: <b class="${dimerCls}">${p.dimerScore}</b></span>
          <span class="bswb-qc-item">GC clamp: F <b>${fwdQC.clamp ? 'sí' : 'no'}</b> · R <b>${revQC.clamp ? 'sí' : 'no'}</b></span>
          <span class="bswb-qc-item">3′ stability: F <b>${fwdQC.endDG.toFixed(1)}</b> · R <b>${revQC.endDG.toFixed(1)}</b> kcal/mol</span>
        </div>
      </div>
      <div class="bswb-card">
        <div class="bswb-card-title">Perfil Tm a lo largo de la secuencia (ventana 20 nt)</div>
        <canvas id="bswbTmProfile" width="640" height="90" class="bswb-canvas"></canvas>
      </div>
    `;
  }

  function primerCard(title, p, qc) {
    if (!p) return '';
    return `
      <div class="bswb-card">
        <div class="bswb-card-title">${title}
          <button class="bswb-mini" data-action="copy" data-text="${escAttr(p.sequence)}">⎘</button>
        </div>
        <div class="mono bswb-primer">${p.sequence}</div>
        <div class="bswb-metrics-inline">
          <span>len <b>${p.length}</b></span>
          <span>Tm <b>${p.tm.toFixed(1)}°C</b></span>
          <span>GC <b>${p.gc.toFixed(1)}%</b></span>
          <span title="Hairpin score">HP <b class="${qc.hairpinCls}">${qc.hairpin}</b></span>
          <span title="Self-dimer score">SD <b class="${qc.selfDimerCls}">${qc.selfDimer}</b></span>
        </div>
      </div>`;
  }

  function primerQC(p) {
    if (!p) return { hairpin: 0, selfDimer: 0, clamp: false, endDG: 0, hairpinCls:'', selfDimerCls:'' };
    const ra = RA();
    const seq = p.sequence;
    const hp = hairpinScore(seq);
    const sd = ra?.checkPrimerDimer ? ra.checkPrimerDimer(seq, seq) : 0;
    const last5 = seq.slice(-5);
    const clamp = /[GC]{2,}/.test(last5) || (last5.match(/[GC]/g) || []).length >= 2;
    const endDG = ra?.calculateDeltaG ? ra.calculateDeltaG(seq.slice(-5)) : 0;
    return {
      hairpin: hp, selfDimer: sd, clamp, endDG,
      hairpinCls: hp >= 5 ? 'bswb-bad' : hp >= 3 ? 'bswb-warn' : 'bswb-good',
      selfDimerCls: sd >= 8 ? 'bswb-bad' : sd >= 5 ? 'bswb-warn' : 'bswb-good',
    };
  }
  function hairpinScore(seq) {
    const ra = RA(); if (!ra?.reverseComplement) return 0;
    const rc = ra.reverseComplement(seq);
    let best = 0;
    for (let i = 4; i < seq.length - 4; i++) {
      const lhs = seq.substring(0, i);
      const rhsRC = rc.substring(0, Math.min(rc.length, seq.length - i));
      let m = 0;
      for (let k = 0; k < Math.min(lhs.length, rhsRC.length); k++) {
        if (lhs[lhs.length - 1 - k] === rhsRC[k]) m++;
        else break;
      }
      if (m > best) best = m;
    }
    return best;
  }

  function paintTmProfile() {
    const cnv = S.host?.querySelector('#bswbTmProfile'); if (!cnv) return;
    const ra = RA(); if (!ra?.calculateTm) return;
    const seq = S.sequence; if (!seq || seq.length < 25) return;
    const W = cnv.width, H = cnv.height;
    const ctx = cnv.getContext('2d'); ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#010409'; ctx.fillRect(0, 0, W, H);
    const win = 20;
    const N = Math.min(600, seq.length - win);
    const step = Math.max(1, Math.floor((seq.length - win) / N));
    const vals = [];
    for (let i = 0; i + win <= seq.length; i += step) {
      vals.push(ra.calculateTm(seq.substring(i, i + win)));
    }
    if (!vals.length) return;
    const mn = Math.min(...vals), mx = Math.max(...vals);
    ctx.strokeStyle = '#a855f7'; ctx.lineWidth = 1.2; ctx.beginPath();
    vals.forEach((v, i) => {
      const x = (i / Math.max(1, vals.length - 1)) * W;
      const y = H - ((v - mn) / Math.max(0.01, mx - mn)) * (H - 10) - 4;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.fillStyle = '#8b949e'; ctx.font = '9px monospace';
    ctx.fillText(`Tm: ${mn.toFixed(1)}–${mx.toFixed(1)}°C · ${S.primerTm}°C target`, 6, 10);
  }

  /* ══════════════════════════════════════════════════════════════════════════
     CRISPR guide finder
  ══════════════════════════════════════════════════════════════════════════ */
  function renderCRISPR() {
    const s = S.sequence;
    if (!s || S.alphabet !== 'dna') return renderEmpty('Requiere DNA.');
    const sys = CRISPR_SYSTEMS[S.crisprSystem];
    const guides = findGuides(s, sys, S.crisprStrand);
    return `
      <div class="bswb-row">
        <label class="bswb-lbl">Sistema</label>
        <select id="bswbCrisprSys" class="bswb-sel">
          ${Object.keys(CRISPR_SYSTEMS).map(k => `<option value="${k}" ${k===S.crisprSystem?'selected':''}>${k} · PAM ${CRISPR_SYSTEMS[k].pam}</option>`).join('')}
        </select>
        <label class="bswb-lbl">Strand</label>
        <select id="bswbCrisprStrand" class="bswb-sel">
          <option value="both" ${S.crisprStrand==='both'?'selected':''}>Ambos</option>
          <option value="+" ${S.crisprStrand==='+'?'selected':''}>Forward</option>
          <option value="-" ${S.crisprStrand==='-'?'selected':''}>Reverse</option>
        </select>
        <span class="bswb-row-hint"><b>${guides.length}</b> guías · protospacer ${sys.protoLen} nt</span>
      </div>
      ${guides.length === 0 ? renderEmpty('Ningún PAM encontrado.') : `
      <table class="bswb-table">
        <thead><tr><th>#</th><th>±</th><th>Pos</th><th>Protospacer (5′→3′)</th><th>PAM</th><th>GC%</th><th>Cut</th><th>Score</th><th></th></tr></thead>
        <tbody>
          ${guides.slice(0, 80).map((g, i) => {
            const cls = g.score >= 0.6 ? 'bswb-row-good' : g.score < 0.3 ? 'bswb-row-bad' : '';
            return `
            <tr class="${cls}">
              <td>${i + 1}</td>
              <td>${g.strand}</td>
              <td>${g.position.toLocaleString()}</td>
              <td class="mono">${g.proto}</td>
              <td class="mono bswb-pam">${g.pam}</td>
              <td>${g.gc.toFixed(0)}%</td>
              <td>${g.cutSite.toLocaleString()}</td>
              <td><div class="bswb-score"><div class="bswb-score-fill" style="width:${(g.score*100).toFixed(0)}%"></div><span>${g.score.toFixed(2)}</span></div></td>
              <td><button class="bswb-mini" data-action="copy" data-text="${escAttr(g.proto)}">⎘</button></td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>`}
    `;
  }

  function findGuides(seq, sys, strandMode) {
    const ra = RA();
    const results = [];
    const scan = (s, strand) => {
      const pamRe = iupacToRegex(sys.pam);
      let m;
      while ((m = pamRe.exec(s)) !== null) {
        const pamPos = m.index;
        let proto, protoStart;
        if (sys.direction === '3prime') {
          protoStart = pamPos - sys.protoLen;
          if (protoStart < 0) { pamRe.lastIndex = pamPos + 1; continue; }
          proto = s.substring(protoStart, pamPos);
        } else {
          protoStart = pamPos + sys.pamLen;
          if (protoStart + sys.protoLen > s.length) break;
          proto = s.substring(protoStart, protoStart + sys.protoLen);
        }
        if (!proto || /N/.test(proto)) { pamRe.lastIndex = pamPos + 1; continue; }
        const gc = (proto.match(/[GC]/g) || []).length / proto.length * 100;
        const cutSite = sys.direction === '3prime'
          ? pamPos + sys.cutOffset
          : pamPos + sys.pamLen + sys.cutOffset;
        const score = sys.score === 'doench' ? doenchLikeScore(proto, m[0]) : simpleGuideScore(proto, gc);
        // map back if reverse strand
        const realPos = strand === '+' ? protoStart + 1 : (seq.length - protoStart - sys.protoLen + 1);
        const realCut = strand === '+' ? cutSite : (seq.length - cutSite);
        results.push({
          strand,
          position: realPos,
          proto,
          pam: m[0],
          gc,
          cutSite: realCut,
          score,
        });
        pamRe.lastIndex = pamPos + 1;
      }
    };
    if (strandMode === '+' || strandMode === 'both') scan(seq, '+');
    if (strandMode === '-' || strandMode === 'both') {
      const rc = ra?.reverseComplement ? ra.reverseComplement(seq) : '';
      if (rc) scan(rc, '-');
    }
    return results.sort((a, b) => b.score - a.score);
  }

  // Simplified Doench-like rule-based score (no ML): penalises poly-T, extreme GC,
  // rewards G at +20 (end of protospacer), penalises TTT at 5'. Range [0,1].
  function doenchLikeScore(proto, pam) {
    let s = 0.55;
    const gc = (proto.match(/[GC]/g) || []).length / proto.length;
    if (gc >= 0.4 && gc <= 0.65) s += 0.15;
    else if (gc < 0.25 || gc > 0.8) s -= 0.2;
    if (/TTTT/.test(proto)) s -= 0.15;          // pol III terminator
    if (/GGGGG/.test(proto)) s -= 0.1;
    if (proto.endsWith('G')) s += 0.1;          // G at cut
    if (proto.startsWith('G')) s += 0.05;
    if (proto[proto.length - 2] === 'G') s += 0.05;
    if (pam === 'TGG' || pam === 'CGG' || pam === 'AGG') s += 0.05;
    if (pam === 'GGG') s += 0.07;
    return Math.max(0, Math.min(1, s));
  }
  function simpleGuideScore(proto, gc) {
    let s = 0.55;
    if (gc >= 35 && gc <= 70) s += 0.15; else if (gc < 20 || gc > 85) s -= 0.2;
    if (/TTTT/.test(proto)) s -= 0.2;
    return Math.max(0, Math.min(1, s));
  }

  /* ══════════════════════════════════════════════════════════════════════════
     ASSEMBLY — Gibson overlaps + Golden Gate overhangs
  ══════════════════════════════════════════════════════════════════════════ */
  function renderAssembly() {
    const s = S.sequence;
    if (!s || S.alphabet !== 'dna') return renderEmpty('Requiere DNA para fragmentar.');
    const ra = RA();
    const gibson = designGibsonOverlaps(s, S.gibsonOverlap, S.gibsonTargetTm);
    const gg = ra?.designGoldenGateOverhangs ? ra.designGoldenGateOverhangs(4) : [];
    return `
      <div class="bswb-row">
        <label class="bswb-lbl">Gibson overlap (nt)</label>
        <input id="bswbGibOv" type="number" class="bswb-num" min="15" max="60" step="5" value="${S.gibsonOverlap}">
        <label class="bswb-lbl">Tm objetivo</label>
        <input id="bswbGibTm" type="number" class="bswb-num" min="50" max="75" step="1" value="${S.gibsonTargetTm}">
        <span class="bswb-row-hint">Divide la secuencia en 3 fragmentos con solapes óptimos</span>
      </div>
      <div class="bswb-card">
        <div class="bswb-card-title">Gibson Assembly — 3 fragmentos</div>
        <table class="bswb-table">
          <thead><tr><th>#</th><th>Fragmento</th><th>bp</th><th>Overlap 5′</th><th>Overlap 3′</th><th>Tm ov.</th></tr></thead>
          <tbody>
            ${gibson.map((f, i) => `
              <tr>
                <td>${i + 1}</td>
                <td class="mono bswb-trunc">${f.range}</td>
                <td>${f.length.toLocaleString()}</td>
                <td class="mono">${f.ov5 || '—'}</td>
                <td class="mono">${f.ov3 || '—'}</td>
                <td>${f.tmAvg.toFixed(1)}°C</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      <div class="bswb-card">
        <div class="bswb-card-title">Golden Gate — set de overhangs ortogonales (fidelity-optimised)</div>
        <table class="bswb-table">
          <thead><tr><th>#</th><th>Overhang (4 nt)</th><th>Tm</th><th>GC</th><th>Palind.</th></tr></thead>
          <tbody>
            ${gg.map((o, i) => `
              <tr>
                <td>${i + 1}</td>
                <td class="mono">${o.overhang}</td>
                <td>${(o.tm||0).toFixed(1)}°C</td>
                <td>${(o.gc||0).toFixed(1)}%</td>
                <td>${o.palindromic ? '⚠' : '—'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function designGibsonOverlaps(seq, overlap, targetTm) {
    const ra = RA();
    const L = seq.length;
    // split into 3 equal-ish pieces
    const p1 = Math.floor(L / 3), p2 = Math.floor((2 * L) / 3);
    const bounds = [[0, p1], [p1, p2], [p2, L]];
    return bounds.map(([a, b], i) => {
      const frag = seq.substring(a, b);
      const ov5 = i > 0 ? seq.substring(Math.max(0, a - overlap), a + overlap) : '';
      const ov3 = i < 2 ? seq.substring(Math.max(0, b - overlap), Math.min(L, b + overlap)) : '';
      const tms = [ov5, ov3].filter(Boolean).map(o => ra?.calculateTm ? ra.calculateTm(o) : 0);
      const tmAvg = tms.length ? tms.reduce((s, v) => s + v, 0) / tms.length : 0;
      return {
        range: `${(a + 1).toLocaleString()}–${b.toLocaleString()}`,
        length: b - a,
        ov5, ov3, tmAvg,
      };
    });
  }

  /* ══════════════════════════════════════════════════════════════════════════
     ALIGNMENT — Needleman-Wunsch vs user reference
  ══════════════════════════════════════════════════════════════════════════ */
  function renderAlignment() {
    const s = S.sequence;
    if (!s) return renderEmpty('Sin secuencia.');
    const ra = RA();
    const ref = (S.alignRef || '').replace(/[^A-Za-z]/g, '').toUpperCase();
    let aln = null;
    if (ref.length >= 5 && ra?.needlemanWunsch) {
      try { aln = ra.needlemanWunsch(s, ref); } catch { aln = null; }
    }
    return `
      <div class="bswb-row">
        <label class="bswb-lbl">Referencia</label>
        <textarea id="bswbAlignRef" class="bswb-input bswb-input-sm" rows="3" placeholder="Pega aquí la secuencia de referencia (DNA o proteína) para alinear global (Needleman-Wunsch)…">${escHtml(S.alignRef)}</textarea>
        <button class="bswb-btn bswb-btn-sm" data-action="align-run">▶ Alinear</button>
      </div>
      ${aln ? `
      <div class="bswb-grid">
        ${metric('Score', aln.score)}
        ${metric('Identidad', aln.identity.toFixed(2) + '%')}
        ${metric('Matches', aln.matches)}
        ${metric('Gaps', aln.gaps)}
      </div>
      <div class="bswb-card">
        <div class="bswb-card-title">Alineamiento</div>
        ${renderAlignment60(aln.alignment)}
      </div>
      ` : (ref.length < 5 ? renderEmpty('Introduce una referencia y pulsa Alinear.') : renderEmpty('Motor no disponible.'))}
    `;
  }

  function renderAlignment60(tripleLines) {
    const [a, mid, b] = tripleLines;
    const chunks = [];
    for (let i = 0; i < a.length; i += 60) {
      chunks.push({
        a: a.substring(i, i + 60),
        m: mid.substring(i, i + 60),
        b: b.substring(i, i + 60),
        s: i + 1,
      });
    }
    return `<pre class="bswb-pre mono">${chunks.map(c => `<span class="bswb-pos">${String(c.s).padStart(6,' ')}</span>  ${colorDNA(c.a)}\n        ${c.m.replace(/\|/g,'<span class="bswb-good">|</span>').replace(/\./g,'<span class="bswb-warn">.</span>')}\n        ${colorDNA(c.b)}`).join('\n\n')}</pre>`;
  }

  /* ══════════════════════════════════════════════════════════════════════════
     PROTEIN — stats + hydropathy + secondary-structure propensity
  ══════════════════════════════════════════════════════════════════════════ */
  function renderProtein() {
    let p;
    if (S.alphabet === 'protein') p = S.sequence;
    else if (S.alphabet === 'dna' && S.sequence) {
      const ra = RA();
      const orfs = ra?.findORFs ? ra.findORFs(S.sequence, 60) : [];
      p = orfs.length ? orfs[0].protein.replace(/\*$/, '') : (ra?.translateDNA ? ra.translateDNA(S.sequence) : '');
    } else return renderEmpty('Carga DNA o proteína.');
    if (!p || p.length < 3) return renderEmpty('Proteína demasiado corta.');
    const stats = proteinStats(p);
    return `
      <div class="bswb-grid">
        ${metric('Longitud', stats.length + ' aa')}
        ${metric('MW', stats.mw.toLocaleString() + ' Da')}
        ${metric('pI', stats.pi.toFixed(2))}
        ${metric('GRAVY', stats.gravy.toFixed(3))}
        ${metric('ε280 red', stats.ext280_red.toLocaleString())}
        ${metric('ε280 oxid', stats.ext280_ox.toLocaleString())}
        ${metric('Carga pH7', stats.charge7.toFixed(1))}
        ${metric('Instab.', stats.instability.toFixed(1))}
        ${metric('Aliphatic', stats.aliphatic.toFixed(1))}
        ${metric('Aromáticos', stats.aromaticFrac.toFixed(1) + '%')}
      </div>

      <div class="bswb-card">
        <div class="bswb-card-title">Hidropatía Kyte-Doolittle (ventana 9)</div>
        <canvas id="bswbHydropathy" width="640" height="100" class="bswb-canvas" data-protein="${escAttr(p)}"></canvas>
      </div>

      <div class="bswb-card">
        <div class="bswb-card-title">Propensión de estructura secundaria (Chou-Fasman)</div>
        ${renderSS(chouFasman(p))}
      </div>

      <div class="bswb-card">
        <div class="bswb-card-title">Composición aminoacídica</div>
        ${renderAAComp(stats.composition, stats.length)}
      </div>

      <div class="bswb-card">
        <div class="bswb-card-title">Secuencia
          <button class="bswb-mini" data-action="copy" data-text="${escAttr(p)}">⎘</button>
        </div>
        <div class="mono bswb-protein">${colorProtein(p)}</div>
      </div>
    `;
  }

  function paintHydropathy() {
    const cnv = S.host?.querySelector('#bswbHydropathy'); if (!cnv) return;
    const p = cnv.dataset.protein || ''; if (!p) return;
    const KD = { A:1.8,R:-4.5,N:-3.5,D:-3.5,C:2.5,E:-3.5,Q:-3.5,G:-0.4,H:-3.2,I:4.5,L:3.8,K:-3.9,M:1.9,F:2.8,P:-1.6,S:-0.8,T:-0.7,W:-0.9,Y:-1.3,V:4.2 };
    const w = 9, half = Math.floor(w / 2);
    const vals = [];
    for (let i = half; i < p.length - half; i++) {
      let s = 0;
      for (let k = -half; k <= half; k++) s += KD[p[i + k]] || 0;
      vals.push(s / w);
    }
    const ctx = cnv.getContext('2d'); const W = cnv.width, H = cnv.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#010409'; ctx.fillRect(0, 0, W, H);
    // zero line
    const mid = H / 2;
    ctx.strokeStyle = '#30363d'; ctx.beginPath(); ctx.moveTo(0, mid); ctx.lineTo(W, mid); ctx.stroke();
    // values
    const absMax = Math.max(1, ...vals.map(v => Math.abs(v)));
    ctx.beginPath(); ctx.strokeStyle = '#d29922'; ctx.lineWidth = 1.2;
    vals.forEach((v, i) => {
      const x = (i / Math.max(1, vals.length - 1)) * W;
      const y = mid - (v / absMax) * (H / 2 - 4);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.fillStyle = '#8b949e'; ctx.font = '9px monospace';
    ctx.fillText(`KD range: ${Math.min(...vals).toFixed(2)} … ${Math.max(...vals).toFixed(2)} · hidrofób(+) arriba`, 6, 10);
  }

  function renderSS(ss) {
    const total = ss.length;
    const cnt = { H: 0, E: 0, C: 0 };
    for (const c of ss) cnt[c] = (cnt[c] || 0) + 1;
    const pct = c => ((cnt[c] || 0) / Math.max(1, total) * 100);
    return `
      <div class="bswb-ss-legend">
        <span class="bswb-ss-chip ss-H">α-hélice ${pct('H').toFixed(1)}%</span>
        <span class="bswb-ss-chip ss-E">β-hoja ${pct('E').toFixed(1)}%</span>
        <span class="bswb-ss-chip ss-C">coil ${pct('C').toFixed(1)}%</span>
      </div>
      <div class="bswb-ss-track">${ss.split('').map(c => `<span class="bswb-ss-px ss-${c}" title="${c}"></span>`).join('')}</div>
    `;
  }

  // Chou-Fasman (simplified). Returns string over {H, E, C} same length as input.
  function chouFasman(p) {
    const Pa = { A:1.42,R:0.98,N:0.67,D:1.01,C:0.70,E:1.51,Q:1.11,G:0.57,H:1.00,I:1.08,L:1.21,K:1.16,M:1.45,F:1.13,P:0.57,S:0.77,T:0.83,W:1.08,Y:0.69,V:1.06 };
    const Pb = { A:0.83,R:0.93,N:0.89,D:0.54,C:1.19,E:0.37,Q:1.10,G:0.75,H:0.87,I:1.60,L:1.30,K:0.74,M:1.05,F:1.38,P:0.55,S:0.75,T:1.19,W:1.37,Y:1.47,V:1.70 };
    const out = [];
    for (let i = 0; i < p.length; i++) {
      const a = Pa[p[i]] || 1, b = Pb[p[i]] || 1;
      if (a > b && a > 1.0) out.push('H');
      else if (b > a && b > 1.0) out.push('E');
      else out.push('C');
    }
    // smoothing: runs <4 → coil
    const s = out.join('');
    return s
      .replace(/H{1,3}/g, m => 'C'.repeat(m.length))
      .replace(/E{1,2}/g, m => 'C'.repeat(m.length));
  }

  /* ══════════════════════════════════════════════════════════════════════════
     CODON — heatmap + rare clusters
  ══════════════════════════════════════════════════════════════════════════ */
  function renderCodon() {
    const s = S.sequence;
    if (!s || S.alphabet !== 'dna') return renderEmpty('Requiere CDS de DNA.');
    const ra = RA(); if (!ra?.calculateCAI) return renderEmpty('Motor no disponible.');
    const organisms = ra.CODON_TABLES ? Object.keys(ra.CODON_TABLES) : ['E. coli K-12'];
    const org = S.cdsOrganism;
    const cai = ra.calculateCAI(s, org);
    const opt = ra.optimizeCodons ? (() => { try { return ra.optimizeCodons(s, org); } catch { return null; } })() : null;
    const optCai = opt ? ra.calculateCAI(opt, org) : null;
    const rare = rareCodons(s, org);
    const caiCls = cai >= 0.8 ? 'bswb-good' : cai >= 0.6 ? 'bswb-warn' : 'bswb-bad';
    return `
      <div class="bswb-row">
        <label class="bswb-lbl">Organismo</label>
        <select id="bswbOrgSel" class="bswb-sel">
          ${organisms.map(o => `<option value="${escAttr(o)}" ${o===org?'selected':''}>${escHtml(o)}</option>`).join('')}
        </select>
        <span class="bswb-row-hint">Frame 1 · múltiplo de 3 (${Math.floor(s.length / 3)} codones)</span>
      </div>
      <div class="bswb-grid bswb-grid-2">
        <div class="bswb-card">
          <div class="bswb-card-title">CAI original</div>
          <div class="bswb-bignum ${caiCls}">${cai.toFixed(3)}</div>
        </div>
        <div class="bswb-card">
          <div class="bswb-card-title">CAI optimizado</div>
          <div class="bswb-bignum ${optCai ? (optCai >= 0.8 ? 'bswb-good' : 'bswb-warn') : ''}">${optCai != null ? optCai.toFixed(3) : '—'}</div>
        </div>
      </div>
      <div class="bswb-card">
        <div class="bswb-card-title">Heatmap de adaptación por posición</div>
        <canvas id="bswbCodonHeat" width="640" height="60" class="bswb-canvas"></canvas>
        <div class="bswb-spark-meta">Verde = códon óptimo, rojo = raro (&lt;0.3 fracción)</div>
      </div>
      <div class="bswb-card">
        <div class="bswb-card-title">Clústeres de códones raros (≥3 seguidos)</div>
        ${rare.clusters.length === 0 ? '<div class="bswb-empty-inline">Sin clústeres problemáticos.</div>' :
          `<table class="bswb-table"><thead><tr><th>Posición aa</th><th>Len</th><th>Codones</th></tr></thead><tbody>${rare.clusters.map(c => `<tr><td>${c.aaStart}-${c.aaEnd}</td><td>${c.len}</td><td class="mono">${c.codons.join(' ')}</td></tr>`).join('')}</tbody></table>`
        }
      </div>
      ${opt ? `
      <div class="bswb-card">
        <div class="bswb-card-title">Secuencia codon-optimizada
          <button class="bswb-mini" data-action="copy" data-text="${escAttr(opt)}">⎘</button>
          <button class="bswb-mini" data-action="use-sequence" data-text="${escAttr(opt)}">↺ Usar</button>
        </div>
        ${renderSeqBlock(opt, 60, 'NT')}
      </div>` : ''}
    `;
  }

  function rareCodons(seq, org) {
    const ra = RA();
    const table = ra?.CODON_TABLES?.[org] || ra?.CODON_TABLES?.['E. coli K-12'] || {};
    const freq = [];
    const codons = [];
    for (let i = 0; i + 3 <= seq.length; i += 3) {
      const c = seq.substring(i, i + 3);
      codons.push(c);
      freq.push(table[c] ?? 0.5);
    }
    const clusters = [];
    let run = 0, start = 0, chunk = [];
    for (let i = 0; i < freq.length; i++) {
      if (freq[i] < 0.3) {
        if (run === 0) { start = i; chunk = []; }
        chunk.push(codons[i]);
        run++;
      } else {
        if (run >= 3) clusters.push({ aaStart: start + 1, aaEnd: start + run, len: run, codons: [...chunk] });
        run = 0;
      }
    }
    if (run >= 3) clusters.push({ aaStart: start + 1, aaEnd: start + run, len: run, codons: [...chunk] });
    return { freq, clusters };
  }

  function paintCodonHeatmap() {
    const cnv = S.host?.querySelector('#bswbCodonHeat'); if (!cnv) return;
    const seq = S.sequence; if (!seq || S.alphabet !== 'dna') return;
    const { freq } = rareCodons(seq, S.cdsOrganism);
    if (!freq.length) return;
    const W = cnv.width, H = cnv.height;
    const ctx = cnv.getContext('2d');
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#010409'; ctx.fillRect(0, 0, W, H);
    const bw = W / freq.length;
    for (let i = 0; i < freq.length; i++) {
      const f = Math.max(0, Math.min(1, freq[i]));
      // red→yellow→green
      const r = f < 0.5 ? 255 : Math.round(255 - (f - 0.5) * 2 * 192);
      const g = f < 0.5 ? Math.round(f * 2 * 255) : 200;
      const b = 60;
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(i * bw, 6, Math.max(1, bw), H - 18);
    }
    ctx.fillStyle = '#8b949e'; ctx.font = '9px monospace';
    ctx.fillText(`${freq.length} codones`, 6, H - 3);
  }

  /* ══════════════════════════════════════════════════════════════════════════
     BIOSAFETY
  ══════════════════════════════════════════════════════════════════════════ */
  function renderBiosafety() {
    const s = S.sequence;
    if (!s || S.alphabet !== 'dna') return renderEmpty('Requiere DNA.');
    const ra = RA();
    const rep = (() => { try { return ra?.biosecurityScan ? ra.biosecurityScan(s) : null; } catch { return null; } })();
    if (!rep) return renderEmpty('Motor de bioseguridad no disponible.');
    const bslCls = rep.maxBSL >= 3 ? 'bswb-bad' : rep.maxBSL === 2 ? 'bswb-warn' : 'bswb-good';
    return `
      <div class="bswb-grid">
        ${metric('Score', rep.score ?? '—')}
        ${metric('Max BSL', `<span class="${bslCls}">BSL-${rep.maxBSL ?? 1}</span>`)}
        ${metric('FOI hits', rep.foiHits?.length ?? 0)}
        ${metric('Scars', rep.scars?.length ?? 0)}
        ${metric('Vectores', rep.vectorHits?.length ?? 0)}
      </div>
      ${(rep.evidenceItems && rep.evidenceItems.length) ? `
      <div class="bswb-card">
        <div class="bswb-card-title">Evidencia</div>
        <ul class="bswb-list">${rep.evidenceItems.map(e => `<li>${escHtml(e)}</li>`).join('')}</ul>
      </div>` : ''}
      ${(rep.foiHits && rep.foiHits.length) ? `
      <div class="bswb-card">
        <div class="bswb-card-title">Features of Interest</div>
        <table class="bswb-table"><thead><tr><th>Feature</th><th>BSL</th><th>Match</th></tr></thead>
        <tbody>${rep.foiHits.slice(0, 20).map(h => `<tr><td>${escHtml(h.name || h.feature || '?')}</td><td>BSL-${h.bsl ?? 1}</td><td class="mono bswb-trunc">${escHtml(h.match || h.pattern || '')}</td></tr>`).join('')}</tbody></table>
      </div>` : ''}
    `;
  }

  /* ══════════════════════════════════════════════════════════════════════════
     EXPORT
  ══════════════════════════════════════════════════════════════════════════ */
  function renderExport() {
    return `
      <div class="bswb-card">
        <div class="bswb-card-title">Exportar</div>
        <div class="bswb-exp-grid">
          <button class="bswb-btn" data-action="exp-fasta">📄 FASTA</button>
          <button class="bswb-btn" data-action="exp-genbank">📘 GenBank-lite</button>
          <button class="bswb-btn" data-action="exp-json">{ } JSON report</button>
          <button class="bswb-btn" data-action="exp-bioscript">🧬 BioScript snippet</button>
          <button class="bswb-btn" data-action="exp-clipboard">⎘ Copiar secuencia</button>
          <button class="bswb-btn" data-action="exp-rc">⇌ Reverse-complement</button>
          <button class="bswb-btn" data-action="exp-upper">Aa → AA</button>
          <button class="bswb-btn" data-action="exp-lower">AA → aa</button>
        </div>
        <div class="bswb-row-hint" style="margin-top:6px">Todos los exports se copian al portapapeles.</div>
      </div>
    `;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     Events — direct DOM bindings for the current render, plus global fallback.
  ═══════════════════════════════════════════════════════════════════════ */
  function bindEvents() {
    const host = currentHost();
    if (!host) return;

    host.querySelectorAll('[data-section]').forEach(btn => {
      btn.onclick = (ev) => {
        ev.preventDefault();
        S.activeSection = btn.dataset.section;
        render();
      };
    });

    host.querySelectorAll('[data-action]').forEach(btn => {
      btn.onclick = (ev) => {
        ev.preventDefault();
        handleAction(btn.dataset.action, btn, ev);
      };
    });

    host.querySelectorAll('select, input[type="number"], input[type="checkbox"]').forEach(control => {
      control.onchange = (ev) => {
        if (control.id === 'bswbFile') {
          onFile(ev);
          return;
        }
        if (syncControlState(control)) render();
      };
    });

    const input = host.querySelector('#bswbInput');
    if (input) input.oninput = () => { S.rawInput = input.value; };

    const alignRef = host.querySelector('#bswbAlignRef');
    if (alignRef) alignRef.oninput = () => { S.alignRef = alignRef.value; };

    const file = host.querySelector('#bswbFile');
    if (file) file.onchange = onFile;

    host.onkeydown = (ev) => {
      if (ev.key === 'Enter' && ev.ctrlKey && ev.target && ev.target.id === 'bswbInput') {
        ev.preventDefault();
        const ta = host.querySelector('#bswbInput');
        if (ta) {
          ingest(ta.value);
          S.activeSection = 'overview';
          render();
          toast('Secuencia analizada');
        }
      }
    };
  }

  function onFile(ev) {
    const file = ev.target.files?.[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const host = currentHost();
      const ta = host?.querySelector('#bswbInput');
      if (ta) ta.value = text;
      ingest(text); render();
    };
    reader.readAsText(file);
  }

  function handleAction(action, el) {
    const host = currentHost();
    const ta = host?.querySelector('#bswbInput');
    switch (action) {
      case 'analyze':
        if (ta) { ingest(ta.value); S.activeSection = 'overview'; render(); toast('Secuencia analizada'); }
        return;
      case 'clear':
        S.rawInput = ''; S.sequence = ''; S.alphabet = 'empty'; S.fastaHeader = ''; render(); toast('Workbench limpiado'); return;
      case 'load-editor': {
        const code = S.editor?.getModel?.()?.getValue?.() || '';
        if (!code) { toast('Editor vacío', 'warn'); return; }
        const seq = extractSequenceFromCode(code) || code;
        if (ta) ta.value = seq; ingest(seq); render(); toast('Cargado desde editor'); return;
      }
      case 'load-selection': {
        const ed = S.editor; const model = ed?.getModel?.(); const sel = ed?.getSelection?.();
        if (!model || !sel) { toast('No hay editor activo', 'warn'); return; }
        const txt = model.getValueInRange(sel);
        if (!txt) { toast('Sin selección', 'warn'); return; }
        if (ta) ta.value = txt; ingest(txt); render(); toast('Cargado desde selección');
        return;
      }
      case 'load-file': {
        const f = S.host.querySelector('#bswbFile'); if (f) f.click(); return;
      }
      case 'sample-dna':     injectSample(ta, SAMPLES.gfpDna);    toast('Muestra GFP DNA cargada'); return;
      case 'sample-protein': injectSample(ta, SAMPLES.gfpProt);   toast('Muestra GFP proteína cargada'); return;
      case 'sample-plasmid': injectSample(ta, SAMPLES.puc19);     toast('Muestra pUC19 cargada'); return;
      case 'copy': {
        const text = el.dataset.text || '';
        if (!text) { toast('Nada que copiar', 'warn'); return; }
        copyToClipboard(text).then(ok => { flash(el, ok ? '✓' : '✗'); toast(ok ? `Copiado (${text.length} car.)` : 'Copia falló', ok ? 'ok' : 'bad'); });
        return;
      }
      case 'use-sequence': {
        const t = el.dataset.text || ''; if (!t) return;
        if (ta) ta.value = t; ingest(t); render(); toast('Secuencia reemplazada'); return;
      }
      case 'use-protein': {
        const t = el.dataset.text || ''; if (!t) return;
        const fasta = '>translation\n' + t;
        if (ta) ta.value = fasta; ingest(fasta); render(); toast('Proteína cargada'); return;
      }
      case 'orf-use': {
        const prot = el.dataset.protein || '';
        if (!prot) return;
        const fasta = '>ORF_protein\n' + prot;
        if (ta) ta.value = fasta; ingest(fasta); S.activeSection = 'protein'; render(); toast(`ORF de ${prot.length} aa → Proteína`);
        return;
      }
      case 'orf-copy': {
        const prot = el.dataset.protein || '';
        if (!prot) { toast('ORF vacío', 'warn'); return; }
        copyToClipboard(prot).then(ok => { flash(el, ok ? '✓' : '✗'); toast(ok ? `${prot.length} aa copiados` : 'Copia falló', ok ? 'ok' : 'bad'); });
        return;
      }
      case 'gel': {
        const frags = (el.dataset.frags || '').split(',').map(Number).filter(n => n > 0);
        const enz = el.dataset.enz || 'Digest';
        if (!frags.length) { toast('Sin fragmentos', 'warn'); return; }
        showGel(enz, frags); return;
      }
      case 'align-run': {
        render(); toast('Alineamiento ejecutado'); return;
      }
      case 'exp-fasta':     exportText('fasta', toFasta(),            'FASTA'); return;
      case 'exp-genbank':   exportText('gb',    toGenBankLite(),      'GenBank'); return;
      case 'exp-json':      exportText('json',  toJSONReport(),       'JSON report'); return;
      case 'exp-bioscript': exportText('bio',   toBioScriptSnippet(), 'BioScript snippet'); return;
      case 'exp-clipboard': {
        if (!S.sequence) { toast('Sin secuencia', 'warn'); return; }
        copyToClipboard(S.sequence).then(ok => { flash(el, ok ? '✓' : '✗'); toast(ok ? `${S.sequence.length} car. copiados` : 'Copia falló', ok ? 'ok' : 'bad'); });
        return;
      }
      case 'exp-rc': {
        const ra = RA();
        if (!S.sequence || S.alphabet !== 'dna') { toast('Requiere DNA', 'warn'); return; }
        if (!ra?.reverseComplement) return;
        const rc = ra.reverseComplement(S.sequence);
        copyToClipboard(rc).then(ok => { flash(el, ok ? '✓' : '✗'); toast(ok ? 'Reverse-complement copiado' : 'Copia falló', ok ? 'ok' : 'bad'); });
        return;
      }
      case 'exp-upper':
        copyToClipboard(S.sequence.toUpperCase()).then(ok => { flash(el, ok ? '✓' : '✗'); toast(ok ? 'Mayúsculas copiadas' : 'Copia falló', ok ? 'ok' : 'bad'); });
        return;
      case 'exp-lower':
        copyToClipboard(S.sequence.toLowerCase()).then(ok => { flash(el, ok ? '✓' : '✗'); toast(ok ? 'Minúsculas copiadas' : 'Copia falló', ok ? 'ok' : 'bad'); });
        return;
      case 'fasta':
        copyToClipboard(toFasta()).then(ok => { flash(el, ok ? '✓' : '✗'); toast(ok ? 'FASTA copiado' : 'Copia falló', ok ? 'ok' : 'bad'); });
        return;
      case 'rc': {
        const ra = RA();
        if (!ra?.reverseComplement || S.alphabet !== 'dna') { toast('Requiere DNA', 'warn'); return; }
        const rc = ra.reverseComplement(S.sequence);
        copyToClipboard(rc).then(ok => { flash(el, ok ? '✓' : '✗'); toast(ok ? 'RC copiado' : 'Copia falló', ok ? 'ok' : 'bad'); });
        return;
      }
    }
  }

  function injectSample(ta, text) {
    if (ta) ta.value = text; ingest(text); render();
  }

  /* ─── Robust clipboard (Electron + Chromium + fallback) ─────────────────── */
  function copyToClipboard(text) {
    return new Promise(resolve => {
      // 1) execCommand — works in every Electron context.
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '0';
        ta.style.left = '0';
        ta.style.opacity = '0';
        ta.style.pointerEvents = 'none';
        document.body.appendChild(ta);
        ta.focus(); ta.select();
        ta.setSelectionRange(0, text.length);
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) return resolve(true);
      } catch (_) { /* fall through */ }
      // 2) Electron native
      try {
        const req = (typeof require !== 'undefined') ? require : null;
        if (req) {
          const electron = req('electron');
          if (electron && electron.clipboard && typeof electron.clipboard.writeText === 'function') {
            electron.clipboard.writeText(text);
            return resolve(true);
          }
        }
      } catch (_) { /* ignore */ }
      // 3) navigator.clipboard
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => resolve(true)).catch(() => resolve(false));
        return;
      }
      resolve(false);
    });
  }

  /* ─── Export: clipboard + download via Electron dialog or Blob ──────────── */
  function exportText(kind, text, label) {
    if (!text) { toast('Nada que exportar', 'warn'); return; }
    // Always try to copy first (works in every context)
    copyToClipboard(text).then(copied => {
      const name = (S.fastaHeader || 'sequence').replace(/[^A-Za-z0-9_.-]/g, '_') + '.' + kind;
      // Try Electron save dialog
      let saved = false;
      try {
        const req = (typeof require !== 'undefined') ? require : null;
        if (req) {
          const electron = req('electron');
          const dialog = electron?.remote?.dialog || electron?.dialog;
          const fs = req('fs');
          const os = req('os');
          const path = req('path');
          if (fs && os && path) {
            const out = path.join(os.tmpdir(), name);
            fs.writeFileSync(out, text, 'utf8');
            saved = out;
          }
        }
      } catch (_) { /* ignore */ }
      // Blob download fallback
      if (!saved) {
        try {
          const blob = new Blob([text], { type: 'text/plain' });
          const a = document.createElement('a');
          const url = URL.createObjectURL(blob);
          a.href = url; a.download = name;
          document.body.appendChild(a); a.click();
          setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 100);
          saved = name;
        } catch (_) { /* ignore */ }
      }
      const parts = [];
      if (copied) parts.push('copiado');
      if (saved)  parts.push(typeof saved === 'string' && saved.indexOf('\\') >= 0 ? `guardado en ${saved}` : `descargado ${name}`);
      toast(`${label}: ${parts.join(' + ') || 'hecho'}`, parts.length ? 'ok' : 'warn');
    });
  }

  function flash(el, msg) {
    if (!el) return;
    const orig = el.textContent;
    el.textContent = msg; el.classList.add('bswb-flash');
    setTimeout(() => { el.textContent = orig; el.classList.remove('bswb-flash'); }, 900);
  }

  /* ─── Toast system ──────────────────────────────────────────────────────── */
  function toast(msg, kind) {
    if (!S.host) return;
    let layer = document.getElementById('bswb-toast-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'bswb-toast-layer';
      document.body.appendChild(layer);
    }
    const t = document.createElement('div');
    t.className = 'bswb-toast bswb-toast-' + (kind || 'ok');
    t.textContent = msg;
    layer.appendChild(t);
    requestAnimationFrame(() => t.classList.add('bswb-toast-in'));
    setTimeout(() => { t.classList.remove('bswb-toast-in'); setTimeout(() => t.remove(), 250); }, 1800);
  }

  function showGel(enz, frags) {
    frags = frags.filter(n => n > 0);
    if (!frags.length) return;
    const overlay = document.createElement('div');
    overlay.className = 'bswb-modal';
    const maxLen = Math.max(...frags, 100);
    const rows = frags.sort((a, b) => b - a).map(f => {
      const y = 30 + (Math.log10(maxLen / Math.max(10, f)) / Math.log10(maxLen / 10)) * 220;
      return `<line x1="20" x2="220" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#22d3ee" stroke-width="3"/>
              <text x="228" y="${(y+4).toFixed(1)}" font-size="9" fill="#e6edf3" font-family="monospace">${f.toLocaleString()} bp</text>`;
    }).join('');
    overlay.innerHTML = `
      <div class="bswb-modal-card">
        <div class="bswb-modal-head"><b>Gel virtual · ${escHtml(enz)}</b><button class="bswb-mini" data-close>✕</button></div>
        <svg viewBox="0 0 300 270" width="300" height="270" style="background:#010409;border-radius:4px">
          <rect x="10" y="10" width="220" height="250" fill="none" stroke="#21262d"/>
          <rect x="10" y="10" width="220" height="14" fill="#21262d"/>
          ${rows}
        </svg>
      </div>`;
    overlay.addEventListener('click', (e) => { if (e.target === overlay || e.target.closest('[data-close]')) overlay.remove(); });
    document.body.appendChild(overlay);
  }

  /* ══════════════════════════════════════════════════════════════════════════
     Export builders
  ══════════════════════════════════════════════════════════════════════════ */
  function toFasta() {
    const header = S.fastaHeader || 'sequence';
    return `>${header}\n${wrapLines(S.sequence, 60)}\n`;
  }

  function toGenBankLite() {
    const name = (S.fastaHeader || 'seq').replace(/\s+/g, '_').substring(0, 16);
    const now = new Date().toISOString().substring(0, 10).replace(/-/g, '-');
    const header = `LOCUS       ${name.padEnd(16)} ${String(S.sequence.length).padStart(10)} bp    DNA     linear   SYN ${now}
DEFINITION  ${S.fastaHeader || 'Synthetic construct'}
FEATURES             Location/Qualifiers
     source          1..${S.sequence.length}
                     /organism="synthetic DNA"
`;
    // ORIGIN
    const lower = S.sequence.toLowerCase();
    const lines = [];
    for (let i = 0; i < lower.length; i += 60) {
      const chunk = lower.substring(i, i + 60);
      const groups = chunk.match(/.{1,10}/g) || [];
      lines.push(`${String(i + 1).padStart(9)} ${groups.join(' ')}`);
    }
    return `${header}ORIGIN\n${lines.join('\n')}\n//\n`;
  }

  function toJSONReport() {
    const ra = RA();
    const report = {
      generatedAt: new Date().toISOString(),
      header: S.fastaHeader,
      alphabet: S.alphabet,
      length: S.sequence.length,
    };
    if (S.alphabet === 'dna' && ra?.analyzeSequence) {
      try { report.dna = ra.analyzeSequence(S.sequence); } catch {}
    }
    if (S.alphabet === 'protein') report.protein = proteinStats(S.sequence);
    return JSON.stringify(report, null, 2);
  }

  function toBioScriptSnippet() {
    const name = (S.fastaHeader || 'my_part').replace(/[^A-Za-z0-9_]/g, '_').substring(0, 24);
    if (S.alphabet === 'dna') {
      return `part ${name} {\n  type: "generic"\n  sequence: "${S.sequence}"\n}\n`;
    }
    return `protein ${name} {\n  sequence: "${S.sequence}"\n}\n`;
  }

  /* ══════════════════════════════════════════════════════════════════════════
     Math / biology helpers
  ══════════════════════════════════════════════════════════════════════════ */
  function proteinStats(p) {
    const ra = RA();
    const clean = p.replace(/\*/g, '').replace(/[^A-Z]/g, '');
    const composition = ra?.aaComposition ? ra.aaComposition(clean) : countLetters(clean);
    const aromatic = ['F','Y','W'].reduce((s, a) => s + (composition[a] || 0), 0);
    const aliphatic = aliphaticIndex(clean);
    const charge7 = netChargeAtPH(clean, 7);
    const instability = instabilityIndex(clean);
    return {
      length: clean.length,
      mw:  ra?.proteinMW ? ra.proteinMW(clean) : 0,
      pi:  ra?.proteinPI ? ra.proteinPI(clean) : 0,
      gravy: ra?.proteinGRAVY ? ra.proteinGRAVY(clean) : 0,
      ext280_red: ra?.proteinExtinction ? ra.proteinExtinction(clean) : 0,
      ext280_ox:  ra?.proteinExtinction ? ra.proteinExtinction(clean) + Math.floor((clean.match(/C/g)||[]).length / 2) * 125 : 0,
      composition,
      aromaticFrac: (aromatic / Math.max(1, clean.length)) * 100,
      aliphatic,
      charge7,
      instability,
    };
  }

  // Ikai 1980
  function aliphaticIndex(seq) {
    const len = seq.length; if (!len) return 0;
    const A = (seq.match(/A/g) || []).length / len;
    const V = (seq.match(/V/g) || []).length / len;
    const I = (seq.match(/I/g) || []).length / len;
    const L = (seq.match(/L/g) || []).length / len;
    const a = 2.9, b = 3.9;
    return (A + a * V + b * (I + L)) * 100;
  }

  function netChargeAtPH(seq, pH) {
    const PKA = { D: 3.65, E: 4.25, C: 8.33, Y: 10.07, K: 10.53, R: 12.48, H: 6.00, Nterm: 9.69, Cterm: 2.34 };
    const posCnt = { K: 0, R: 0, H: 0 };
    const negCnt = { D: 0, E: 0, C: 0, Y: 0 };
    for (const c of seq) {
      if (c in posCnt) posCnt[c]++;
      if (c in negCnt) negCnt[c]++;
    }
    let charge = 0;
    charge += 1 / (1 + Math.pow(10, pH - PKA.Nterm));
    for (const a in posCnt) charge += posCnt[a] / (1 + Math.pow(10, pH - PKA[a]));
    charge -= 1 / (1 + Math.pow(10, PKA.Cterm - pH));
    for (const a in negCnt) charge -= negCnt[a] / (1 + Math.pow(10, PKA[a] - pH));
    return charge;
  }

  // Guruprasad 1990 — simplified with major dipeptide penalties
  function instabilityIndex(seq) {
    if (seq.length < 2) return 0;
    const penalties = { // illustrative dipeptide weights (Guruprasad set, partial)
      WW: 1, CW: 1, PP: 20, LL: 1.0, CC: 20, KK: 1, RR: 1,
      WE: 1, EW: 1, EE: 1, WD: 1, DS: 1, SH: 1, GE: 0.3,
      PS: 20, SP: 20, YS: 1, PY: 20, HP: 20, PD: 20,
      NH: 1, HH: 1, KH: 1, EH: 1, LS: 1, MR: 1, RM: 1,
      PT: 20, TP: 20, EL: 1, LE: 1, LP: 20, PL: 20, QD: 1, DQ: 1,
    };
    let sum = 0;
    for (let i = 0; i < seq.length - 1; i++) {
      const d = seq.substring(i, i + 2);
      sum += penalties[d] ?? 0.2;
    }
    return 10 / seq.length * sum;
  }

  function countLetters(s) { const c = {}; for (const ch of s) c[ch] = (c[ch]||0)+1; return c; }

  function shannonEntropy(s) {
    const c = {}; let total = 0;
    for (const ch of s) { c[ch] = (c[ch]||0)+1; total++; }
    if (!total) return 0;
    let H = 0;
    for (const k in c) { const p = c[k]/total; H -= p * Math.log2(p); }
    return H;
  }

  function cpgOE(seq) {
    const Cn = (seq.match(/C/g)||[]).length;
    const Gn = (seq.match(/G/g)||[]).length;
    const CG = (seq.match(/CG/g)||[]).length;
    const denom = (Cn * Gn) / Math.max(1, seq.length);
    return denom > 0 ? CG / denom : 0;
  }

  function gcSlidingWindow(seq, window) {
    const w = Math.max(10, Math.min(window, seq.length));
    const out = [];
    const step = Math.max(1, Math.floor(w / 2));
    for (let i = 0; i + w <= seq.length; i += step) {
      const sub = seq.substring(i, i + w);
      out.push(((sub.match(/[GC]/g)||[]).length / w) * 100);
    }
    return { window: w, values: out };
  }

  function cumulativeGCSkew(seq) {
    let skew = 0, minV = 0, maxV = 0, minIdx = 0, maxIdx = 0;
    const values = [];
    for (let i = 0; i < seq.length; i++) {
      const c = seq[i];
      if (c === 'G') skew++;
      else if (c === 'C') skew--;
      values.push(skew);
      if (skew < minV) { minV = skew; minIdx = i + 1; }
      if (skew > maxV) { maxV = skew; maxIdx = i + 1; }
    }
    return { values, minIdx, maxIdx, minV, maxV };
  }

  function paintGcSkew() {
    const cnv = S.host?.querySelector('#bswbGcSkew'); if (!cnv) return;
    const seq = S.sequence; if (!seq) return;
    const skew = cumulativeGCSkew(seq);
    const W = cnv.width, H = cnv.height;
    const ctx = cnv.getContext('2d'); ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#010409'; ctx.fillRect(0, 0, W, H);
    const mid = H / 2;
    ctx.strokeStyle = '#30363d'; ctx.beginPath(); ctx.moveTo(0, mid); ctx.lineTo(W, mid); ctx.stroke();
    const absMax = Math.max(1, Math.max(Math.abs(skew.minV), Math.abs(skew.maxV)));
    ctx.strokeStyle = '#22d3ee'; ctx.beginPath();
    const N = skew.values.length;
    const step = Math.max(1, Math.floor(N / W));
    for (let i = 0, x = 0; i < N; i += step, x++) {
      const v = skew.values[i];
      const y = mid - (v / absMax) * (H / 2 - 4);
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // markers
    const markIdx = (idx, color, label) => {
      const x = (idx / N) * W;
      ctx.strokeStyle = color; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(x, 2); ctx.lineTo(x, H - 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = color; ctx.font = '9px monospace';
      ctx.fillText(label, Math.min(W - 30, x + 3), 12);
    };
    markIdx(skew.minIdx, '#3fb950', 'ori≈');
    markIdx(skew.maxIdx, '#d29922', 'ter≈');
  }

  function dinucTable(seq) {
    const out = {};
    for (let i = 0; i < seq.length - 1; i++) {
      const d = seq.substring(i, i + 2);
      out[d] = (out[d] || 0) + 1;
    }
    return out;
  }

  /* ─── Rendering bits shared ─────────────────────────────────────────────── */
  function metric(label, value) {
    return `<div class="bswb-metric"><span class="bswb-metric-val">${value}</span><span class="bswb-metric-lbl">${label}</span></div>`;
  }
  function renderEmpty(msg) { return `<div class="bswb-empty">${escHtml(msg)}</div>`; }

  function renderSeqBlock(seq, lineLen, kind) {
    const LINES_MAX = 40;
    const lines = [];
    for (let i = 0; i < seq.length; i += lineLen) {
      lines.push({ pos: i + 1, text: seq.substring(i, i + lineLen) });
      if (lines.length > LINES_MAX) break;
    }
    const truncated = seq.length > LINES_MAX * lineLen;
    return `
      <div class="bswb-card">
        <div class="bswb-card-title">Secuencia <small>(primeros ${Math.min(seq.length, LINES_MAX * lineLen).toLocaleString()} ${kind === 'AA' ? 'aa' : 'nt'})</small>
          <button class="bswb-mini" data-action="copy" data-text="${escAttr(seq)}">⎘</button>
          <button class="bswb-mini" data-action="fasta">FASTA</button>
          <button class="bswb-mini" data-action="rc" ${kind === 'AA' ? 'disabled' : ''}>⇌ RC</button>
        </div>
        <pre class="bswb-pre mono">${lines.map(l =>
          `<span class="bswb-pos">${String(l.pos).padStart(7, ' ')}</span>  ${kind === 'AA' ? colorProtein(l.text) : colorDNA(l.text)}`
        ).join('\n')}${truncated ? '\n…' : ''}</pre>
      </div>`;
  }

  function renderSparkline(values, color) {
    if (!values.length) return '';
    const max = Math.max(...values), min = Math.min(...values);
    const range = Math.max(1e-3, max - min);
    const W = 640, H = 44;
    const pts = values.map((v, i) => {
      const x = (i / Math.max(1, values.length - 1)) * W;
      const y = H - ((v - min) / range) * H;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    return `
      <svg class="bswb-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <polyline fill="none" stroke="${color || '#22d3ee'}" stroke-width="1.5" points="${pts}"/>
      </svg>
      <div class="bswb-spark-meta">min ${min.toFixed(1)}% · max ${max.toFixed(1)}% · n=${values.length}</div>`;
  }

  function renderAAComp(comp, total) {
    const aas = ['A','R','N','D','C','E','Q','G','H','I','L','K','M','F','P','S','T','W','Y','V'];
    return `<div class="bswb-aa-grid">${aas.map(a => {
      const n = comp[a] || 0;
      const pct = total ? (n / total * 100) : 0;
      return `<div class="bswb-aa-cell" title="${a}: ${n} (${pct.toFixed(1)}%)">
        <div class="bswb-aa-bar"><div class="bswb-aa-fill" style="height:${Math.min(100, pct * 5).toFixed(1)}%"></div></div>
        <div class="bswb-aa-lbl">${a}</div><div class="bswb-aa-val">${n}</div>
      </div>`;
    }).join('')}</div>`;
  }

  function colorDNA(s) {
    const cls = { A:'nA', C:'nC', G:'nG', T:'nT', U:'nT', N:'nN' };
    return s.split('').map(c => `<span class="${cls[c] || ''}">${c}</span>`).join('');
  }
  function colorProtein(s) {
    const polar = new Set(['S','T','N','Q','Y','C']);
    const nonp  = new Set(['A','V','L','I','M','F','W','P','G']);
    const acid  = new Set(['D','E']);
    const basic = new Set(['K','R','H']);
    return s.split('').map(c => {
      let cls = '';
      if (acid.has(c)) cls = 'pA';
      else if (basic.has(c)) cls = 'pB';
      else if (polar.has(c)) cls = 'pP';
      else if (nonp.has(c)) cls = 'pN';
      else if (c === '*') cls = 'pStop';
      return `<span class="${cls}">${c}</span>`;
    }).join('');
  }

  /* ─── Back-translation (E. coli top codons) ─────────────────────────────── */
  const BACK_TRANS_ECOLI = {
    A:'GCG',R:'CGT',N:'AAC',D:'GAT',C:'TGC',E:'GAA',Q:'CAG',G:'GGC',H:'CAT',
    I:'ATT',L:'CTG',K:'AAA',M:'ATG',F:'TTT',P:'CCG',S:'AGC',T:'ACC',W:'TGG',Y:'TAT',V:'GTG','*':'TAA',
  };
  function backTranslateCommon(p) {
    return p.split('').map(aa => BACK_TRANS_ECOLI[aa] || 'NNN').join('');
  }

  /* ─── Extract DNA from BioScript code ───────────────────────────────────── */
  function extractSequenceFromCode(code) {
    if (!code) return '';
    const m = code.match(/sequence\s*[:=]\s*"([^"]+)"/i);
    if (m) return m[1];
    const letters = code.replace(/[^A-Za-z]/g, '');
    if (letters.length >= 30) {
      const dnaR = (letters.match(/[ACGTUacgtu]/g) || []).length / letters.length;
      if (dnaR >= 0.9) return code;
    }
    return '';
  }

  /* ─── Small utils ───────────────────────────────────────────────────────── */
  function wrapLines(s, n) { const o=[]; for (let i=0;i<s.length;i+=n) o.push(s.substring(i,i+n)); return o.join('\n'); }
  function truncate(s, n) { return s.length > n ? s.substring(0, n - 1) + '…' : s; }
  function escHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  function escAttr(s) { return escHtml(s).replace(/'/g,'&#39;'); }

  /* ─── Samples ───────────────────────────────────────────────────────────── */
  const SAMPLES = {
    gfpDna: '>GFP_mRNA Aequorea victoria\n' +
      'ATGAGTAAAGGAGAAGAACTTTTCACTGGAGTTGTCCCAATTCTTGTTGAATTAGATGGT\n' +
      'GATGTTAATGGGCACAAATTTTCTGTCAGTGGAGAGGGTGAAGGTGATGCAACATACGGA\n' +
      'AAACTTACCCTTAAATTTATTTGCACTACTGGAAAACTACCTGTTCCATGGCCAACACTT\n' +
      'GTCACTACTTTCTCTTATGGTGTTCAATGCTTTTCAAGATACCCAGATCATATGAAACGG\n' +
      'CATGACTTTTTCAAGAGTGCCATGCCCGAAGGTTATGTACAGGAACGCACTATATCTTTC\n' +
      'AAAGATGACGGGAACTACAAGACACGTGCTGAAGTCAAGTTTGAAGGTGATACCCTTGTT\n' +
      'AATAGAATCGAGTTAAAAGGTATTGATTTTAAAGAAGATGGAAACATTCTTGGACACAAA\n' +
      'TTGGAATACAACTATAACTCACACAATGTATACATCATGGCAGACAAACAAAAGAATGGA\n' +
      'ATCAAAGTTAACTTCAAAATTAGACACAACATTGAAGATGGAAGCGTTCAACTAGCAGAC\n' +
      'CATTATCAACAAAATACTCCAATTGGCGATGGCCCTGTCCTTTTACCAGACAACCATTAC\n' +
      'CTGTCCACACAATCTGCCCTTTCGAAAGATCCCAACGAAAAGAGAGACCACATGGTCCTT\n' +
      'CTTGAGTTTGTAACAGCTGCTGGGATTACACATGGCATGGATGAACTATACAAATAA',
    gfpProt: '>GFP Aequorea victoria\n' +
      'MSKGEELFTGVVPILVELDGDVNGHKFSVSGEGEGDATYGKLTLKFICTTGKLPVPWPTLV\n' +
      'TTFSYGVQCFSRYPDHMKRHDFFKSAMPEGYVQERTISFKDDGNYKTRAEVKFEGDTLVN\n' +
      'RIELKGIDFKEDGNILGHKLEYNYNSHNVYIMADKQKNGIKVNFKIRHNIEDGSVQLADH\n' +
      'YQQNTPIGDGPVLLPDNHYLSTQSALSKDPNEKRDHMVLLEFVTAAGITHGMDELYK',
    puc19: '>pUC19_fragment\n' +
      'TCGCGCGTTTCGGTGATGACGGTGAAAACCTCTGACACATGCAGCTCCCGGAGACGGTCAC\n' +
      'AGCTTGTCTGTAAGCGGATGCCGGGAGCAGACAAGCCCGTCAGGGCGCGTCAGCGGGTGTT\n' +
      'GGCGGGTGTCGGGGCTGGCTTAACTATGCGGCATCAGAGCAGATTGTACTGAGAGTGCACC\n' +
      'ATATGCGGTGTGAAATACCGCACAGATGCGTAAGGAGAAAATACCGCATCAGGCGCCATTC\n' +
      'GCCATTCAGGCTGCGCAACTGTTGGGAAGGGCGATCGGTGCGGGCCTCTTCGCTATTACGC\n' +
      'CAGCTGGCGAAAGGGGGATGTGCTGCAAGGCGATTAAGTTGGGTAACGCCAGGGTTTTCCC\n' +
      'AGTCACGACGTTGTAAAACGACGGCCAGTGAATTCGAGCTCGGTACCCGGGGATCCTCTAG\n' +
      'AGTCGACCTGCAGGCATGCAAGCTTGGCGTAATCATGGTCATAGCTGTTTCCTGTGTGAAA',
  };

  /* ─── Styles ────────────────────────────────────────────────────────────── */
  function injectStyles() {
    if (document.getElementById('bio-sequence-workbench-styles')) return;
    const s = document.createElement('style');
    s.id = 'bio-sequence-workbench-styles';
    s.textContent = `
.bswb-root { padding: 8px; color: #e6edf3; font-size: 11px; }
.bswb-intake { background: linear-gradient(135deg, rgba(13,17,23,0.85) 0%, rgba(22,27,34,0.85) 100%);
  border: 1px solid #21262d; border-radius: 6px; padding: 8px; margin-bottom: 8px; position: relative; overflow: hidden; }
.bswb-intake::before { content:''; position:absolute; inset:0; background: linear-gradient(135deg, rgba(34,211,238,0.05), rgba(168,85,247,0.05)); pointer-events:none; }
.bswb-intake-head { display:flex; align-items:center; justify-content:space-between; margin-bottom: 6px; position:relative; }
.bswb-intake-title { font-weight:700; font-size:11px; color:#22d3ee; letter-spacing:0.4px; }
.bswb-badge-ng { background: linear-gradient(135deg,#22d3ee,#a855f7); color:#0d1117; padding:1px 6px; border-radius: 10px; font-size: 8px; font-weight: 800; letter-spacing: 1px; margin-left: 4px; vertical-align: middle; }
.bswb-intake-sub { color:#8b949e; font-size:10px; }
.bswb-input { width:100%; min-height:74px; max-height:220px; resize:vertical; background:#0d1117; color:#e6edf3;
  border:1px solid #30363d; border-radius:4px; padding:6px 8px; font-family:'Cascadia Code','JetBrains Mono',monospace; font-size:11px; outline:none; box-sizing:border-box; position:relative; }
.bswb-input:focus { border-color:#22d3ee; }
.bswb-input-sm { min-height: 52px; flex: 1; }
.bswb-file-hidden { display:none; }
.bswb-intake-actions { display:flex; flex-wrap:wrap; gap:4px; margin-top:6px; position:relative; }
.bswb-btn { background:#21262d; color:#e6edf3; border:1px solid #30363d; border-radius:4px; padding:4px 8px; font-size:10px; cursor:pointer; transition:all .12s; }
.bswb-btn:hover { background:#30363d; border-color:#484f58; }
.bswb-btn-primary { background: linear-gradient(135deg,#22d3ee 0%,#a855f7 100%); border:none; color:#0d1117; font-weight:700; }
.bswb-btn-primary:hover { filter: brightness(1.1); }
.bswb-btn-sm { padding:2px 6px; font-size:10px; }

.bswb-meta { display:flex; flex-wrap:wrap; gap:4px; padding:6px 2px; margin-bottom:6px; }
.bswb-meta-empty { color:#8b949e; text-align:center; padding:14px; font-size:11px; }
.bswb-mchip { background: rgba(34,211,238,0.08); border:1px solid rgba(34,211,238,0.25); color:#22d3ee;
  padding:2px 8px; border-radius:11px; font-size:10px; font-weight:600; font-family:'Cascadia Code',monospace; }
.bswb-mchip-dna { background:rgba(63,185,80,0.12); border-color:rgba(63,185,80,0.3); color:#3fb950; }
.bswb-mchip-prot { background:rgba(251,146,60,0.12); border-color:rgba(251,146,60,0.3); color:#fb923c; }
.bswb-mchip-name { background:rgba(168,85,247,0.08); border-color:rgba(168,85,247,0.25); color:#c084fc; max-width:220px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }

.bswb-tabs { display:flex; gap:2px; border-bottom:1px solid #21262d; margin-bottom:8px; overflow-x:auto; }
.bswb-tab { background:transparent; border:none; color:#8b949e; padding:6px 10px; font-size:10px; font-weight:600; cursor:pointer; border-bottom:2px solid transparent; white-space:nowrap; letter-spacing:0.3px; text-transform:uppercase; }
.bswb-tab:hover { color:#e6edf3; }
.bswb-tab.is-active { color:#22d3ee; border-bottom-color:#22d3ee; }
.bswb-tab-icon { margin-right:4px; }

.bswb-body { min-height: 220px; }
.bswb-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px; }
.bswb-lbl { color:#8b949e; font-size:10px; text-transform:uppercase; letter-spacing:0.3px; }
.bswb-row-hint { color:#8b949e; font-size:10px; flex:1; text-align:right; }
.bswb-num, .bswb-sel { background:#0d1117; color:#e6edf3; border:1px solid #30363d; border-radius:3px; padding:3px 6px; font-size:10px; font-family:'Cascadia Code',monospace; }
.bswb-num { width:70px; } .bswb-num-sm { width:48px; }
.bswb-check { color:#8b949e; font-size:10px; display:inline-flex; align-items:center; gap:4px; }

.bswb-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(92px, 1fr)); gap:6px; margin-bottom:8px; }
.bswb-grid-2 { grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); }
.bswb-metric { background:rgba(13,17,23,0.6); border:1px solid #21262d; border-radius:5px; padding:6px; text-align:center; }
.bswb-metric-val { display:block; font-size:14px; font-weight:700; color:#e6edf3; font-family:'Cascadia Code',monospace; }
.bswb-metric-lbl { font-size:9px; color:#8b949e; text-transform:uppercase; letter-spacing:0.3px; }

.bswb-card { background:rgba(13,17,23,0.6); border:1px solid #21262d; border-radius:6px; padding:8px; margin-bottom:8px; }
.bswb-card-title { font-weight:700; font-size:10px; color:#8b949e; text-transform:uppercase; letter-spacing:0.4px; margin-bottom:6px; display:flex; align-items:center; gap:6px; }
.bswb-card-title small { color:#484f58; font-weight:500; text-transform:none; letter-spacing:0; }

.bswb-mini { background:#21262d; color:#c9d1d9; border:1px solid #30363d; border-radius:3px; padding:1px 6px; font-size:10px; cursor:pointer; margin-left:auto; }
.bswb-mini + .bswb-mini { margin-left:4px; }
.bswb-mini:hover { background:#30363d; }
.bswb-mini:disabled { opacity:.4; cursor:not-allowed; }
.bswb-flash { background:#3fb950 !important; color:#0d1117 !important; }

.bswb-table { width:100%; border-collapse:collapse; font-size:10px; }
.bswb-table th { text-align:left; color:#8b949e; font-weight:600; padding:4px 6px; border-bottom:1px solid #21262d; font-size:9px; text-transform:uppercase; letter-spacing:0.3px; }
.bswb-table td { padding:4px 6px; border-bottom:1px solid rgba(33,38,45,0.5); color:#e6edf3; }
.bswb-table tr:hover td { background:rgba(34,211,238,0.04); }
.bswb-row-good td { background:rgba(63,185,80,0.05); }
.bswb-row-bad  td { background:rgba(248,81,73,0.07); }
.bswb-trunc { max-width:240px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.mono { font-family:'Cascadia Code','JetBrains Mono',monospace; }

.bswb-dinuc td { text-align:center; font-family:'Cascadia Code',monospace; }
.bswb-dinuc th { text-align:center; }

.bswb-pre { background:#010409; border:1px solid #21262d; border-radius:4px; padding:8px; font-size:11px; line-height:1.5; white-space:pre; overflow-x:auto; margin:0; max-height:300px; }
.bswb-pos { color:#484f58; user-select:none; }

.bswb-protein { background:#010409; border:1px solid #21262d; border-radius:4px; padding:8px; font-size:11px; line-height:1.6; word-break:break-all; max-height:260px; overflow-y:auto; }
.bswb-primer { background:#010409; border:1px solid rgba(34,211,238,0.3); border-radius:4px; padding:8px; font-size:12px; color:#22d3ee; word-break:break-all; }
.bswb-metrics-inline { display:flex; gap:10px; flex-wrap:wrap; margin-top:6px; font-size:10px; color:#8b949e; }
.bswb-metrics-inline b { color:#e6edf3; }

.bswb-qc { display:flex; flex-wrap:wrap; gap:12px; font-size:11px; }
.bswb-qc-item { color:#8b949e; }
.bswb-qc-item b { color:#e6edf3; }
.bswb-good { color:#3fb950 !important; }
.bswb-warn { color:#d29922 !important; }
.bswb-bad  { color:#f85149 !important; }
.bswb-bignum { font-size:26px; font-weight:800; text-align:center; padding:6px; font-family:'Cascadia Code',monospace; }

.bswb-empty { text-align:center; color:#8b949e; padding:24px 10px; font-size:11px; background:rgba(13,17,23,0.4); border:1px dashed #30363d; border-radius:6px; }
.bswb-empty-inline { color:#8b949e; font-size:10px; padding:4px 2px; }

.bswb-spark { width:100%; height:44px; background:#010409; border:1px solid #21262d; border-radius:4px; }
.bswb-spark-meta { font-size:9px; color:#8b949e; text-align:right; margin-top:2px; }

.bswb-canvas { width:100%; height:auto; background:#010409; border:1px solid #21262d; border-radius:4px; display:block; }

.bswb-aa-grid { display:grid; grid-template-columns:repeat(10, 1fr); gap:3px; }
.bswb-aa-cell { text-align:center; }
.bswb-aa-bar { height:30px; background:rgba(13,17,23,0.6); border:1px solid #21262d; border-radius:2px; position:relative; display:flex; align-items:flex-end; }
.bswb-aa-fill { width:100%; background:linear-gradient(180deg,#22d3ee,#a855f7); border-radius:1px; }
.bswb-aa-lbl { font-size:9px; color:#e6edf3; font-weight:700; margin-top:1px; font-family:'Cascadia Code',monospace; }
.bswb-aa-val { font-size:8px; color:#8b949e; }

.bswb-framemap { width:100%; height:auto; background:#010409; border:1px solid #21262d; border-radius:4px; }

.nA { color:#3fb950; } .nC { color:#58a6ff; } .nG { color:#d29922; } .nT { color:#f85149; } .nN { color:#6e7681; }
.pA { color:#f85149; } .pB { color:#58a6ff; } .pP { color:#22d3ee; } .pN { color:#d29922; } .pStop { color:#fb923c; font-weight:700; }

.bswb-score { position:relative; background:#21262d; border-radius:10px; height:14px; width:90px; overflow:hidden; }
.bswb-score-fill { background: linear-gradient(90deg,#f85149 0%,#d29922 50%,#3fb950 100%); height:100%; }
.bswb-score span { position:absolute; inset:0; font-size:9px; text-align:center; line-height:14px; color:#0d1117; font-weight:700; }
.bswb-pam { color:#a855f7; }

.bswb-ss-legend { display:flex; gap:6px; margin-bottom:4px; }
.bswb-ss-chip { font-size:10px; padding:2px 6px; border-radius:10px; background:#21262d; color:#e6edf3; }
.bswb-ss-chip.ss-H { background: rgba(248,81,73,0.15); color:#f85149; }
.bswb-ss-chip.ss-E { background: rgba(88,166,255,0.15); color:#58a6ff; }
.bswb-ss-chip.ss-C { background: rgba(139,148,158,0.15); color:#8b949e; }
.bswb-ss-track { display:flex; height:14px; background:#010409; border:1px solid #21262d; border-radius:3px; overflow:hidden; }
.bswb-ss-px { flex:1 1 1px; min-width:1px; }
.bswb-ss-px.ss-H { background:#f85149; }
.bswb-ss-px.ss-E { background:#58a6ff; }
.bswb-ss-px.ss-C { background:#30363d; }

.bswb-list { margin:0; padding-left: 18px; color:#e6edf3; }
.bswb-list li { margin: 2px 0; }

.bswb-exp-grid { display:grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap:6px; }

.bswb-modal { position: fixed; inset: 0; background: rgba(0,0,0,0.6); display:flex; align-items:center; justify-content:center; z-index: 9999; }
.bswb-modal-card { background:#0d1117; border:1px solid #30363d; border-radius:8px; padding:12px; }
.bswb-modal-head { display:flex; align-items:center; justify-content:space-between; margin-bottom:6px; color:#e6edf3; font-size:12px; }

#bswb-toast-layer { position: fixed; right: 18px; bottom: 18px; display:flex; flex-direction:column; gap:6px; z-index:10000; pointer-events:none; }
.bswb-toast { background:#0d1117; border:1px solid #30363d; color:#e6edf3; padding:8px 14px; font-size:11px; border-radius:6px;
  box-shadow: 0 6px 24px rgba(0,0,0,0.5); opacity:0; transform: translateY(6px); transition: opacity .18s ease, transform .18s ease; font-family:'Cascadia Code',monospace; max-width:320px; pointer-events:auto; }
.bswb-toast-in { opacity:1; transform:translateY(0); }
.bswb-toast-ok   { border-left:3px solid #3fb950; }
.bswb-toast-warn { border-left:3px solid #d29922; }
.bswb-toast-bad  { border-left:3px solid #f85149; }
    `;
    document.head.appendChild(s);
  }

  /* ─── Public API ────────────────────────────────────────────────────────── */
  window.BioSequenceWorkbench = {
    mount, setSequence, getSequence,
    ingest: (raw) => { ingest(raw); render(); },
    injectStyles,
  };

})();
