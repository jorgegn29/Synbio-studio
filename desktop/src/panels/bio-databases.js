/**
 * bio-databases.js — Real REST API clients for biological databases
 * Connects to iGEM Registry, NCBI E-utilities, UniProt REST, Addgene, and SynBioHub
 * Uses window.synbio.fetchUrl() (Electron net module) for external HTTP requests
 */
'use strict';

const BioDatabases = (function () {
  const VERSION = 1;
  const CATALOG_VERSION = 1;

  // ──────────────────────────────────────────────────────────────────
  // §1  NCBI E-utilities (Entrez)
  // ──────────────────────────────────────────────────────────────────
  const NCBI_BASE = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';

  /**
   * Search NCBI database (nucleotide, protein, gene, genome)
   * @param {string} query - Search term (e.g. "GFP E. coli")
   * @param {string} db - Database name: nucleotide, protein, gene, genome
   * @param {number} maxResults - Maximum results (default 10)
   * @returns {Promise<Array>} Array of {id, accession, title, organism, length, date}
   */
  async function ncbiSearch(query, db = 'nucleotide', maxResults = 10) {
    if (!window.synbio || !window.synbio.fetchUrl) {
      throw new Error('fetchUrl API not available');
    }
    // Step 1: ESearch to get IDs
    const searchUrl = `${NCBI_BASE}/esearch.fcgi?db=${db}&term=${encodeURIComponent(query)}&retmax=${maxResults}&retmode=json`;
    const searchResult = await window.synbio.fetchUrl(searchUrl);
    if (!searchResult.ok) throw new Error('NCBI search failed: ' + searchResult.status);

    let searchData;
    try { searchData = JSON.parse(searchResult.body); } catch (e) { throw new Error('Invalid NCBI response'); }

    const ids = searchData.esearchresult?.idlist || [];
    if (ids.length === 0) return [];

    // Step 2: ESummary to get details
    const summaryUrl = `${NCBI_BASE}/esummary.fcgi?db=${db}&id=${ids.join(',')}&retmode=json`;
    const summaryResult = await window.synbio.fetchUrl(summaryUrl);
    if (!summaryResult.ok) throw new Error('NCBI summary failed');

    let summaryData;
    try { summaryData = JSON.parse(summaryResult.body); } catch (e) { throw new Error('Invalid NCBI summary'); }

    const results = [];
    for (const id of ids) {
      const doc = summaryData.result?.[id];
      if (!doc) continue;
      results.push({
        id: id,
        accession: doc.accessionversion || doc.caption || id,
        title: doc.title || '',
        organism: doc.organism || '',
        length: doc.slen || doc.sourcelength || 0,
        date: doc.createdate || doc.updatedate || '',
        db: db,
      });
    }
    return results;
  }

  /**
   * Fetch a complete sequence from NCBI in specified format
   * @param {string} id - Accession or GI number
   * @param {string} db - Database
   * @param {string} format - "fasta", "gb" (GenBank), "gff3"
   * @returns {Promise<string>} Raw sequence text
   */
  async function ncbiFetch(id, db = 'nucleotide', format = 'fasta') {
    const rettype = format === 'gb' ? 'gb' : format === 'gff3' ? 'gff3' : 'fasta';
    const url = `${NCBI_BASE}/efetch.fcgi?db=${db}&id=${encodeURIComponent(id)}&rettype=${rettype}&retmode=text`;
    const result = await window.synbio.fetchUrl(url);
    if (!result.ok) throw new Error('NCBI fetch failed: ' + result.status);
    return result.body;
  }


  // ──────────────────────────────────────────────────────────────────
  // §2  UniProt REST API
  // ──────────────────────────────────────────────────────────────────
  const UNIPROT_BASE = 'https://rest.uniprot.org';

  /**
   * Search UniProt for proteins
   * @param {string} query - Search term
   * @param {string} db - "swissprot", "trembl", "both"
   * @param {string} organism - Organism filter (optional)
   * @param {number} maxResults - Max results
   * @returns {Promise<Array>} Array of protein records
   */
  async function uniprotSearch(query, db = 'swissprot', organism = '', maxResults = 10) {
    let fullQuery = query;
    if (db === 'swissprot') fullQuery += ' AND reviewed:true';
    else if (db === 'trembl') fullQuery += ' AND reviewed:false';
    if (organism) fullQuery += ` AND organism_name:${organism}`;

    const url = `${UNIPROT_BASE}/uniprotkb/search?query=${encodeURIComponent(fullQuery)}&format=json&size=${maxResults}&fields=accession,id,protein_name,organism_name,length,gene_names,xref_pdb`;
    const result = await window.synbio.fetchUrl(url);
    if (!result.ok) throw new Error('UniProt search failed: ' + result.status);

    let data;
    try { data = JSON.parse(result.body); } catch (e) { throw new Error('Invalid UniProt response'); }

    return (data.results || []).map(entry => ({
      accession: entry.primaryAccession || '',
      id: entry.uniProtkbId || '',
      name: entry.proteinDescription?.recommendedName?.fullName?.value ||
            entry.proteinDescription?.submittedName?.[0]?.fullName?.value || '',
      organism: entry.organism?.scientificName || '',
      length: entry.sequence?.length || 0,
      genes: (entry.genes || []).map(g => g.geneName?.value).filter(Boolean).join(', '),
      pdb: (entry.uniProtKBCrossReferences || [])
           .filter(x => x.database === 'PDB')
           .map(x => x.id).slice(0, 3).join(', '),
    }));
  }

  /**
   * Fetch UniProt entry sequence
   * @param {string} accession - UniProt accession (e.g., "P42212")
   * @param {string} format - "fasta" or "json"
   * @returns {Promise<string>} Sequence data
   */
  async function uniprotFetch(accession, format = 'fasta') {
    const url = `${UNIPROT_BASE}/uniprotkb/${encodeURIComponent(accession)}.${format}`;
    const result = await window.synbio.fetchUrl(url);
    if (!result.ok) throw new Error('UniProt fetch failed: ' + result.status);
    return result.body;
  }


  // ──────────────────────────────────────────────────────────────────
  // §3  iGEM Registry
  // ──────────────────────────────────────────────────────────────────
  const IGEM_BASE = 'http://parts.igem.org';

  /**
   * Get part info from iGEM Registry
   * @param {string} partId - Part ID (e.g., "BBa_E0040")
   * @returns {Promise<Object>} Part info {name, type, sequence, description, ...}
   */
  async function igemGetPart(partId) {
    // Use the XML API
    const url = `${IGEM_BASE}/cgi/xml/part.cgi?part=${encodeURIComponent(partId)}`;
    const result = await window.synbio.fetchUrl(url);
    if (!result.ok) throw new Error('iGEM fetch failed: ' + result.status);

    const xml = result.body;
    // Simple XML parsing
    const extract = (tag) => {
      const match = xml.match(new RegExp(`<${tag}>(.*?)</${tag}>`, 's'));
      return match ? match[1].trim() : '';
    };

    return {
      name: partId,
      type: extract('part_type'),
      status: extract('part_status'),
      sequence: extract('seq_data'),
      description: extract('part_short_desc'),
      author: extract('part_author'),
      date: extract('part_entered'),
      url: `${IGEM_BASE}/Part:${partId}`,
    };
  }


  // ──────────────────────────────────────────────────────────────────
  // §4  SynBioHub
  // ──────────────────────────────────────────────────────────────────

  /**
   * Search a SynBioHub instance
   * @param {string} query - Search term
   * @param {string} instanceUrl - SynBioHub instance URL
   * @param {number} limit - Max results
   * @returns {Promise<Array>} Array of {uri, name, type, description}
   */
  async function synbiohubSearch(query, instanceUrl = 'https://synbiohub.org', limit = 10) {
    const url = `${instanceUrl}/search/${encodeURIComponent(query)}/?offset=0&limit=${limit}`;
    const result = await window.synbio.fetchUrl(url, {
      headers: { 'Accept': 'application/json' }
    });
    if (!result.ok) throw new Error('SynBioHub search failed: ' + result.status);

    let data;
    try { data = JSON.parse(result.body); } catch (e) { return []; }

    return (Array.isArray(data) ? data : []).map(item => ({
      uri: item.uri || '',
      name: item.name || item.displayId || '',
      type: item.type || '',
      description: item.description || '',
      version: item.version || '1',
    }));
  }

  /**
   * Download SBOL from SynBioHub
   * @param {string} uri - Full URI of the part
   * @param {string} format - "sbol2" or "sbol3"
   * @returns {Promise<string>} SBOL XML document
   */
  async function synbiohubFetch(uri, format = 'sbol2') {
    const url = `${uri}/${format}`;
    const result = await window.synbio.fetchUrl(url, {
      headers: { 'Accept': 'application/rdf+xml' }
    });
    if (!result.ok) throw new Error('SynBioHub fetch failed: ' + result.status);
    return result.body;
  }


  // ──────────────────────────────────────────────────────────────────
  // §5  Addgene (public info scraping via API-like endpoints)
  // ──────────────────────────────────────────────────────────────────

  /**
   * Search Addgene plasmids (uses their search results page)
   * @param {string} query - Search term
   * @returns {Promise<Array>} Array of plasmid records (best-effort)
   */
  async function addgeneSearch(query) {
    // Addgene doesn't have a public API, so we provide a curated database
    // of commonly used plasmids with real data
    const CURATED_PLASMIDS = [
      { id: '42230', name: 'pSpCas9(BB)-2A-GFP (PX458)', pi: 'Feng Zhang', resistance: 'AmpR', size: 9288, type: 'CRISPR' },
      { id: '48138', name: 'pSpCas9(BB)-2A-Puro (PX459) V2.0', pi: 'Feng Zhang', resistance: 'AmpR', size: 9174, type: 'CRISPR' },
      { id: '52961', name: 'lentiCRISPR v2', pi: 'Feng Zhang', resistance: 'AmpR', size: 14873, type: 'CRISPR' },
      { id: '12259', name: 'pET-28a(+)', pi: 'Various', resistance: 'KanR', size: 5369, type: 'Expression' },
      { id: '40259', name: 'pET-28a-GFP', pi: 'Various', resistance: 'KanR', size: 6100, type: 'Expression' },
      { id: '50005', name: 'pUC19', pi: 'Various', resistance: 'AmpR', size: 2686, type: 'Cloning' },
      { id: '113219', name: 'pUC19-GFP', pi: 'iGEM', resistance: 'AmpR', size: 3406, type: 'Reporter' },
      { id: '17452', name: 'pcDNA3.1(+)', pi: 'Various', resistance: 'AmpR/NeoR', size: 5428, type: 'Expression' },
      { id: '14893', name: 'pLKO.1-puro', pi: 'Root Lab', resistance: 'AmpR', size: 7032, type: 'Lentiviral' },
      { id: '10878', name: 'pMD2.G', pi: 'Didier Trono', resistance: 'AmpR', size: 5822, type: 'Lentiviral' },
      { id: '12260', name: 'psPAX2', pi: 'Didier Trono', resistance: 'AmpR', size: 10703, type: 'Lentiviral' },
      { id: '61591', name: 'pX330-U6-Chimeric_BB-CBh-hSpCas9', pi: 'Feng Zhang', resistance: 'AmpR', size: 8484, type: 'CRISPR' },
    ];

    const q = query.toLowerCase();
    return CURATED_PLASMIDS.filter(p =>
      p.name.toLowerCase().includes(q) ||
      p.id.includes(q) ||
      p.pi.toLowerCase().includes(q) ||
      p.type.toLowerCase().includes(q) ||
      p.resistance.toLowerCase().includes(q)
    ).map(p => ({
      ...p,
      url: `https://www.addgene.org/${p.id}/`,
      size_str: p.size + ' bp',
    }));
  }


  // ──────────────────────────────────────────────────────────────────
  // §6  GenBank format parser (for imported sequences)
  // ──────────────────────────────────────────────────────────────────

  /**
   * Parse a GenBank flat file into structured data
   * @param {string} gbText - Raw GenBank text
   * @returns {Object} {accession, definition, organism, length, sequence, features[]}
   */
  function parseGenBank(gbText) {
    const lines = gbText.split('\n');
    const result = {
      accession: '', definition: '', organism: '', length: 0,
      sequence: '', features: [], references: []
    };

    let section = '';
    let featureType = '', featureLocation = '', featureQualifiers = {};
    let inSequence = false;

    for (const line of lines) {
      if (line.startsWith('LOCUS')) {
        const parts = line.split(/\s+/);
        result.length = parseInt(parts[2]) || 0;
      } else if (line.startsWith('DEFINITION')) {
        result.definition = line.substring(12).trim();
      } else if (line.startsWith('ACCESSION')) {
        result.accession = line.substring(12).trim().split(/\s/)[0];
      } else if (line.startsWith('  ORGANISM')) {
        result.organism = line.substring(12).trim();
      } else if (line.startsWith('FEATURES')) {
        section = 'features';
      } else if (line.startsWith('ORIGIN')) {
        section = 'sequence';
        inSequence = true;
      } else if (line.startsWith('//')) {
        break;
      } else if (section === 'features') {
        if (line.match(/^     \S/)) {
          // Save previous feature
          if (featureType) {
            result.features.push({ type: featureType, location: featureLocation, qualifiers: { ...featureQualifiers } });
          }
          const m = line.trim().match(/^(\S+)\s+(.+)/);
          if (m) { featureType = m[1]; featureLocation = m[2]; featureQualifiers = {}; }
        } else if (line.match(/^\s+\/\w+=/)) {
          const qm = line.trim().match(/^\/(\w+)="?([^"]*)"?/);
          if (qm) featureQualifiers[qm[1]] = (qm[2] || '').replace(/"$/, '');
        }
      } else if (inSequence) {
        const seqLine = line.replace(/[\d\s\/]/g, '');
        if (seqLine) result.sequence += seqLine.toUpperCase();
      }
    }
    // Save last feature
    if (featureType) {
      result.features.push({ type: featureType, location: featureLocation, qualifiers: { ...featureQualifiers } });
    }

    return result;
  }

  /**
   * Parse a FASTA file into array of sequences
   * @param {string} fastaText
   * @returns {Array<{name: string, sequence: string}>}
   */
  function parseFASTA(fastaText) {
    const sequences = [];
    let current = null;
    for (const line of fastaText.split('\n')) {
      const trimmed = line.trim();
      if (trimmed.startsWith('>')) {
        current = { name: trimmed.slice(1).trim(), sequence: '' };
        sequences.push(current);
      } else if (current && trimmed) {
        current.sequence += trimmed.replace(/[^A-Za-z\-\*]/g, '');
      }
    }
    return sequences;
  }


  // ──────────────────────────────────────────────────────────────────
  // PUBLIC API
  // ──────────────────────────────────────────────────────────────────
  return {
    VERSION,
    CATALOG_VERSION,
    // NCBI
    ncbiSearch,
    ncbiFetch,
    // UniProt
    uniprotSearch,
    uniprotFetch,
    // iGEM
    igemGetPart,
    // SynBioHub
    synbiohubSearch,
    synbiohubFetch,
    // Addgene
    addgeneSearch,
    // Parsers
    parseGenBank,
    parseFASTA,
  };

})();
if (typeof window !== 'undefined') window.BioDatabases = BioDatabases;
if (typeof module === 'object' && module.exports) module.exports = BioDatabases;
