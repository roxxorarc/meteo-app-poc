#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const argv = require('minimist')(process.argv.slice(2));

const inDir = argv['in-dir'] || 'data';
const outDir = argv['out-dir'] || path.join(inDir, '..', `${path.basename(inDir)}-short`);
const ratio = parseFloat(argv.ratio || argv.r || 0.1);

if (!(ratio > 0 && ratio <= 1)) {
  console.error('Invalid --ratio. Must be > 0 and <= 1');
  process.exit(2);
}

if (!fs.existsSync(inDir)) {
  console.error('Input directory does not exist:', inDir);
  process.exit(2);
}

if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

function sampleRing(ring, ratio) {
  if (!Array.isArray(ring) || ring.length === 0) return ring;
  if (ring.length <= 4) return ring;

  const target = Math.max(4, Math.round(ring.length * ratio));
  if (target >= ring.length) return ring;

  const sampled = [];
  const step = ring.length / target;
  for (let i = 0; i < target; i++) {
    const idx = Math.floor(i * step);
    sampled.push(ring[idx]);
  }

  const first = sampled[0];
  const last = sampled[sampled.length - 1];
  if (!first || !last || first[0] !== last[0] || first[1] !== last[1]) {
    sampled.push([first[0], first[1]]);
  }

  if (sampled.length < 4) return ring;
  return sampled;
}

function shortenGeometry(geom, ratio) {
  if (!geom || !geom.type) return geom;
  const t = geom.type;
  if (t === 'Polygon') {
    const newRings = geom.coordinates.map(r => sampleRing(r, ratio));
    return { type: 'Polygon', coordinates: newRings };
  }
  if (t === 'MultiPolygon') {
    const newMulti = geom.coordinates.map(poly => poly.map(r => sampleRing(r, ratio)));
    return { type: 'MultiPolygon', coordinates: newMulti };
  }

  return geom;
}

function processFile(filePath, outDir, ratio) {
  const base = path.basename(filePath);
  const outFile = path.join(outDir, base);
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const json = JSON.parse(raw);
    if (!json || !Array.isArray(json.features)) {
      console.warn('Skipping non-featurecollection file:', filePath);
      return { file: filePath, skipped: true };
    }
    let totalCoordsBefore = 0;
    let totalCoordsAfter = 0;
    const newFeatures = json.features.map(f => {
      const geom = f.geometry;
      function countCoords(g) {
        if (!g) return 0;
        if (g.type === 'Polygon') return g.coordinates.reduce((s, r) => s + (Array.isArray(r) ? r.length : 0), 0);
        if (g.type === 'MultiPolygon') return g.coordinates.reduce((s, poly) => s + poly.reduce((ss, r) => ss + (Array.isArray(r) ? r.length : 0), 0), 0);
        return 0;
      }
      totalCoordsBefore += countCoords(geom);
      const newGeom = shortenGeometry(geom, ratio);
      totalCoordsAfter += countCoords(newGeom);
      return Object.assign({}, f, { geometry: newGeom });
    });
    const out = Object.assign({}, json, { features: newFeatures });
    fs.writeFileSync(outFile, JSON.stringify(out));
    return { file: filePath, skipped: false, before: totalCoordsBefore, after: totalCoordsAfter };
  } catch (err) {
    return { file: filePath, error: String(err) };
  }
}

const files = fs.readdirSync(inDir).filter(f => f.toLowerCase().endsWith('.json'));
if (files.length === 0) {
  console.log('No JSON files found in', inDir);
  process.exit(0);
}

const results = [];
for (const f of files) {
  const res = processFile(path.join(inDir, f), outDir, ratio);
  results.push(res);
}

let totalBefore = 0, totalAfter = 0, converted = 0, errors = 0, skipped = 0;
for (const r of results) {
  if (r.skipped) skipped++;
  else if (r.error) errors++;
  else {
    converted++;
    totalBefore += r.before || 0;
    totalAfter += r.after || 0;
  }
}

console.log('Processed', results.length, 'files ->', converted, 'converted,', skipped, 'skipped,', errors, 'errors');
if (converted) {
  console.log('Total coords before:', totalBefore, 'after:', totalAfter, 'reduction:', ((1 - totalAfter / totalBefore) * 100).toFixed(1) + '%');
}
console.log('Output directory:', outDir);
console.log('Example run: node scripts/shorten-geojson.js --in-dir ./data --out-dir ./data-short --ratio 0.1');
