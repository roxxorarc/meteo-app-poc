import { animationFileType, radarAnimationfiles } from '../scripts/animation-files.js';
import { hasRequiredKeys } from './arguments.js';
import { getConfig } from './config-browser.js';
import { getColorMap } from './config-default.js';
import './customTimeLayer.js';
import { loadBatchInBackground, loadJSON, loadParallelLimited, loadPBF, loadWithCache } from './dataloader.js';
const inputfolder = 'data/raw_geojson/'
const configFile = "animation-config.json";
// (temporary) hack to allow index.html to override the default PT5M animation period for the Leaflet animation
const animationPeriod = (typeof customPeriod !== 'undefined') ? customPeriod : "PT5M";

/**
 * Load data sets, set up visualisation layers and time dimension
 * 
 * @returns nothing
 */
async function init() {
    // wait for DOM ready and window event (load)
    await waitForWindowLoad();
    $('#intro').fadeIn().text('Loading data...');

    // wait for configuration to be read
    let config;
    try {
        config = await getConfig(configFile);
        console.log("Done reading config");
    } catch (err) {
        $('#intro').html(`<p>Configuration load failed!</p>`);
        console.error("Error loading config", err);
        return;
    }

    // retrieve the dataset (pbf or json)
    let dataLayers;
    try {
        showSpinner();
        dataLayers = await loadDatasets({ radarAnimationfiles, inputfolder, config });
        console.log("Data set retrieved");
    } catch (err) {
        $('#intro').html(`<p>Data load failed!</p>`);
        console.error("Error loading data files", err);
        return;
    } finally {
        hideSpinner();
    }

    // TODO retrieve language from web site/app setting
    // set up the Leaflet tile layer
    const tileLayer = createTileLayer(config.tilelayer, config.tilelayer.language);
    console.log("Tile layer set up");

    // Collect the colormap from config
    const colormap = getColorMap(config, "default");

    // set up the TimeDimension layer
    const { timeLayer, baseLayer } = createTimeLayer(dataLayers, colormap);
    console.log("TimeDimension layer set up");

    // Drain any background-loaded batches that arrived early and hook future batches
    try {
        if (typeof window !== 'undefined') {
            // drain existing queue
            const q = window._radarBackgroundQueue || [];
            q.forEach(entry => {
                if (entry && Array.isArray(entry.data)) {
                    entry.data.forEach(d => { if (d) baseLayer.addData(d); });
                }
            });
            // listen for future batches
            window.addEventListener('radarBackgroundLoaded', (e) => {
                const det = e && e.detail;
                if (det && Array.isArray(det.data)) det.data.forEach(d => { if (d) baseLayer.addData(d); });
            });
        }
    } catch (e) {
        console.warn('Failed to attach background batch handler', e);
    }

    // Determine animation start and finish times
    let dataInterval;
    try {
        dataInterval = getInterval(dataLayers);
    } catch (err) {
        // dataLayers may be partial at this point; derive interval from filenames instead
        dataInterval = computeIntervalFromFilenames(radarAnimationfiles, inputfolder);
        console.warn('Using filenames to compute data interval because dataLayers are incomplete', dataInterval);
    }
    const timediff = getDuration(dataInterval);

    // Modify the introduction on the web page
    $('#intro').html(`<p>Animating radar images (duration ${timediff} min)</p>`);
    console.log(`start: ${dataInterval.start} – end: ${dataInterval.end} (${timediff} min)`);

    // When all is ready, start the app
    animateGeoJson({ config, tileLayer, dataLayers, timeLayer, dataInterval });
}

// Buffer any background events until the UI (timeLayer) is ready
if (typeof window !== 'undefined') {
    window._radarBackgroundQueue = window._radarBackgroundQueue || [];
    window.addEventListener('radarBackgroundLoaded', (e) => {
        // store batches as they arrive; they'll be drained after timeLayer exists
        window._radarBackgroundQueue.push(e.detail);
    });
}

/**
 * Create a loader function that uses a dedicated Worker for decoding when available.
 * The returned loaderFn(filename) -> Promise<data>
 */
