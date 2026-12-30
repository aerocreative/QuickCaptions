// Uses the finished app the way a person would, and writes down what its window says:
// electron editors/try/drive.js <app folder> <results folder> <project or .srt to open, or -> [--link=...]
const { app, BrowserWindow, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const [source, results, open] = process.argv.slice(process.argv.findIndex((arg) => arg.endsWith('drive.js')) + 1).filter((arg) => !arg.startsWith('--'));
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
fs.mkdirSync(results, { recursive: true });
const log = (text) => fs.appendFileSync(path.join(results, 'log.txt'), `${text}\n`);
app.setPath('appData', path.join(results, 'settings'));
app.setPath('userData', path.join(results, 'settings', 'window'));
dialog.showOpenDialog = async () => ({ filePaths: [path.resolve(open)] });
require(path.resolve(source, 'main.js'));

// Windows stops drawing a window that something else covers, and this one may be behind an editor.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

app.whenReady().then(async () => {
    await wait(2500);
    const page = BrowserWindow.getAllWindows()[0].webContents;
    page.on('console-message', ({ message }) => log(`console: ${message}`));
    const run = (code) => page.executeJavaScript(code, true);
    const status = () => run('document.getElementById("status").textContent');
    const picture = async (name) => fs.writeFileSync(path.join(results, `${name}.png`), (await page.capturePage()).toPNG());
    try {
        log(`opened: ${await status()}`);
        if (open !== '-') {
            await run(`document.getElementById("${open.endsWith('.srt') ? 'open-srt' : 'open-project'}").click()`);
            await wait(1500);
            log(`read: ${await status()}`);
        }
        await run('dispatchEvent(new Event("pointerdown"))');
        log(`fonts on this computer: ${await run('queryLocalFonts().then((fonts) => fonts.length, (error) => error.message)')}`);
        await wait(500);
        log(`fonts in the list: ${await run('document.getElementById("font").options.length')}`);
        await picture('window');
        for (const { output, highlight, animation } of [
            { output: 'clips', highlight: true, animation: 'Snikky Snake' },
            { output: 'text', highlight: false, animation: 'Pop Up V01' },
            { output: 'text', highlight: true, animation: 'Snap Disco' },
        ]) {
            await run(`change(${JSON.stringify({ output, highlight, animation })})`);
            const begun = Date.now();
            await run('document.getElementById("generate").click()');
            do await wait(100); while (await run('busy') && Date.now() - begun < 120000);
            await wait(300);
            log(`${output}, ${animation}: ${await status()} (${Date.now() - begun} ms)`);
        }
        await picture('done');
        // Cancel, with enough to draw that it's still going.
        await run('change({ output: "clips", animation: "Zoom In" })');
        await run('document.getElementById("generate").click()');
        for (let i = 0; i < 100 && await run('document.getElementById("cancel").hidden'); i++) await wait(10);
        await wait(100);
        await picture('busy');
        await run('document.getElementById("cancel").click()');
        while (await run('busy')) await wait(50);
        log(`cancel: ${await status()}`);
    } catch (error) {
        log(`failed: ${error.stack}`);
    }
    log('end');
    app.quit();
});
