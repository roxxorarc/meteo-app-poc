// scripts/strip-props.js
const fs = require('fs');
const path = require('path');
const dirIn = path.resolve(process.argv[2] || 'local/data-optimized');
const dirOut = path.resolve(process.argv[3] || dirIn);
fs.readdirSync(dirIn).filter(f => f.endsWith('.tmp.json') || f.endsWith('.json')).forEach(file => {
  const p = path.join(dirIn, file);
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (j.features) {
    j.features.forEach(feat => {
      const props = feat.properties || {};
      feat.properties = { value: props.value, time: props.time };
    });
  }
  const outName = file.replace('.tmp.json', '.json');
  fs.writeFileSync(path.join(dirOut, outName), JSON.stringify(j));
});