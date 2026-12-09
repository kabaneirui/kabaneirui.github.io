import { solveHuarong } from './huarong.js';

self.addEventListener('message', ({ data }) => {
  try {
    const result = solveHuarong(data.pieces);
    self.postMessage({ requestId: data.requestId, ...result });
  } catch {
    self.postMessage({ requestId: data.requestId, path: null, reason: 'error' });
  }
});
