#!/usr/bin/env node
// Convert all .pbf files in local/data to .json alongside them.
// Usage: node scripts/convert-pbf-to-json.js [--in-dir local/data] [--out-dir local/data]

const fs = require('fs');
const path = require('path');
// `pbf` may be exported as a default property in some install environments (ESM interop).
const _pbf = require('pbf');
const Pbf = _pbf && _pbf.default ? _pbf.default : _pbf;
const geobuf = require('geobuf');

const argv = require('minimist')(process.argv.slice(2));
const inDir = argv['in-dir'] || 'webview/data/raw_pbf';
const outDir = argv['out-dir'] || 'webview/data/raw_geojson';

if (!fs.existsSync(inDir)) {
  console.error('Input directory does not exist:', inDir);
  process.exit(2);
}

if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}

function convertFile(filePath, outDir) {
  const base = path.basename(filePath, path.extname(filePath));
  const outFile = path.join(outDir, base + '.json');
  console.log('Converting', filePath, '->', outFile);
  const buffer = fs.readFileSync(filePath);
  if (typeof Pbf !== 'function') {
    throw new TypeError('Pbf is not a constructor — check that the "pbf" package is installed and is importable');
  }
  const geojson = geobuf.decode(new Pbf(buffer));
  fs.writeFileSync(outFile, JSON.stringify(geojson));
}

const files = fs.readdirSync(inDir).filter(f => f.toLowerCase().endsWith('.pbf'));
if (files.length === 0) {
  console.log('No .pbf files found in', inDir);
  process.exit(0);
}

for (const f of files) {
  try {
    convertFile(path.join(inDir, f), outDir);
  } catch (err) {
    console.error('Failed to convert', f, err);
  }
}

console.log('Done');