function createWorkerLoader(workerPath = 'scripts/bg-decode-worker.js') {
    if (typeof Worker === 'undefined') return null;
    try {
        const worker = new Worker(workerPath);
        const pending = new Map();
        let id = 0;
        worker.onmessage = (ev) => {
            const { id: mid, error, data } = ev.data || {};
            const cb = pending.get(mid);
            if (!cb) return;
            pending.delete(mid);
            if (error) cb.reject(error);
            else cb.resolve(data);
        };
        return function loader(filename) {
            return new Promise((resolve, reject) => {
                const myid = ++id;
                pending.set(myid, { resolve, reject });
                try {
                    // ensure worker fetch uses absolute URL so relative paths are not resolved
                    // against the worker script location (which would cause /scripts/data/...)
                    const absoluteUrl = (typeof window !== 'undefined' && typeof window.location !== 'undefined')
                        ? new URL(filename, window.location.href).href
                        : filename;
                    worker.postMessage({ cmd: 'decode', id: myid, url: absoluteUrl });
                } catch (e) {
                    pending.delete(myid);
                    reject(e);
                }
            });
        };
    } catch (e) {
        console.warn('Failed to create bg worker loader', e);
        return null;
    }
}

/**
 * Extract the start and end time from the geoJson features.properties
 * 
 * @param {Object} dataLayers the geoJson data
 * @returns an object containing start and end timestamps
 */
function getInterval(dataLayers) {
    if (!Array.isArray(dataLayers) || dataLayers.length === 0) {
        throw new Error("dataLayers should be a non-empty array");
    }

    const first = dataLayers[0]?.features?.[0]?.properties?.time;
    const last = dataLayers[dataLayers.length - 1]?.features?.[0]?.properties?.time;

    if (!first || !last) {
        throw new Error("Cannot determine start or end time from dataLayers.");
    }

    return { start: first, end: last };
}

/**
 * Calculate the time difference between two UTC timestamps (in minutes)
 * @param {Object} interval the start and end timestamp
 * @param {string} start ISO date time string (UTC)
 * @param {string} end ISO date time string (UTC)
 * @returns the time difference
 */
function getDuration(interval) {
    const keylist = ['start', 'end'];
    if (!hasRequiredKeys(interval, keylist)) {
        throw new Error(`Object 'interval' is missing at least one property ${keylist}`);
    }
    return Math.floor(Math.abs(new Date(interval.end) - new Date(interval.start)) / (60 * 1000));
}

/**
 * Wait for DOM ready/Window load so that building the visualisation layers doesn't fail
 */
async function waitForWindowLoad() {
    // wait for DOM ready, if not already passed
    if (document.readyState === 'loading') {
        await new Promise(resolve => $(document).ready(resolve));
    }
    console.log("DOM ready");

    // wait for window even (load), if not already passed
    if (document.readyState !== 'complete') {
        await new Promise(resolve => $(window).on('load', resolve));
    }
    console.log("Window load ok");
}

/**
 * Load the radar animation data set
 * @param {Object} options The option list
 * @param {string[]} options.radarAnimationfiles the data filenames (pbf or json)
 * @param {string} options.inputfolder the folder (path) containing the radarAnimationfiles
 * @param {Object} options.config Configuration in JSON format
 * @returns the data set
 */
