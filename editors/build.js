// Puts the app for one editor together: node editors/build.js blender <folder>
// It shares the window, the animations and the caption rules with the Resolve version in plugin/.
const fs = require('node:fs');
const path = require('node:path');

const EDITORS = { blender: 'Blender', premiere: 'Premiere', shotcut: 'Shotcut' };
const SHARED = ['animations.js', 'captions.js', 'drawing.js', 'update.js', 'window.js', 'window.css', 'open-sans.woff2', 'reels.png', 'shorts.png', 'tiktok.png', 'font-licenses.txt'];
const VERSION = '1.0.1';

function build(editor, out) {
    if (!EDITORS[editor]) throw new Error(`Pick one of ${Object.keys(EDITORS).join(', ')}`);
    const root = path.join(__dirname, '..');
    fs.rmSync(out, { recursive: true, force: true });
    fs.cpSync(path.join(__dirname, 'app'), out, { recursive: true });
    for (const file of SHARED) fs.copyFileSync(path.join(root, 'plugin', file), path.join(out, file));
    fs.cpSync(path.join(root, 'fonts'), path.join(out, 'fonts'), { recursive: true });
    const name = `QuickCaptions for ${EDITORS[editor]}`;
    fs.writeFileSync(path.join(out, 'package.json'), JSON.stringify({
        name: `quickcaptions-${editor}`, productName: name, version: VERSION, main: 'main.js', editor,
        repository: 'aerocreative/QuickCaptions',
        updates: { prefix: `${editor}-v`, file: `QuickCaptions-${EDITORS[editor]}-Setup.exe` },
    }, null, 4));
}

module.exports = { EDITORS, VERSION, build };
if (require.main === module) build(process.argv[2], path.resolve(process.argv[3]));
