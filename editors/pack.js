// Turns an unpacked Electron and this repository into the finished app: node editors/pack.js blender <electron> <out>
// <electron> is the unpacked official download, for Windows or for a Mac. Nothing in it is changed but names.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { build, EDITORS, VERSION } = require('./build.js');

const [editor, electron, out] = process.argv.slice(2);
const name = `QuickCaptions for ${EDITORS[editor]}`;
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

if (fs.existsSync(path.join(electron, 'Electron.app'))) {
    const app = path.join(out, `${name}.app`);
    execFileSync('ditto', [path.join(electron, 'Electron.app'), app]);
    const contents = path.join(app, 'Contents');
    fs.renameSync(path.join(contents, 'MacOS', 'Electron'), path.join(contents, 'MacOS', name));
    const set = (key, value) => execFileSync('plutil', ['-replace', key, '-string', value, path.join(contents, 'Info.plist')]);
    set('CFBundleExecutable', name);
    set('CFBundleName', name);
    set('CFBundleDisplayName', name);
    set('CFBundleIdentifier', `com.aerocreative.quickcaptions.${editor}`);
    set('CFBundleShortVersionString', VERSION);
    set('CFBundleVersion', VERSION);
    fs.rmSync(path.join(contents, 'Resources', 'default_app.asar'));
    build(editor, path.join(contents, 'Resources', 'app'));
    // Signed for no one in particular. Apple's chips don't start an app without any signature.
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
} else {
    fs.cpSync(electron, out, { recursive: true });
    fs.renameSync(path.join(out, 'electron.exe'), path.join(out, `${name}.exe`));
    fs.rmSync(path.join(out, 'resources', 'default_app.asar'));
    build(editor, path.join(out, 'resources', 'app'));
}
