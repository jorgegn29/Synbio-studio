/**
 * sbol-export.js — Real SBOL3 RDF/XML export for SynBio Studio
 * Generates valid SBOL 3.0.1 documents following the specification
 * Reference: https://sbolstandard.org/docs/SBOL3.0.1specification.pdf
 */
'use strict';

const SBOLExport = (function () {

  // SBOL3 namespace URIs
  const NS = {
    sbol: 'http://sbols.org/v3#',
    rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
    xsd: 'http://www.w3.org/2001/XMLSchema#',
    dcterms: 'http://purl.org/dc/terms/',
    prov: 'http://www.w3.org/ns/prov#',
    om: 'http://www.ontology-of-units-of-measure.org/resource/om-2/',
    so: 'http://identifiers.org/SO:',
    sbo: 'http://identifiers.org/SBO:',
  };

  // Sequence Ontology terms for SBOL component types
  const SO_TYPES = {
    'promoter': 'SO:0000167',
    'rbs': 'SO:0000139',
    'cds': 'SO:0000316',
    'terminator': 'SO:0000141',
    'gene': 'SO:0000704',
    'operator': 'SO:0000057',
    'engineered_region': 'SO:0000804',
    'plasmid': 'SO:0000155',
    'origin_of_replication': 'SO:0000296',
    'primer_binding_site': 'SO:0005850',
    'insulator': 'SO:0000627',
    'riboswitch': 'SO:0000035',
  };

  // SBOL3 role URIs
  const SBOL_ROLES = {
    'promoter': `${NS.so}0000167`,
    'rbs': `${NS.so}0000139`,
    'cds': `${NS.so}0000316`,
    'terminator': `${NS.so}0000141`,
    'gene': `${NS.so}0000704`,
    'operator': `${NS.so}0000057`,
    'plasmid': `${NS.so}0000155`,
    'origin': `${NS.so}0000296`,
    'engineered_region': `${NS.so}0000804`,
  };

  // SBOL3 component types
  const COMPONENT_TYPES = {
    'dna': `${NS.sbo}0000251`,     // SBO: DNA
    'rna': `${NS.sbo}0000250`,     // SBO: RNA
    'protein': `${NS.sbo}0000252`, // SBO: Protein
    'small_molecule': `${NS.sbo}0000247`,
  };

  function contextPassport() {
    if (typeof ContextPassportCore !== 'undefined') return ContextPassportCore;
    if (typeof globalThis !== 'undefined' && globalThis.ContextPassportCore) return globalThis.ContextPassportCore;
    if (typeof require === 'function') {
      try { return require('./context-passport-core.js'); } catch (_) { /* classic browser script */ }
    }
    return null;
  }

  function provForPassport(passport, displayId) {
    const core = contextPassport();
    if (!core || !passport) return { inner: '', extra: '' };
    const prov = core.toProv(passport);
    const activity = `https://synbio.studio/prov/${encodeURIComponent(displayId)}/characterization`;
    let inner = '';
    if (prov.wasDerivedFrom) inner += `    <prov:wasDerivedFrom>${xmlEscape(prov.wasDerivedFrom)}</prov:wasDerivedFrom>\n`;
    inner += `    <prov:wasGeneratedBy rdf:resource="${xmlEscape(activity)}"/>\n`;
    const generated = prov.wasGeneratedBy || {};
    const extra = `  <prov:Activity rdf:about="${xmlEscape(activity)}">\n` +
      `    <dcterms:description>${xmlEscape(generated.label || '')}</dcterms:description>\n` +
      `  </prov:Activity>\n\n`;
    return { inner, extra };
  }

  /**
   * Escape XML special characters
   */
  function xmlEscape(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  /**
   * Generate a unique URI for a component
   */
  function makeURI(namespace, displayId, version) {
    // pySBOL3 1.2 reads the last URI segment as the displayId, so a
    // declared circuit omits the version segment. Other exports keep it.
    if (version == null) {
      const ns = String(namespace || '');
      const prefix = ns.endsWith('/') || ns.endsWith('#') ? ns : `${ns}/`;
      return `${prefix}${displayId}`;
    }
    return `${namespace}${displayId}/${version || '1'}`;
  }

  /**
   * Create an SBOL3 Component element
   * @param {Object} opts
   * @param {string} opts.namespace - Base namespace URI
   * @param {string} opts.displayId - Display identifier
   * @param {string} opts.name - Human-readable name
   * @param {string} opts.description - Description
   * @param {string} opts.type - Component type: dna, rna, protein
   * @param {string} opts.role - Role: promoter, rbs, cds, terminator, gene
   * @param {string} opts.sequence - Nucleotide/amino acid sequence
   * @param {string} opts.version - Version string (default "1")
   * @returns {string} SBOL3 XML fragment
   */
  function createComponent(opts) {
    const version = opts.bareIdentity ? null : (opts.version || '1');
    const uri = makeURI(opts.namespace, opts.displayId, version);
    const seqUri = uri + '_seq';
    const type = COMPONENT_TYPES[opts.type || 'dna'] || COMPONENT_TYPES.dna;
    const role = SBOL_ROLES[opts.role] || SBOL_ROLES.gene;
    const encoding = opts.type === 'protein'
      ? 'http://www.chem.qmul.ac.uk/iupac/AminoAcid/'
      : 'http://www.chem.qmul.ac.uk/iubmb/misc/naseq.html';

    let xml = '';

    // Sequence element
    if (opts.sequence) {
      xml += `  <sbol:Sequence rdf:about="${xmlEscape(seqUri)}">\n`;
      xml += `    <sbol:displayId>${xmlEscape(opts.displayId)}_seq</sbol:displayId>\n`;
      xml += `    <sbol:elements>${xmlEscape(opts.sequence.toUpperCase())}</sbol:elements>\n`;
      xml += `    <sbol:encoding rdf:resource="${encoding}"/>\n`;
      xml += `  </sbol:Sequence>\n\n`;
    }

    // Component element
    xml += `  <sbol:Component rdf:about="${xmlEscape(uri)}">\n`;
    xml += `    <sbol:displayId>${xmlEscape(opts.displayId)}</sbol:displayId>\n`;
    if (opts.bareIdentity) {
      xml += `    <sbol:hasNamespace rdf:resource="${xmlEscape(opts.namespace)}"/>\n`;
    }
    xml += `    <dcterms:title>${xmlEscape(opts.name || opts.displayId)}</dcterms:title>\n`;
    if (opts.description) {
      xml += `    <dcterms:description>${xmlEscape(opts.description)}</dcterms:description>\n`;
    }
    xml += `    <sbol:type rdf:resource="${type}"/>\n`;
    xml += `    <sbol:role rdf:resource="${role}"/>\n`;
    if (opts.sequence) {
      xml += `    <sbol:hasSequence rdf:resource="${xmlEscape(seqUri)}"/>\n`;
    }
    const prov = provForPassport(opts.passport, opts.displayId);
    xml += prov.inner;
    xml += `  </sbol:Component>\n\n`;
    xml += prov.extra;

    return xml;
  }

  /**
   * Create a composite SBOL3 Component with SubComponents and SequenceConstraints
   * @param {Object} opts
   * @param {string} opts.namespace
   * @param {string} opts.displayId
   * @param {string} opts.name
   * @param {string} opts.description
   * @param {Array} opts.parts - Array of {displayId, name, type, role, sequence}
   * @param {string} opts.version
   * @returns {string} SBOL3 XML fragment
   */
  function createCompositeComponent(opts) {
    const bare = !!opts.bareIdentity;
    const version = bare ? null : (opts.version || '1');
    const uri = makeURI(opts.namespace, opts.displayId, version);
    let xml = '';

    // First, create individual components for each part
    (opts.parts || []).forEach(part => {
      xml += createComponent({
        namespace: opts.namespace,
        displayId: part.displayId,
        name: part.name || part.displayId,
        description: part.description || '',
        type: part.type || 'dna',
        role: part.role || 'gene',
        sequence: part.sequence || '',
        version,
        bareIdentity: bare,
      });
    });

    // Create the composite component
    xml += `  <sbol:Component rdf:about="${xmlEscape(uri)}">\n`;
    xml += `    <sbol:displayId>${xmlEscape(opts.displayId)}</sbol:displayId>\n`;
    if (bare) {
      xml += `    <sbol:hasNamespace rdf:resource="${xmlEscape(opts.namespace)}"/>\n`;
    }
    xml += `    <dcterms:title>${xmlEscape(opts.name || opts.displayId)}</dcterms:title>\n`;
    if (opts.description) {
      xml += `    <dcterms:description>${xmlEscape(opts.description)}</dcterms:description>\n`;
    }
    xml += `    <sbol:type rdf:resource="${COMPONENT_TYPES.dna}"/>\n`;
    const parentRole = SBOL_ROLES[opts.role] || SBOL_ROLES.gene;
    xml += `    <sbol:role rdf:resource="${parentRole}"/>\n`;

    // Add SubComponents
    (opts.parts || []).forEach((part, i) => {
      const subUri = uri + `/sub_${part.displayId}`;
      xml += `    <sbol:hasFeature>\n`;
      xml += `      <sbol:SubComponent rdf:about="${xmlEscape(subUri)}">\n`;
      xml += `        <sbol:displayId>sub_${xmlEscape(part.displayId)}</sbol:displayId>\n`;
      xml += `        <sbol:instanceOf rdf:resource="${xmlEscape(makeURI(opts.namespace, part.displayId, version))}"/>\n`;
      xml += `        <sbol:orientation rdf:resource="${NS.sbol}inline"/>\n`;
      xml += `      </sbol:SubComponent>\n`;
      xml += `    </sbol:hasFeature>\n`;
    });

    const partList = opts.parts || [];
    const fullSeq = partList.map(p => p.sequence || '').join('');

    // Order constraints need sequences. A name-only circuit stays a feature list.
    if (fullSeq) {
    for (let i = 0; i < partList.length - 1; i++) {
      const constraintUri = uri + `/constraint_${i}`;
      xml += `    <sbol:hasConstraint>\n`;
      xml += `      <sbol:Constraint rdf:about="${xmlEscape(constraintUri)}">\n`;
      xml += `        <sbol:displayId>constraint_${i}</sbol:displayId>\n`;
      xml += `        <sbol:restriction rdf:resource="${NS.sbol}precedes"/>\n`;
      xml += `        <sbol:subject rdf:resource="${xmlEscape(uri + '/sub_' + partList[i].displayId)}"/>\n`;
      xml += `        <sbol:object rdf:resource="${xmlEscape(uri + '/sub_' + partList[i + 1].displayId)}"/>\n`;
      xml += `      </sbol:Constraint>\n`;
      xml += `    </sbol:hasConstraint>\n`;
    }
    }

    const interactions = [];
    (opts.interactions || []).forEach((link, index) => {
      if (!link || link.type !== 'repression') return;
      const from = partList.find(p => p.name === link.from || p.displayId === link.from);
      const to = partList.find(p => p.name === link.to || p.displayId === link.to);
      if (!from || !to) return;
      const id = `inhibition_${index}`;
      const interactionUri = `${uri}/${id}`;
      interactions.push({ id, interactionUri, from, to });
      xml += `    <sbol:hasInteraction rdf:resource="${xmlEscape(interactionUri)}"/>\n`;
    });

    if (fullSeq) {
      const seqUri = uri + '_seq';
      xml += `    <sbol:hasSequence rdf:resource="${xmlEscape(seqUri)}"/>\n`;
      // We'll add the Sequence element after
    }

    xml += `  </sbol:Component>\n\n`;

    interactions.forEach((item) => {
      const inhibitor = `${uri}/sub_${item.from.displayId}`;
      const inhibited = `${uri}/sub_${item.to.displayId}`;
      xml += `  <sbol:Interaction rdf:about="${xmlEscape(item.interactionUri)}">\n`;
      xml += `    <sbol:displayId>${item.id}</sbol:displayId>\n`;
      xml += `    <sbol:type rdf:resource="https://identifiers.org/SBO:0000169"/>\n`;
      xml += `    <sbol:hasParticipation>\n`;
      xml += `      <sbol:Participation rdf:about="${xmlEscape(item.interactionUri + '/inhibitor')}">\n`;
      xml += `        <sbol:displayId>inhibitor</sbol:displayId>\n`;
      xml += `        <sbol:role rdf:resource="https://identifiers.org/SBO:0000020"/>\n`;
      xml += `        <sbol:participant rdf:resource="${xmlEscape(inhibitor)}"/>\n`;
      xml += `      </sbol:Participation>\n`;
      xml += `    </sbol:hasParticipation>\n`;
      xml += `    <sbol:hasParticipation>\n`;
      xml += `      <sbol:Participation rdf:about="${xmlEscape(item.interactionUri + '/inhibited')}">\n`;
      xml += `        <sbol:displayId>inhibited</sbol:displayId>\n`;
      xml += `        <sbol:role rdf:resource="https://identifiers.org/SBO:0000642"/>\n`;
      xml += `        <sbol:participant rdf:resource="${xmlEscape(inhibited)}"/>\n`;
      xml += `      </sbol:Participation>\n`;
      xml += `    </sbol:hasParticipation>\n`;
      xml += `  </sbol:Interaction>\n\n`;
    });

    // Full sequence
    if (fullSeq) {
      const seqUri = uri + '_seq';
      xml += `  <sbol:Sequence rdf:about="${xmlEscape(seqUri)}">\n`;
      xml += `    <sbol:displayId>${xmlEscape(opts.displayId)}_seq</sbol:displayId>\n`;
      xml += `    <sbol:elements>${xmlEscape(fullSeq.toUpperCase())}</sbol:elements>\n`;
      xml += `    <sbol:encoding rdf:resource="http://www.chem.qmul.ac.uk/iubmb/misc/naseq.html"/>\n`;
      xml += `  </sbol:Sequence>\n\n`;
    }

    return xml;
  }

  /**
   * Generate a complete SBOL3 RDF/XML document
   * @param {Object} opts
   * @param {string} opts.namespace - Collection namespace URI
   * @param {string} opts.name - Collection name
   * @param {string} opts.description - Collection description
   * @param {Array} opts.components - Array of component definitions
   * @param {string} opts.version - Document version
   * @returns {string} Complete SBOL3 XML document
   */
  function generateDocument(opts) {
    const ns = opts.namespace || 'https://synbiostudio.local/collection/';

    let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
    xml += '<rdf:RDF\n';
    xml += `  xmlns:rdf="${NS.rdf}"\n`;
    xml += `  xmlns:rdfs="${NS.rdfs}"\n`;
    xml += `  xmlns:xsd="${NS.xsd}"\n`;
    xml += `  xmlns:sbol="${NS.sbol}"\n`;
    xml += `  xmlns:dcterms="${NS.dcterms}"\n`;
    xml += `  xmlns:prov="${NS.prov}"\n`;
    xml += `  xmlns:om="${NS.om}">\n\n`;

    // Document header comment
    xml += `  <!-- SBOL3 document generated by SynBio Studio -->\n`;
    xml += `  <!-- Date: ${new Date().toISOString()} -->\n`;
    xml += `  <!-- Namespace: ${xmlEscape(ns)} -->\n\n`;

    // Generate components
    (opts.components || []).forEach(comp => {
      if (comp.parts && comp.parts.length > 0) {
        xml += createCompositeComponent({
          namespace: ns,
          displayId: comp.displayId,
          name: comp.name,
          description: comp.description,
          parts: comp.parts,
          interactions: comp.interactions,
          role: comp.role,
          version: opts.version,
          bareIdentity: comp.bareIdentity,
        });
      } else {
        xml += createComponent({
          namespace: ns,
          displayId: comp.displayId,
          name: comp.name,
          description: comp.description,
          type: comp.type || 'dna',
          role: comp.role || 'gene',
          sequence: comp.sequence || '',
          version: opts.version || '1',
        });
      }
    });

    xml += '</rdf:RDF>\n';
    return xml;
  }

  /**
   * Generate a GenBank flat file from component data
   * @param {Object} opts - {name, accession, organism, sequence, features[]}
   * @returns {string} GenBank format text
   */
  function generateGenBank(opts) {
    const seq = (opts.sequence || '').toUpperCase();
    const len = seq.length;
    let gb = '';

    // LOCUS line (80 chars formatted)
    const locus = opts.name || 'UNNAMED';
    gb += `LOCUS       ${locus.padEnd(16)} ${String(len).padStart(7)} bp    DNA     linear   SYN ${new Date().toISOString().split('T')[0].replace(/-/g, '-')}\n`;
    gb += `DEFINITION  ${opts.description || locus}.\n`;
    gb += `ACCESSION   ${opts.accession || locus}\n`;
    gb += `VERSION     ${opts.accession || locus}.1\n`;
    gb += `SOURCE      synthetic construct\n`;
    gb += `  ORGANISM  ${opts.organism || 'synthetic construct'}\n`;
    gb += `            .\n`;

    // FEATURES
    gb += `FEATURES             Location/Qualifiers\n`;
    gb += `     source          1..${len}\n`;
    gb += `                     /organism="${opts.organism || 'synthetic construct'}"\n`;
    gb += `                     /mol_type="other DNA"\n`;

    (opts.features || []).forEach(f => {
      const loc = f.location || `${f.start || 1}..${f.end || len}`;
      gb += `     ${(f.type || 'misc_feature').padEnd(16)}${loc}\n`;
      if (f.name) gb += `                     /label="${f.name}"\n`;
      if (f.note) gb += `                     /note="${f.note}"\n`;
      if (f.gene) gb += `                     /gene="${f.gene}"\n`;
      if (f.product) gb += `                     /product="${f.product}"\n`;
    });

    // ORIGIN (sequence in GenBank format: 10 groups of 6, 60bp per line)
    gb += `ORIGIN\n`;
    for (let i = 0; i < len; i += 60) {
      const lineNum = String(i + 1).padStart(9);
      let line = lineNum;
      for (let j = 0; j < 60 && i + j < len; j += 10) {
        line += ' ' + seq.substring(i + j, Math.min(i + j + 10, len)).toLowerCase();
      }
      gb += line + '\n';
    }
    gb += '//\n';

    return gb;
  }

  /**
   * Generate FASTA format from sequence data
   * @param {Array} sequences - Array of {name, sequence}
   * @returns {string} FASTA format text
   */
  function generateFASTA(sequences) {
    return sequences.map(s =>
      `>${s.name || 'unnamed'}\n${(s.sequence || '').match(/.{1,70}/g)?.join('\n') || ''}`
    ).join('\n\n') + '\n';
  }

  /**
   * Validate an SBOL3 document (basic structural checks)
   * @param {string} xml - SBOL3 XML document
   * @returns {Object} {valid: boolean, errors: string[], warnings: string[]}
   */
  function validateSBOL(xml) {
    const errors = [];
    const warnings = [];

    // Check XML header
    if (!xml.startsWith('<?xml')) {
      errors.push('Missing XML declaration');
    }

    // Check RDF root
    if (!xml.includes('<rdf:RDF')) {
      errors.push('Missing <rdf:RDF> root element');
    }

    // Check SBOL namespace
    if (!xml.includes(NS.sbol)) {
      errors.push('Missing SBOL3 namespace declaration');
    }

    // Check for Components
    const components = xml.match(/<sbol:Component/g);
    if (!components) {
      warnings.push('No sbol:Component elements found');
    }

    // Check for Sequences
    const sequences = xml.match(/<sbol:Sequence/g);
    if (!sequences) {
      warnings.push('No sbol:Sequence elements found');
    }

    // Check displayId on all Components
    const compBlocks = xml.match(/<sbol:Component[^/]*?>[\s\S]*?<\/sbol:Component>/g) || [];
    compBlocks.forEach((block, i) => {
      if (!block.includes('<sbol:displayId>')) {
        errors.push(`Component #${i + 1} missing displayId`);
      }
      if (!block.includes('<sbol:type')) {
        errors.push(`Component #${i + 1} missing type`);
      }
    });

    // Check encoding on Sequences
    const seqBlocks = xml.match(/<sbol:Sequence[^/]*?>[\s\S]*?<\/sbol:Sequence>/g) || [];
    seqBlocks.forEach((block, i) => {
      if (!block.includes('<sbol:encoding')) {
        warnings.push(`Sequence #${i + 1} missing encoding`);
      }
      if (!block.includes('<sbol:elements>')) {
        errors.push(`Sequence #${i + 1} missing elements`);
      }
    });

    // Check closing tag
    if (!xml.includes('</rdf:RDF>')) {
      errors.push('Missing closing </rdf:RDF> tag');
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
      componentCount: components ? components.length : 0,
      sequenceCount: sequences ? sequences.length : 0,
    };
  }


  // ──────────────────────────────────────────────────────────────────
  // PUBLIC API
  // ──────────────────────────────────────────────────────────────────
  function reproCore() {
    if (typeof require === 'function') {
      try { return require('./repro-lockfile-core.js'); } catch (_) { /* classic browser script */ }
    }
    if (typeof ReproLockfileCore !== 'undefined') return ReproLockfileCore;
    if (typeof globalThis !== 'undefined' && globalThis.ReproLockfileCore) return globalThis.ReproLockfileCore;
    return null;
  }

  /**
   * Write SBOL or GenBank, then compare it with a synbio.lock when one is passed.
   * E-REPRO withholds the document. W-REPRO keeps it and adds a comment with the diff.
   */
  function exportReviewed(format, opts) {
    const kind = format === 'genbank' ? 'genbank' : 'sbol';
    const source = opts || {};
    const document = kind === 'genbank' ? generateGenBank(source) : generateDocument(source);
    const core = reproCore();
    if (!core || !source.lock) {
      return {
        content: document,
        review: {
          format: kind,
          status: 'unlocked',
          proceed: true,
          diagnostics: [],
          diff: { changed: false, lines: [], text: '' },
          summary: 'No synbio.lock was provided. The export was not compared with a lock.',
        },
      };
    }
    const current = source.current || core.currentFromExport(source);
    const review = core.reviewExport({ format: kind, lock: source.lock, current });
    return { content: core.annotateExport(kind, document, review), review };
  }

  return {
    // SBOL3 generation
    createComponent,
    createCompositeComponent,
    generateDocument,
    validateSBOL,
    exportReviewed,
    // Other formats
    generateGenBank,
    generateFASTA,
    // Constants
    SO_TYPES,
    SBOL_ROLES,
    COMPONENT_TYPES,
    NS,
  };

})();
if (typeof window !== 'undefined') window.SBOLExport = SBOLExport;
if (typeof module === 'object' && module.exports) module.exports = SBOLExport;
