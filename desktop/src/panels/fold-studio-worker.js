'use strict';

importScripts('fold-studio-core.js', 'fold-studio-structure.js');

self.onmessage = ({ data }) => {
  try {
    self.postMessage({ report: self.SynBioFoldStudioCore.analyzeStructure(data) });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
