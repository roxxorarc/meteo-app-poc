/**
 * Starts an asynchronous, serial download of the given list of geoJson files (PBF or Json)
 *
 * @param {*} downloads the list containing the json filenames (full path)
 * @param {*} loaderFn the load function, depending on config.data.geojson.mode
 * @returns {Promise<Object>} the Promise for handling the downloads (=an array of download Promises) or null in case of an error
 */

export async function loadSerial(downloads, loaderFn) {
    for (let fullpath of downloads) {
        try {
            return await loaderFn(fullpath);
        } catch (err) {
            console.error(`Error loading ${fullpath}:`, err);
            return null;
        }
    }
    return downloads; // each item now contains data
}
/**
 * Starts an asynchronous, parallel download of the given list of geoJson files (PBF or Json)
 *
 * @param {*} downloads the list containing the json filenames (full path)
 * @param {*} loaderFn the load function, depending on config.data.geojson.mode
 * @returns {Promise<Object>} the Promise for handling the downloads (=an array of download Promises) or null in case of an error
 */
export async function loadParallel(downloads, loaderFn) {
    const promises = downloads.map(async (fullpath) => {
        try {
            return await loaderFn(fullpath);
        } catch (err) {
            console.error(`Error loading ${fullpath}:`, err);
            return null;
        }
    });

    return await Promise.all(promises);
}

/**
 * Load with Cache API support. If a cached JSON response exists, return it.
 * Otherwise call loaderFn(filename) and store the serialized result in the cache
 * so future loads are fast and avoid re-decoding PBF.
 */
export async function loadWithCache(filename, loaderFn, cacheName = 'radar-frames') {
    // If Cache API unavailable, just call loader
    if (typeof globalThis.caches === 'undefined') {
        return await loaderFn(filename);
    }

    try {
        const cache = await caches.open(cacheName);
        const cached = await cache.match(filename);
        if (cached) {
            try {
                return await cached.json();
            } catch (err) {
                // fall through to reloading
                console.warn('Cached response JSON parse failed, reloading:', filename, err);
            }
        }

        const data = await loaderFn(filename);
        // Try to store serialized JSON for future reuse. Ignore failures.
        try {
            const body = JSON.stringify(data);
            const resp = new Response(body, { headers: { 'Content-Type': 'application/json' } });
            await cache.put(filename, resp);
        } catch (err) {
            // some environments or storage limits may fail; that's fine
            console.warn('Failed to cache', filename, err);
        }

        return data;
    } catch (err) {
        console.warn('Cache wrapper failed, falling back to network loader for', filename, err);
        return await loaderFn(filename);
    }
}

/**
 * Load many files with a concurrency limit to avoid flooding network / memory.
 * Returns array of results (same index order as downloads)
 */
export async function loadParallelLimited(downloads, loaderFn, concurrency = 6) {
    const out = new Array(downloads.length);
    let idx = 0;

    async function worker() {
        while (true) {
            const i = idx++;
            if (i >= downloads.length) return;
            const filename = downloads[i];
            try {
                out[i] = await loaderFn(filename);
            } catch (err) {
                console.warn('Error loading (limited) ', filename, err);
                out[i] = null;
            }
        }
    }

    const workers = Array.from({ length: Math.min(concurrency, downloads.length) }, () => worker());
    await Promise.all(workers);
    return out;
}

async function tryFetchCompressedText(baseFilename) {
    const candidates = [baseFilename + '.br', baseFilename + '.gz'];
    for (const cand of candidates) {
        try {
            const res = await fetch(cand);
            if (!res.ok) continue;


            const contentEncoding = (res.headers && res.headers.get) ? res.headers.get('content-encoding') : null;
            if (contentEncoding) {
                return await res.text();
            }


            if (typeof globalThis.DecompressionStream === 'function') {
                const buf = await res.arrayBuffer();
                try {
                    const type = cand.endsWith('.br') ? 'br' : 'gzip';
                    const decompressedStream = new Response(buf).body.pipeThrough(new DecompressionStream(type));
                    const text = await new Response(decompressedStream).text();
                    return text;
                } catch (e) {

                    console.warn('DecompressionStream failed for', cand, e);
                }
            }
            try {
                return await res.text();
            } catch (_) {
            }
        } catch (e) {
            console.warn('Compressed fetch failed for', cand, e);
            continue;
        }
    }
    return null;
}