async function loadDatasets({ radarAnimationfiles, inputfolder, config }) {
    // Make sure that radarAnimationfiles has been declared.
    // (will resolve if animation-files.js is imported and complete)
    if (typeof radarAnimationfiles === 'undefined'
        || !Array.isArray(radarAnimationfiles)
        || radarAnimationfiles.length == 0) {
        console.log(radarAnimationfiles)
        throw new Error("No animation files available!");
    }

    // sort the animation files
    radarAnimationfiles.sort((path1, path2) => path1.localeCompare(path2));

    // Pre-pend the input folder to each filename in the list of geoJson contours and initialise the data
    const geoJsonDownloads = radarAnimationfiles.map(item => inputfolder + item);

    // start downloads using an initial-fast + background-batch strategy
    // Do not use config.geojson.mode for rendering; use animationFileType from animation-files.js
    const workerLoader = createWorkerLoader();

    // helper loader: prefer worker decoding if available, fallback to loadPBF
    const decodeLoader = async (filename) => {
        // try worker first
        if (workerLoader) {
            try {
                return await workerLoader(filename);
            } catch (e) {
                console.warn('Worker decode failed, falling back to main-thread decode for', filename, e);
            }
        }
        return await loadPBF(filename);
    };

    // choose behaviour per file type
    if (animationFileType === 'json') {
        // load small number in parallel quickly, then background load rest
        const initialFrames = (config && config.animation && config.animation.initialFrames) || 12;
        const total = geoJsonDownloads.length;
        const indices = new Set();
        // ensure we load first N and the last frame for interval computation
        for (let i = 0; i < Math.min(initialFrames, total); i++) indices.add(i);
        if (total > 0) indices.add(total - 1);

        const initialFiles = Array.from(indices).sort((a, b) => a - b).map(i => geoJsonDownloads[i]);
        // load initial using cache-aware loader
        const initialResults = await loadParallelLimited(initialFiles.map((f, idx) => f), (f) => loadWithCache(f, loadJSON), Math.min(6, initialFiles.length));

        // assemble result array with placeholders for not-yet-loaded frames
        const results = new Array(total);
        // place initial results
        Array.from(indices).forEach((index, j) => {
            results[index] = initialResults[j];
        });

        // start background batches for remaining files
        const remaining = geoJsonDownloads.filter((_, idx) => !indices.has(idx));
        // kick off background but don't await
        loadBatchInBackground(remaining, loadJSON, { batchSize: 15, concurrency: 3, cacheName: 'radar-frames' }).catch(e => console.warn('Background batch load failed', e));

        return results;
    } else if (animationFileType === 'pbf') {
        const initialFrames = (config && config.animation && config.animation.initialFrames) || 12;
        const total = geoJsonDownloads.length;
        const indices = new Set();
        for (let i = 0; i < Math.min(initialFrames, total); i++) indices.add(i);
        if (total > 0) indices.add(total - 1);

        const initialFiles = Array.from(indices).sort((a, b) => a - b).map(i => geoJsonDownloads[i]);
        const wrappedLoader = (fn) => loadWithCache(fn, decodeLoader, 'radar-frames');
        const initialResults = await loadParallelLimited(initialFiles, wrappedLoader, Math.min(6, initialFiles.length));

        const results = new Array(total);
        Array.from(indices).forEach((index, j) => {
            results[index] = initialResults[j];
        });

        const remaining = geoJsonDownloads.filter((_, idx) => !indices.has(idx));
        // background batches using decodeLoader (which will use worker when available)
        loadBatchInBackground(remaining, decodeLoader, { batchSize: 2, concurrency: 5, cacheName: 'radar-frames' }).catch(e => console.warn('Background batch load failed', e));

        return results;
    } else {
        throw Error(`Illegal animation file type '${animationFileType}'`);
    }
}

/**
 * Creates a tile layer according to given config object. The config should contain properties
 * - url: the tile server URL
 * - minZoom: minimum zoom level
 * - maxZoom: maximum zoom level
 * - attributions: an array of attribution hrefs (for copyright purposes)
 * 
 * @param {Object} tileConfig 
 * @param {string} language the language settings for the tile server (for community names)
 * @returns the tile layer
 */
function createTileLayer(tileConfig, language) {
    // Make sure that the config object defines the necessary keys
    const keylist = ['url', 'minZoom', 'maxZoom', 'attributions'];
    if (!hasRequiredKeys(tileConfig, keylist)) {
        throw new Error(`Object 'tileConfig' is missing at least one property ${keylist}`);
    }

    // If there is an {s} in the tile layer URL, it allows browsers to issue multiple tile requests in 
    // parallel, resulting in faster map load, e.g. https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png
    return L.tileLayer(tileConfig.url, {
        // tile language: nl, fr, de, en
        lang: language,
        attribution: `@ ${tileConfig.attributions.join(' | ')}`,
        minZoom: tileConfig.minZoom,
        maxZoom: tileConfig.maxZoom
    });
}

/**
 * Set up the TimeDimension layer from a given data layer, using a color map
 * @param {*} dataLayers the geoJson data
 * @param {*} colormap the color map
 * @returns the TimeDimension layer
 */
function createTimeLayer(dataLayers, colormap) {
    // 1) Create an empty GeoJSON layer with styling
    const rainRateLayer = L.geoJson(null, {
        style(feature) {
            const v = feature.properties.value;
            const col = colormap[v];
            if (!colormap.hasOwnProperty(v)) {
                console.warn(`Geen kleur voor waarde: ${v}`);
            }

            return {
                color: col !== "undefined" ? col : "#FFF",
                weight: 0,
                opacity: 1,
                fillRule: 'nonzero',
                stroke: false,
            };
        }
        /*,
        onEachFeature(feature, layer) {
            // console.log('Geometry type:', feature.geometry.type);
            // console.log('Geometry content:', JSON.stringify(feature.geometry, null, 2));
        }
        */
    });

    // 2) Add all GeoJSON data sets (some entries may be undefined while background loads)
    dataLayers.forEach(d => { if (d) rainRateLayer.addData(d); });

    // 3) Create the TimeDimension layer based on this GeoJSON-layer
    const tdLayer = L.timeDimension.layer.customGeoJson(rainRateLayer, {
        updateTimeDimension: true,
        duration: animationPeriod,
    });
    
    return { timeLayer: tdLayer, baseLayer: rainRateLayer };
}

