'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const output = path.join(root, '.local/loading-site/dist');
for (const folder of ['css', 'js', 'assets/loading']) fs.mkdirSync(path.join(output, folder), { recursive: true });
for (const file of ['css/loading.css', 'js/loading.js', 'assets/rickys-meat-shop-logo.png', 'assets/loading/butcher-shop.png', 'assets/loading/BarlowCondensed-Bold.ttf', 'assets/loading/OFL.txt', 'assets/loading/ASSET-NOTES.txt']) {
  fs.copyFileSync(path.join(root, file), path.join(output, file));
}
const html = fs.readFileSync(path.join(root, 'assets/loading/index.html'), 'utf8')
  .replace('href="../rickys-meat-shop-logo.png"', 'href="assets/rickys-meat-shop-logo.png"')
  .replace('href="BarlowCondensed-Bold.ttf"', 'href="assets/loading/BarlowCondensed-Bold.ttf"')
  .replace('href="../../css/loading.css"', 'href="css/loading.css"')
  .replace('src="../../js/loading.js"', 'src="js/loading.js"');
fs.writeFileSync(path.join(output, 'index.html'), html);
console.log(`Prepared standalone loading preview: ${output}`);
