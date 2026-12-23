// Opens the real window without Resolve: electron test/window.test.electron.js <plugin folder> <picture to save>
// A stand-in for fuscript has to be where Resolve keeps it. It answers like engine.lua: see test/fuscript.sh.
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const [plugin, picture] = process.argv.slice(-2).map((file) => path.resolve(file));
app.setAppPath(plugin);
setTimeout(() => { console.error('The window took too long'); app.exit(1); }, 60_000);

app.once('browser-window-created', (_, window) => window.webContents.once('did-finish-load', async () => {
    try {
        const ask = (code) => window.webContents.executeJavaScript(code);
        const until = async (code) => { while (!await ask(code)) await new Promise((wait) => setTimeout(wait, 100)); };
        await until(`document.getElementById('status').textContent.includes('Stand-in')`);
        assert.equal(await ask(`document.getElementById('generate').disabled`), false);
        fs.writeFileSync(picture, (await window.webContents.capturePage()).toPNG());
        await ask(`document.getElementById('generate').click()`);
        await until(`document.getElementById('status').textContent.startsWith('Done')`);
        assert.ok(window.isVisible() && window.isAlwaysOnTop());
        const styles = path.join(app.getPath('appData'), 'Blackmagic Design', 'DaVinci Resolve', 'Fusion', 'QuickCaptions Styles');
        assert.ok(fs.existsSync(path.join(styles, 'Template previews')), 'the looks folder is in the wrong place');
        console.log('window: all fine');
        app.exit(0);
    } catch (error) {
        console.error(error);
        app.exit(1);
    }
}));
require(path.join(plugin, 'main.js'));
