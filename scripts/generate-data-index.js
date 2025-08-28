const fs = require('fs');
const path = require('path');

const dataDir = path.join(__dirname, '..', 'data');
const outFile = path.join(__dirname, '..', 'utils', 'data-bundled.ts');

const files = fs.readdirSync(dataDir).filter(f => f.endsWith('.json')).sort();

const imports = files.map((f, i) => `const f${i} = require('../data/${f}');`).join('\n');
const arr = files.map((f, i) => `f${i}`).join(', ');
const namesArr = files.map(f => `'${f}'`).join(', ');

const content = `// Generated file - do not edit by hand
${imports}

export const bundledGeojsonFiles = [${arr}];
export const bundledGeojsonFileNames = [${namesArr}];
`;

fs.writeFileSync(outFile, content, 'utf8');
console.log('Wrote', outFile, 'with', files.length, 'files');
