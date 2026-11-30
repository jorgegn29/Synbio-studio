const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const templatePath = path.join(rootDir, 'build', 'flatpak.template.yml');
const outputDir = path.join(rootDir, 'release', 'flatpak');
const outputPath = path.join(outputDir, 'io.synbiostudio.app.yml');

fs.mkdirSync(outputDir, { recursive: true });
fs.copyFileSync(templatePath, outputPath);

console.log(`Flatpak manifest generated at ${outputPath}`);
