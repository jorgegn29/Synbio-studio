'use strict';

importScripts('construct-forensics-core.js');

self.onmessage = ({ data }) => {
  const core = self.ConstructForensicsCore;
  const { id, action, payload } = data;
  try {
    if (action === 'run') {
      const rows = core.run(payload, (done, total) => self.postMessage({ id, progress: { done, total } }));
      self.postMessage({ id, rows });
    } else if (action === 'detail') {
      const detail = core.compare(payload.reference, payload.sample);
      detail.features = core.featureImpact(payload.reference, detail);
      self.postMessage({ id, detail });
    }
  } catch (error) {
    self.postMessage({ id, error: error.message || String(error) });
  }
};
