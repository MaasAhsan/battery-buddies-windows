// Copies everything the app needs next to it: the characters from the design page, the font and the icon.
const fs = require('fs'), path = require('path'), here = path.join(__dirname, '..'), app = path.join(here, 'app');
const page = fs.readFileSync(path.join(here, '../designs/index.html'), 'utf8').split('\n');
const a = page.findIndex(l => l.startsWith('const W=90')), b = page.findIndex(l => l.startsWith('const cards='));
if (a < 0 || b < a) throw Error('Could not find the characters in designs/index.html');
// Windows has no rounded system font and no Chalkboard
const js = page.slice(a, b).join('\n').replaceAll('ui-rounded', 'Buddy').replaceAll('"Chalkboard SE"', '"Segoe Print"');
fs.writeFileSync(path.join(app, 'buddies.js'), js + '\n');
fs.copyFileSync(path.join(here, 'node_modules/@fontsource/nunito/files/nunito-latin-800-normal.woff2'), path.join(app, 'buddy.woff2'));
fs.copyFileSync(path.join(here, 'node_modules/@fontsource/nunito/LICENSE'), path.join(app, 'buddy-font-license.txt'));
fs.copyFileSync(path.join(here, '../docs/icon.png'), path.join(app, 'icon.png'));
console.log('app/ is ready');
