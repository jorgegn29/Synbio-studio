/* Dam/Dcm methylation versus restriction sites.
   A plasmid prepared in a Dam+ Dcm+ E. coli often refuses the enzyme the
   map predicted, or DpnI is asked to cut DNA that was never methylated.
   This module only reports that. It does not rewrite a sequence.

   Sequences are the literals the repo already parses:
   - `sequence name = "ATGC..."` and `sequence: "ATGC..."` (client/README,
     codon-harmonization-core, transcription-interference-core)
   - the same forms with `cds`
   - `data: "ATGC..."` inside a `sequence name { }` block
     (client/snippets/bioscript.json, Sequence Annotation)
   - `part id role order LEFT SEQUENCE RIGHT` inside `assembly { }`
     (synbio-build-engine extractAssemblyInputs)
   Comments (`//` and block comments) are blanked before those reads.

   Host lines are `organism:`, `host:`, and `codon_host:` (codon-harmonization
   and the canvas files). Dam and Dcm are applied only for E. coli names the
   repo already uses (K-12, BL21, DH5α, MG1655, and the Escherichia aliases).
   NEB: almost every cloning strain is Dam+ Dcm+. A token `dam-` or `dcm-`
   on that host turns the corresponding methylase off. Yeast, gram-positive,
   mammalian, and plant names in the repo do not get blocking warnings.

   Enzymes come from syntax that already exists:
   - `enzyme:` inside bench, plan, assembly, or verify (bench-capability-core
     and the Golden Gate snippet)
   - `digest EcoRI+XbaI` inside verify (assembly-screening-core parseVerify)
   - `aliquot <µL> <enzyme>` inside plan
   - enzyme ids in desktop/lab.capabilities.json whose names are in the
     table below
   If the design names none of those table enzymes, sites of the blocked
   enzymes are reported as I-METH, not as a digest error.

   Overlap rules are the NEB/REBASE contexts, not "the motif sits somewhere
   nearby". A palindromic site is affected at either end (NEB: ClaI is
   blocked at GATCGAT and at ATCGATC). Each literal is scanned on the
   strand as written; the sites below are palindromes, so the complementary
   strand is the same string. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MethylationSensitivityCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const NEB_DAM = 'NEB, Dam and Dcm Methylases of E. coli (table data from REBASE)';
  const NEB_CHART = 'NEB, Dam, Dcm and CpG Methylation selection chart';
  const NEB_FAQ = 'NEB FAQ, difference between DpnI, DpnII, MboI, and Sau3AI';
  const NEB_DPNI = 'NEB DpnI (R0176) product notes';
  const STRAIN = 'Prepara el plásmido en una cepa dam-/dcm- (NEB #C2925).';

  const RULES = [
    {
      enzyme: 'XbaI',
      site: 'TCTAGA',
      effect: 'blocked',
      methylase: 'Dam',
      motif: 'GATC',
      citation: NEB_DAM + ': XbaI blocked by overlapping Dam, context TCTAGA TC; both ends of a palindrome. ' + NEB_CHART + ': XbaI Dam blocked by overlapping.',
      suggestion: STRAIN,
      overlap: function (dna, at) {
        return dna.slice(at + 6, at + 8) === 'TC' || dna.slice(Math.max(0, at - 2), at) === 'GA';
      },
      context: function (dna, at) {
        if (dna.slice(at + 6, at + 8) === 'TC') return dna.slice(at, at + 8);
        return dna.slice(Math.max(0, at - 2), at + 6);
      },
    },
    {
      enzyme: 'ClaI',
      site: 'ATCGAT',
      effect: 'blocked',
      methylase: 'Dam',
      motif: 'GATC',
      citation: NEB_DAM + ': ClaI is blocked by Dam methylation at GATCGAT and ATCGATC. ' + NEB_CHART + ': ClaI Dam blocked by overlapping.',
      suggestion: STRAIN + ' BspDI reconoce el mismo sitio y NEB también lo lista bloqueado por Dam.',
      overlap: function (dna, at) {
        return dna[at + 6] === 'C' || dna[at - 1] === 'G';
      },
      context: function (dna, at) {
        if (dna[at + 6] === 'C') return dna.slice(at, at + 7);
        return dna.slice(Math.max(0, at - 1), at + 6);
      },
    },
    {
      enzyme: 'BclI',
      site: 'TGATCA',
      effect: 'blocked',
      methylase: 'Dam',
      motif: 'GATC',
      citation: NEB_CHART + ': BclI (T/GATCA) Dam blocked. ' + NEB_DAM + ' lists TGATCA and the Dam− preparation used so BclI can cut.',
      suggestion: 'Prepara el plásmido en una cepa dam- (NEB #C2925): BclI no corta TGATCA metilado por Dam.',
    },
    {
      enzyme: 'MboI',
      site: 'GATC',
      effect: 'blocked',
      methylase: 'Dam',
      motif: 'GATC',
      citation: NEB_DAM + ': plasmid DNA from Dam+ E. coli is completely resistant to MboI. ' + NEB_CHART + ': MboI Dam blocked. ' + NEB_FAQ + '.',
      suggestion: 'Usa Sau3AI, que corta GATC con o sin metilación Dam, o prepara el plásmido en una cepa dam-.',
    },
    {
      enzyme: 'DpnII',
      site: 'GATC',
      effect: 'blocked',
      methylase: 'Dam',
      motif: 'GATC',
      citation: NEB_CHART + ': DpnII Dam blocked. ' + NEB_FAQ + ': DpnII cleaves GATC that lacks Dam methylation and is blocked by complete Dam methylation.',
      suggestion: 'Usa Sau3AI, que corta GATC con o sin metilación Dam, o prepara el plásmido en una cepa dam-.',
    },
    {
      enzyme: 'EcoRII',
      site: 'CCWGG',
      effect: 'blocked',
      methylase: 'Dcm',
      motif: 'CCWGG',
      citation: 'REBASE EcoRII recognizes ^CCWGG. Thermo Scientific EcoRII (ER1921): blocked by Dcm methylation (Dcm methylation-sensitive). ' + NEB_CHART + ': BstNI (CC/WGG) is not sensitive to Dcm.',
      suggestion: 'Usa BstNI, que reconoce CCWGG y NEB la lista como no sensible a Dcm, o prepara el plásmido en una cepa dcm-.',
    },
    {
      enzyme: 'PspGI',
      site: 'CCWGG',
      effect: 'blocked',
      methylase: 'Dcm',
      motif: 'CCWGG',
      citation: NEB_CHART + ': PspGI (/CCWGG) Dcm blocked. BstNI (CC/WGG) is not sensitive to Dcm.',
      suggestion: 'Usa BstNI, que reconoce CCWGG y NEB la lista como no sensible a Dcm, o prepara el plásmido en una cepa dcm-.',
    },
    {
      enzyme: 'DpnI',
      site: 'GATC',
      effect: 'requires',
      methylase: 'Dam',
      motif: 'GATC',
      citation: NEB_FAQ + ': DpnI cleaves only fully Dam-methylated GATC (hemi-methylated sites are cut much more slowly). ' + NEB_DPNI + ': cleaves only when its recognition site is methylated; DNA from a dam+ strain is the substrate.',
      suggestion: 'DpnI solo corta GATC metilado por Dam. Prepara el ADN en una cepa dam+ de E. coli, o usa Sau3AI si necesitas cortar GATC sin metilación.',
    },
    {
      enzyme: 'EcoRI',
      site: 'GAATTC',
      effect: 'insensitive',
      methylase: null,
      motif: null,
      citation: NEB_CHART + ': EcoRI Dam not sensitive, Dcm not sensitive.',
      suggestion: '',
    },
    {
      enzyme: 'BamHI',
      site: 'GGATCC',
      effect: 'insensitive',
      methylase: null,
      motif: null,
      citation: NEB_CHART + ': BamHI Dam not sensitive, Dcm not sensitive, CpG not sensitive. ' + NEB_DAM + ' lists BamHI under not blocked by overlapping Dam, even though GGATCC contains GATC.',
      suggestion: '',
    },
    {
      enzyme: 'HindIII',
      site: 'AAGCTT',
      effect: 'insensitive',
      methylase: null,
      motif: null,
      citation: NEB_CHART + ': HindIII Dam not sensitive, Dcm not sensitive, CpG not sensitive.',
      suggestion: '',
    },
    {
      enzyme: 'Sau3AI',
      site: 'GATC',
      effect: 'insensitive',
      methylase: null,
      motif: null,
      citation: NEB_CHART + ': Sau3AI Dam not sensitive. ' + NEB_FAQ + ': Sau3AI cleaves GATC regardless of Dam methylation.',
      suggestion: '',
    },
    {
      enzyme: 'BstNI',
      site: 'CCWGG',
      effect: 'insensitive',
      methylase: null,
      motif: null,
      citation: NEB_CHART + ': BstNI (CC/WGG) Dam not sensitive, Dcm not sensitive. ' + NEB_DAM + ' lists BstNI under not blocked by overlapping Dcm.',
      suggestion: '',
    },
  ];

  const BY_KEY = Object.create(null);
  RULES.forEach(function (rule) {
    BY_KEY[canon(rule.enzyme)] = rule;
  });

  function emptyReport() {
    return { sequences: [], enzymes: [], host: null, diagnostics: [], named: false };
  }

  function uncomment(text) {
    const src = String(text || '').replace(/\r/g, '');
    let out = '';
    let i = 0;
    let quote = null;
    while (i < src.length) {
      const ch = src[i];
      const next = src[i + 1];
      if (quote) {
        out += ch;
        if (ch === quote) quote = null;
        i += 1;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        out += ch;
        i += 1;
        continue;
      }
      if (ch === '/' && next === '/') {
        while (i < src.length && src[i] !== '\n') {
          out += ' ';
          i += 1;
        }
        continue;
      }
      if (ch === '/' && next === '*') {
        out += '  ';
        i += 2;
        while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
          out += src[i] === '\n' ? '\n' : ' ';
          i += 1;
        }
        if (i < src.length) {
          out += '  ';
          i += 2;
        }
        continue;
      }
      out += ch;
      i += 1;
    }
    return out;
  }

  function cleanToken(raw) {
    return String(raw || '').trim().replace(/[,;]+$/g, '').replace(/^["']+|["']+$/g, '').trim();
  }

  function foldHost(token) {
    return String(token || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  function canon(name) {
    return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '').replace(/hfv2$/, '').replace(/hf$/, '');
  }

  function looksLikeEnzyme(name) {
    return /^[A-Za-z][A-Za-z0-9-]*$/.test(String(name || ''));
  }

  function ruleFor(name) {
    return BY_KEY[canon(name)] || null;
  }

  function siteLength(rule) {
    return rule.site === 'CCWGG' ? 5 : rule.site.length;
  }

  function siteAt(dna, at, rule) {
    if (rule.site === 'CCWGG') {
      const chunk = dna.slice(at, at + 5);
      return chunk.length === 5
        && chunk[0] === 'C'
        && chunk[1] === 'C'
        && (chunk[2] === 'A' || chunk[2] === 'T')
        && chunk[3] === 'G'
        && chunk[4] === 'G';
    }
    return dna.slice(at, at + rule.site.length) === rule.site;
  }

  function hitsFor(dna, rule) {
    const found = [];
    const n = siteLength(rule);
    if (!dna || dna.length < n) return found;
    for (let i = 0; i <= dna.length - n; i += 1) {
      if (!siteAt(dna, i, rule)) continue;
      if (rule.overlap && !rule.overlap(dna, i)) continue;
      found.push({
        index: i,
        position: i + 1,
        site: dna.slice(i, i + n),
        context: rule.context ? rule.context(dna, i) : dna.slice(i, i + n),
      });
    }
    return found;
  }

  function classifyHost(token) {
    const raw = cleanToken(token);
    if (!raw) return null;
    const folded = foldHost(raw);
    const damOff = /dam\s*[-−]/i.test(raw) || /\bdam\s*(minus|negative|neg)\b/i.test(raw);
    const dcmOff = /dcm\s*[-−]/i.test(raw) || /\bdcm\s*(minus|negative|neg)\b/i.test(raw);
    const ecoli = folded.includes('escherichia')
      || folded.includes('ecoli')
      || folded === 'k12'
      || folded === 'mg1655'
      || folded === 'bl21'
      || folded === 'bl21de3'
      || folded === 'dh5alpha'
      || folded === 'dh5a';
    if (ecoli) {
      return {
        token: raw,
        kind: 'methylating',
        dam: !damOff,
        dcm: !dcmOff,
      };
    }
    const non = ['cerevisiae', 'yeast', 's288c', 'pastoris', 'subtilis', 'glutamicum', 'lactis', 'cho', 'hek293', 'human', 'sapiens', 'thaliana', 'benthamiana', 'griseus'];
    if (non.some(function (stem) { return folded.includes(stem); })) {
      return { token: raw, kind: 'non-methylating', dam: false, dcm: false };
    }
    return { token: raw, kind: 'other', dam: false, dcm: false };
  }

  function chooseHost(hosts, line) {
    if (!hosts.length) return null;
    let before = null;
    let after = null;
    hosts.forEach(function (host) {
      if (host.line <= line) before = host;
      else if (!after) after = host;
    });
    return before || after;
  }

  function compactDna(raw) {
    return String(raw || '').toUpperCase().replace(/\s+/g, '').replace(/U/g, 'T');
  }

  function pushEnzyme(list, name, line) {
    if (!looksLikeEnzyme(name)) return;
    list.push({ name: name, line: line, key: canon(name) });
  }

  function enzymeTokens(blob) {
    return String(blob || '').split(/[+,]/).map(function (item) {
      return item.trim().split(/\s+/)[0];
    }).filter(looksLikeEnzyme);
  }

  function bundledStock() {
    if (typeof require !== 'function') return [];
    try {
      const manifest = require('../../lab.capabilities.json');
      const stock = manifest && Array.isArray(manifest.stock) ? manifest.stock : [];
      return stock.filter(function (item) {
        const kind = String(item.kind || 'reagent').toLowerCase();
        return kind === 'enzyme' && Number(item.quantity) > 0 && looksLikeEnzyme(item.id);
      }).map(function (item) {
        return { name: item.id, line: null, key: canon(item.id), stock: true };
      });
    } catch (_) {
      return [];
    }
  }

  function parseSource(text) {
    const source = uncomment(text);
    const lines = source.split('\n');
    const sequences = [];
    const hosts = [];
    const declared = [];
    let depth = 0;
    const stack = [];
    const sequenceRe = /\b(sequence|cds)(?:\s+([A-Za-z_][\w]*))?\s*[:=]\s*["']([ACGTUacgtu\s]+)["']/gi;
    const hostRe = /^(organism|host|codon_host)\s*:\s*(.+)$/i;
    const blocks = { bench: true, plan: true, assembly: true, verify: true, sequence: true, circuit: true, plasmid: true };

    function current() {
      return stack.length ? stack[stack.length - 1].kind : '';
    }

    lines.forEach(function (line, index) {
      const lineNo = index + 1;
      const trimmed = line.trim();
      const hostMatch = trimmed.match(hostRe);
      if (hostMatch) {
        const classified = classifyHost(hostMatch[2]);
        if (classified) hosts.push({ line: lineNo, host: classified });
      }

      let match;
      sequenceRe.lastIndex = 0;
      while ((match = sequenceRe.exec(line))) {
        const dna = compactDna(match[3]);
        if (dna) {
          sequences.push({
            name: match[2] || 'sequence',
            dna: dna,
            line: lineNo,
          });
        }
      }

      const headerMatch = line.match(/^\s*([A-Za-z_][\w]*)\b/);
      const header = headerMatch ? headerMatch[1].toLowerCase() : '';
      const opens = (line.match(/\{/g) || []).length;
      const closes = (line.match(/\}/g) || []).length;
      const active = (header && opens && blocks[header]) ? header : current();

      if (active === 'sequence') {
        const data = line.match(/\bdata\s*:\s*["']([ACGTUacgtu\s]+)["']/i);
        if (data) {
          const dna = compactDna(data[1]);
          if (dna) sequences.push({ name: 'sequence', dna: dna, line: lineNo });
        }
      }

      if (active === 'assembly') {
        const part = line.match(/\bpart\s+(\S+)\s+\S+\s+\d+\s+[ACGT]+\s+([ACGT]+)\s+[ACGT]+/i);
        if (part) {
          const dna = compactDna(part[2]);
          if (dna) sequences.push({ name: part[1], dna: dna, line: lineNo });
        }
      }

      if (active === 'verify') {
        const digest = line.match(/\bdigest\s+([A-Za-z0-9+,\s-]+)/i);
        if (digest) enzymeTokens(digest[1]).forEach(function (name) { pushEnzyme(declared, name, lineNo); });
      }

      if (active === 'bench' || active === 'plan' || active === 'assembly' || active === 'verify') {
        const enzyme = line.match(/\benzyme\s*:\s*["']?([A-Za-z][A-Za-z0-9-]*)/i);
        if (enzyme) pushEnzyme(declared, enzyme[1], lineNo);
      }

      if (active === 'plan') {
        const aliquot = line.match(/\baliquot\s+[0-9.]+\s*(?:uL|µL|ul)?\s+([A-Za-z][A-Za-z0-9-]*)/i);
        if (aliquot) pushEnzyme(declared, aliquot[1], lineNo);
      }

      if (header && opens && blocks[header]) stack.push({ kind: header, depth: depth + 1 });
      depth += opens - closes;
      if (depth < 0) depth = 0;
      while (stack.length && stack[stack.length - 1].depth > depth) stack.pop();
    });

    return { sequences: sequences, hosts: hosts, declared: declared };
  }

  function uniqueEnzymes(list) {
    const seen = new Set();
    const out = [];
    list.forEach(function (item) {
      if (!item || seen.has(item.key)) return;
      seen.add(item.key);
      out.push(item);
    });
    return out;
  }

  function diagnostic(code, severity, message, line, extra) {
    return Object.assign({
      code: code,
      severity: severity,
      message: message,
      line: line || 1,
    }, extra || {});
  }

  function blockedMessage(code, hit, seq, host, rule) {
    const where = host && host.token ? ' en el huésped ' + host.token : '';
    const lead = code === 'I-METH'
      ? 'I-METH: sin enzima declarada, '
      : 'W-METH-BLOCKED: ';
    const tail = code === 'I-METH'
      ? ' Es informativo, no un error de digestión: en ' + (host ? host.token : 'ese huésped') + ' el sitio quedaría bloqueado si se digiere con ' + rule.enzyme + '.'
      : ' El corte queda bloqueado.';
    return lead + rule.enzyme + ' en la posición ' + hit.position + ' de ' + seq.name
      + ' (' + hit.site + ') está afectado por ' + rule.motif + ' metilado por ' + rule.methylase
      + ' (contexto ' + hit.context + ')' + where + '.' + tail + ' ' + rule.suggestion
      + ' Fuente: ' + rule.citation;
  }

  function dpniMessage(hit, seq, host, rule) {
    return 'W-METH-DPNI: DpnI en la posición ' + hit.position + ' de ' + seq.name
      + ' (GATC) requiere GATC metilado por Dam y el huésped ' + host.token
      + ' no metila Dam. ' + rule.suggestion + ' Fuente: ' + rule.citation;
  }

  function hostNotice(line) {
    return diagnostic(
      'I-METH',
      'info',
      'I-METH: el resultado depende del huésped y no hay organism, host ni codon_host. No se emite bloqueo Dam/Dcm. Fuente: NEB, casi todas las cepas de clonación de E. coli son Dam+ Dcm+.',
      line,
      { enzyme: null, position: null, motif: null },
    );
  }

  function methylaseOn(host, rule) {
  if (!host || !rule.methylase) return false;
  if (rule.methylase === 'Dam') return host.dam === true;
  if (rule.methylase === 'Dcm') return host.dcm === true;
  return false;
}

function mattersWithoutHost(sequences, enzymes) {
  const namedSensitive = enzymes.some(function (item) {
    if (item.stock) return false;
    const rule = ruleFor(item.name);
    return rule && rule.effect !== 'insensitive';
  });
  if (namedSensitive) return true;
  return sequences.some(function (seq) {
    return RULES.some(function (rule) {
      if (rule.effect === 'insensitive') return false;
      return hitsFor(seq.dna, rule).length > 0;
    });
  });
}

function analyze(model) {
  const sequences = model.sequences || [];
  const enzymes = model.enzymes || [];
  const designDeclared = enzymes.filter(function (item) { return !item.stock; });
  const tableFromDesign = designDeclared.filter(function (item) { return ruleFor(item.name); });
  const tableFromStock = enzymes.filter(function (item) { return item.stock && ruleFor(item.name); });
  const committed = tableFromDesign.length > 0 || tableFromStock.length > 0;
  const infoScan = designDeclared.length === 0 && tableFromStock.length === 0;
  const missingHost = sequences.some(function (seq) { return !seq.host; });

  if (missingHost && mattersWithoutHost(sequences, enzymes)) {
    const line = (sequences[0] && sequences[0].line) || (designDeclared[0] && designDeclared[0].line) || 1;
    return {
      sequences: sequences,
      enzymes: enzymes,
      host: null,
      named: committed,
      diagnostics: [hostNotice(line)],
    };
  }

  const relevant = uniqueEnzymes(tableFromDesign.concat(tableFromStock));
  const diagnostics = [];
  sequences.forEach(function (seq) {
    const host = seq.host;
    if (!host || host.kind === 'other') return;
    const rules = committed
      ? relevant.map(function (item) { return ruleFor(item.name); }).filter(Boolean)
      : (infoScan && host.kind === 'methylating'
        ? RULES.filter(function (rule) { return rule.effect === 'blocked' && methylaseOn(host, rule); })
        : []);
    rules.forEach(function (rule) {
      if (rule.effect === 'blocked' && host.kind === 'methylating' && methylaseOn(host, rule)) {
        const code = committed ? 'W-METH-BLOCKED' : 'I-METH';
        const severity = committed ? 'warning' : 'info';
        hitsFor(seq.dna, rule).forEach(function (hit) {
          diagnostics.push(diagnostic(code, severity, blockedMessage(code, hit, seq, host, rule), seq.line, {
            enzyme: rule.enzyme,
            position: hit.position,
            motif: rule.motif,
            citation: rule.citation,
          }));
        });
      }
      if (rule.effect === 'requires' && committed && !host.dam && (host.kind === 'non-methylating' || host.kind === 'methylating')) {
        hitsFor(seq.dna, rule).forEach(function (hit) {
          diagnostics.push(diagnostic('W-METH-DPNI', 'warning', dpniMessage(hit, seq, host, rule), seq.line, {
            enzyme: 'DpnI',
            position: hit.position,
            motif: 'GATC',
            citation: rule.citation,
          }));
        });
      }
    });
  });

  return {
    sequences: sequences,
    enzymes: enzymes,
    host: sequences.length && sequences[0].host ? sequences[0].host : null,
    named: committed,
    diagnostics: diagnostics,
  };
}

  function evaluateSource(text, options) {
    if (typeof text !== 'string') return emptyReport();
    const parsed = parseSource(text);
    const stock = (options && Array.isArray(options.stock)) ? options.stock.map(function (name) {
      return { name: name, line: null, key: canon(name), stock: true };
    }) : bundledStock();
    const enzymes = uniqueEnzymes(parsed.declared.concat(stock));
    const sequences = parsed.sequences.map(function (seq) {
      const chosen = chooseHost(parsed.hosts, seq.line);
      return {
        name: seq.name,
        dna: seq.dna,
        line: seq.line,
        host: chosen ? chosen.host : null,
      };
    });
    if (!sequences.length && !parsed.declared.length) return emptyReport();
    return analyze({ sequences: sequences, enzymes: enzymes });
  }

  return {
    RULES: RULES,
    evaluateSource: evaluateSource,
    classifyHost: classifyHost,
    canon: canon,
  };
});
