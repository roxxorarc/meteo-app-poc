const fs = require('fs');
const path = require('path');
const argv = require('minimist')(process.argv.slice(2));


const dir = argv['dir'] || 'short_geojson';

const dataDir = path.join(__dirname, '../webview/data/', dir);
const outFile = path.join(__dirname, '..', 'utils', 'data-bundled.ts');

const files = fs.readdirSync(dataDir).filter(f => f.endsWith('.json')).sort();

const imports = files.map((f, i) => `const f${i} = require('../webview/data/${dir}/${f}');`).join('\n');
const arr = files.map((f, i) => `f${i}`).join(', ');
const namesArr = files.map(f => `'${f}'`).join(', ');

const content = `// Generated file - do not edit by hand
${imports}

export const bundledGeojsonFiles = [${arr}];
export const bundledGeojsonFileNames = [${namesArr}];
`;

fs.writeFileSync(outFile, content, 'utf8');
console.log('Wrote', outFile, 'with', files.length, 'files');