async function tryFetchCompressedArrayBuffer(baseFilename) {
    const candidates = [baseFilename + '.br', baseFilename + '.gz'];
    for (const cand of candidates) {
        try {
            const res = await fetch(cand);
            if (!res.ok) continue;

            const contentEncoding = (res.headers && res.headers.get) ? res.headers.get('content-encoding') : null;
            if (contentEncoding) {
                return await res.arrayBuffer();
            }

            if (typeof globalThis.DecompressionStream === 'function') {
                const buf = await res.arrayBuffer();
                try {
                    const type = cand.endsWith('.br') ? 'br' : 'gzip';
                    const decompressedStream = new Response(buf).body.pipeThrough(new DecompressionStream(type));
                    const decompressed = await new Response(decompressedStream).arrayBuffer();
                    return decompressed;
                } catch (e) {
                    console.warn('DecompressionStream failed for', cand, e);
                }
            }

            try {
                return await res.arrayBuffer();
            } catch (_) {
                continue;
            }
        } catch (e) {
            console.warn('Compressed binary fetch failed for', cand, e);
            continue;
        }
    }
    return null;
}

/**
 * Background batch loader: load files in batches (default 20) using limited concurrency
 * and dispatch a CustomEvent 'radarBackgroundLoaded' with { files: [filenames], data: [results] }
 * after each batch completes. Uses loadWithCache to persist results.
 */
export async function loadBatchInBackground(downloads, loaderFn, options = {}) {
    const batchSize = options.batchSize || 15;
    const concurrency = options.concurrency || 3;
    const cacheName = options.cacheName || 'radar-frames';

    for (let i = 0; i < downloads.length; i += batchSize) {
        const batch = downloads.slice(i, i + batchSize);
        // wrap loaderFn to use the cache for each file
        const wrapped = (fn) => loadWithCache(fn, loaderFn, cacheName);
        const results = await loadParallelLimited(batch, wrapped, concurrency);

        // Dispatch an event so the UI can append frames progressively
        try {
            if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
                window.dispatchEvent(new CustomEvent('radarBackgroundLoaded', { detail: { files: batch, data: results } }));
            }
        } catch (e) {
            console.warn('Failed to dispatch radarBackgroundLoaded', e);
        }
    }
}
/**
 * Starts an asynchronous download of the given PBF file (=compressed geoJson)
 * Note: it is important that the return value type is the same as loadJSON
 *
 * @param {*} filename the json filename
 * @returns {Promise<Object>} the Promise for handling the download
 * @throws an error when a download fails
 */
export async function loadPBF(filename) {
    let buffer = await tryFetchCompressedArrayBuffer(filename);
    if (!buffer) {
        const res = await fetch(filename);
        if (!res.ok) throw new Error(`PBF download failed: ${res.status} - ${filename}`);
        buffer = await res.arrayBuffer();
    }

    // First try: decode as geobuf PBF (the expected fast path)
    try {
        if (typeof globalThis.geobuf !== 'undefined' && typeof globalThis.Pbf !== 'undefined') {
            return globalThis.geobuf.decode(new globalThis.Pbf(buffer));
        } else {
            console.warn('geobuf or Pbf not available in this environment; will attempt fallbacks for', filename);
        }
    } catch (err) {
        // geobuf could fail with "Unimplemented type: X" for some files; fall back to other strategies
        console.warn(`geobuf.decode failed for ${filename}:`, err);
    }

    // Fallback 1: try to interpret the ArrayBuffer as UTF-8 encoded JSON text
    try {
        const text = new TextDecoder('utf-8').decode(buffer);
        const parsed = JSON.parse(text);
        console.warn(`Fallback: parsed ${filename} ArrayBuffer as JSON text successfully.`);
        return parsed;
    } catch (err) {
        console.warn(`Fallback JSON parse from ArrayBuffer failed for ${filename}:`, err);
    }

    // Fallback 2: try to fetch a sibling .json file (replace .pbf/.pb with .json)
    try {
        const jsonFilename = filename.replace(/\.(pbf|pb|pbfs?)$/i, '.json');
        if (jsonFilename !== filename) {
            const res2 = await fetch(jsonFilename);
            if (res2.ok) {
                const json = await res2.json();
                console.warn(`Fallback: fetched ${jsonFilename} for ${filename}`);
                return json;
            }
        }
    } catch (err) {
        console.warn(`Fetching fallback JSON failed for ${filename}:`, err);
    }

    // All fallbacks failed — throw a descriptive error
    throw new Error(`Unable to decode ${filename} as geobuf PBF or JSON`);
}
/**
 * Starts an asynchronous download of the given geoJson file
 * Note: it is important that the return value type is the same as loadPBF
 *
 * @param {*} filename
 * @returns {Promise<Object>} the Promise for handling the download
 * @throws an error when a download fails
 */
export async function loadJSON(filename) {
    const txt = await tryFetchCompressedText(filename);
    if (txt !== null) {
        try {
            return JSON.parse(txt);
        } catch (e) {
            console.warn('Parsed compressed text but JSON.parse failed, falling back to network', filename, e);
        }
    }

    const res = await fetch(filename);
    if (!res.ok) throw new Error(`JSON download failed: ${res.status} - ${filename}`);
    return await res.json();
}
