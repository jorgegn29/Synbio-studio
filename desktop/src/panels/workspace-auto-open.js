/**
 * SynBio Studio — workspace auto-open helpers (pure, testable)
 */
(function initWorkspaceAutoOpen(global) {
  'use strict';

  const SKIP_DIR_RE = /(?:^|[\\/])(?:node_modules|\.git|dist|out|target|__pycache__|\.synbio-cache)(?:[\\/]|$)/i;
  const BIO_EXT_RE = /\.(bio|synbio|dna)$/i;

  function normalizePath(value) {
    return String(value || '').replace(/\\/g, '/');
  }

  function shouldSkipWorkspacePath(filePath) {
    return SKIP_DIR_RE.test(String(filePath || ''));
  }

  function joinFolderAndRelative(folderPath, relPath) {
    const sep = String(folderPath).includes('\\') ? '\\' : '/';
    const root = String(folderPath).replace(/[\\/]+$/, '');
    const rel = String(relPath).replace(/^[\\/]+/, '').replace(/\//g, sep);
    return `${root}${sep}${rel}`;
  }

  function scoreBioScriptCandidate(relativePath, fileName) {
    const rel = normalizePath(relativePath || fileName || '').toLowerCase();
    const base = rel.split('/').pop() || '';
    let score = 0;
    if (rel.includes('src/circuits/')) score += 100;
    else if (rel.includes('circuits/')) score += 50;
    if (/^(main|design|circuit|default|app)\.(bio|synbio|dna)$/.test(base)) score += 40;
    score -= rel.split('/').filter(Boolean).length;
    return score;
  }

  function isBioScriptEntry(entry) {
    if (!entry) return false;
    if (entry.isBioScript === true) return true;
    const name = String(entry.name || entry.path || '');
    const ext = name.split('.').pop().toLowerCase();
    return ['bio', 'synbio', 'dna'].includes(ext);
  }

  function pickPrimaryBioScriptFromIndex(index, folderPath) {
    const folderNorm = normalizePath(folderPath).replace(/\/+$/, '').toLowerCase();
    const candidates = (Array.isArray(index) ? index : [])
      .filter((entry) => entry?.path && isBioScriptEntry(entry))
      .filter((entry) => !shouldSkipWorkspacePath(entry.path))
      .filter((entry) => {
        if (!folderNorm) return true;
        return normalizePath(entry.path).toLowerCase().startsWith(`${folderNorm}/`)
          || normalizePath(entry.path).toLowerCase() === folderNorm;
      });

    if (!candidates.length) return null;

    candidates.sort((a, b) => {
      const scoreDiff = scoreBioScriptCandidate(b.relativePath || b.name, b.name)
        - scoreBioScriptCandidate(a.relativePath || a.name, a.name);
      if (scoreDiff !== 0) return scoreDiff;
      return String(a.path).localeCompare(String(b.path));
    });

    return candidates[0].path;
  }

  function pickPrimaryFromGlobMatches(matches, folderPath) {
    const bioMatches = (matches || []).filter((rel) => BIO_EXT_RE.test(String(rel || '')));
    if (!bioMatches.length) return null;
    bioMatches.sort((a, b) => {
      const scoreDiff = scoreBioScriptCandidate(b, b) - scoreBioScriptCandidate(a, a);
      if (scoreDiff !== 0) return scoreDiff;
      return String(a).localeCompare(String(b));
    });
    return joinFolderAndRelative(folderPath, bioMatches[0]);
  }

  const api = {
    shouldSkipWorkspacePath,
    joinFolderAndRelative,
    scoreBioScriptCandidate,
    pickPrimaryBioScriptFromIndex,
    pickPrimaryFromGlobMatches,
    normalizePath,
    isBioScriptEntry,
  };

  global.WorkspaceAutoOpen = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
