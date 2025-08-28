/* bg-decode-worker.js
   Worker that fetches a URL (PBF or JSON) and decodes it to GeoJSON.
   - Uses importScripts for pbf/geobuf if available under /scripts/libs/
   - Posts back { id, data } on success or { id, error } on failure
*/

// Try to import local pbf/geobuf libraries if present under ./libs/
try {
    const importScriptsFn = (typeof globalThis !== 'undefined' && globalThis.importScripts) ? globalThis.importScripts : undefined;
    if (typeof importScriptsFn === 'function') {
        importScriptsFn('./libs/pbf.min.js', './libs/geobuf.min.js');
    }
} catch (_e) {
    // ignore — libs may not be present and worker will fall back to ArrayBuffer/JSON parsing
}

self.addEventListener('message', async (ev) => {
    const msg = ev.data || {};
    if (!msg || msg.cmd !== 'decode') return;
    const id = msg.id;
    const url = msg.url;

    try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Fetch failed ${res.status} - ${url}`);
        const contentType = res.headers.get('content-type') || '';

        // If JSON, parse directly
        if (contentType.includes('application/json') || url.match(/\.json$/i)) {
            const j = await res.json();
            self.postMessage({ id, data: j });
            return;
        }

        // Try arrayBuffer and decode via geobuf if available
        const buffer = await res.arrayBuffer();

        try {
            if (typeof self.geobuf !== 'undefined' && typeof self.Pbf !== 'undefined') {
                const decoded = self.geobuf.decode(new self.Pbf(buffer));
                self.postMessage({ id, data: decoded });
                return;
            }
        } catch (_e) {
            // decode failed, fall through
            console.warn('Worker geobuf.decode failed');
        }

        // Try parse as UTF-8 JSON text
        try {
            const text = new TextDecoder('utf-8').decode(buffer);
            const parsed = JSON.parse(text);
            self.postMessage({ id, data: parsed });
            return;
        } catch (_e) {
            // fall through
        }

        throw new Error('Unable to decode payload as geobuf or JSON');
    } catch (err) {
        let em = err && err.message ? err.message : String(err);
    try { self.postMessage({ id, error: em }); } catch (_e) { /* ignore */ }
    }
});