/**
 * Derive a start/end ISO timestamps from filenames like geocontours-YYYYMMDDHHMM(.pbf|.json)
 */
function computeIntervalFromFilenames(files, inputfolder) {
    if (!Array.isArray(files) || files.length === 0) throw new Error('No files to compute interval');
    const re = /(\d{12})/;
    const times = files.map(f => {
        const m = f.match(re);
        if (!m) return null;
        const s = m[1];
        const year = parseInt(s.slice(0, 4), 10);
        const month = parseInt(s.slice(4, 6), 10) - 1;
        const day = parseInt(s.slice(6, 8), 10);
        const hour = parseInt(s.slice(8, 10), 10);
        const minute = parseInt(s.slice(10, 12), 10);
        return new Date(Date.UTC(year, month, day, hour, minute)).toISOString();
    }).filter(Boolean);
    if (times.length === 0) throw new Error('No timestamps found in filenames');
    times.sort();
    return { start: times[0], end: times[times.length - 1] };
}

/**
 * Create a Leaflet map an add the given layers to it
 * @param {Object} options object containing the method options:
 * @param {Object} options.config json config object
 * @param {L.TileLayer} options.tileLayer the tile layer for the map
 * @param {L.TimeDimension.Layer.CustomGeoJson} options.timeLayer the time layer (=the geoJson data layer with a TimeDimension)
 * @param {Object} dataInterval the interval object containing start and end timestamps
 */
function animateGeoJson({ config, tileLayer, timeLayer, dataLayers, dataInterval }) {
    // Create the map (with time dimension) and set its view to BE (with focus on Belux)
    const geographical_center_BE = [50.6411, 4.6687];
    const beluxBounds = L.latLngBounds(
        [49.3, 2.5],  // SW point
        [51.6, 6.5]   // NE point
    );

    const map = L.map('map', {
        zoom: 7,
        zoomSnap: 0.5,
        center: geographical_center_BE,
        minZoom: config.tilelayer.minZoom, // 5-7: country/region
        maxZoom: config.tilelayer.maxZoom, // 18-19: street level, buildings, details
        maxBounds: beluxBounds,
        maxBoundsViscosity: 0.8,
        fullscreenControl: true,
        layers: [tileLayer],
        timeDimension: true,
        timeDimensionControl: true,
        timeDimensionOptions: {
            timeInterval: `${dataInterval.start}/${dataInterval.end}`,
            period: animationPeriod
        },
        timeDimensionControlOptions: {
            position: 'bottomleft',
            autoPlay: true,
            timeSlider: true,
            timeSliderDragUpdate: true,
            loopButton: false,
            timeZones: ['Local', 'UTC'],
            displayDate: true,
            playerOptions: {
                transitionTime: 1000 / config.animation.fps,
                loop: true,
            },
            speedSlider: false,
        },
    });

    // Making sure that mobile devices render the map correclty
    const isMobile = window.innerWidth < 600;
    map.fitBounds(beluxBounds, {
        maxZoom: isMobile ? 8 : 10
    });
    
    // Making sure that the map renders correctly during fullscreenchange or resize events
    window.addEventListener('resize', function () {
        map.invalidateSize();
    });

    // Adding the base layer and the user location
    tileLayer.addTo(map);

    // Add the TimeDimension layer to the map
    timeLayer.addTo(map);

    let precipLegend = L.control({
        position: 'topright'
    });
    // TODO use a general language setting from browser/app
    precipLegend.onAdd = function (map) {
        const div = L.DomUtil.create('div', 'precip-legend');

        return div;
    }
    // precipLegend.addTo(map);

}

/**
 * Show a load spinner
 * Pre-condition: <div id="spinner" class="loading-spinner"></div> should be defined in the HTML
 */
function showSpinner() {
    $('#spinner').addClass('visible');
}

/**
 * Hide a load spinner
 * Pre-condition: <div id="spinner" class="loading-spinner"></div> should be defined in the HTML
 */
function hideSpinner() {
    $('#spinner').removeClass('visible');
}

/**
 * Retrieve a circle marker of a given color for the specified coordinates
 * @param {*} latitude the lat coords
 * @param {*} longitude the lng coords
 * @param {*} markerColor the circle color, e.g. #ff0000 or 'blue'
 * @returns the circle marker
 */
function getMarker(latitude, longitude, markerColor) {
    return L.circleMarker([latitude, longitude], {
        color: markerColor,
        fillOpacity: 0.5,
        radius: 5
    });
}

init();
