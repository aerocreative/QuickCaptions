// Opens the window and passes its requests on: files to store.js, everything in Resolve to engine.lua.
const { app, BrowserWindow, ipcMain, session } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { openStore, safeName } = require('./store.js');
const { toLua } = require('./lua.js');

const MAC = process.platform === 'darwin';
const SCRIPT_HOST = MAC
    ? '/Applications/DaVinci Resolve/DaVinci Resolve.app/Contents/Libraries/Fusion/fuscript'
    : path.join(process.env.ProgramFiles, 'Blackmagic Design', 'DaVinci Resolve', 'fuscript.exe');
// Resolve's own folder for the person using it. On a Mac it has no "Support" level.
const FOLDER = path.join(app.getPath('appData'), 'Blackmagic Design', 'DaVinci Resolve', MAC ? '' : 'Support', 'Fusion', 'QuickCaptions Styles');
const QUICK = 20_000;

const running = new Set();
let closing = false; // the window was closed while something was running

// Runs one job in Resolve. Resolves to the job's answer, or to { problem } when it can't be done.
function run(job, { timeout, onProgress } = {}) {
    return new Promise((finish) => {
        const host = spawn(SCRIPT_HOST, ['-q', '-l', 'lua', path.join(__dirname, 'engine.lua')], {
            stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, timeout,
        });
        running.add(host);
        let answer = { problem: 'connect' };
        let unread = '';
        host.stdout.setEncoding('utf8');
        host.stdout.on('data', (chunk) => {
            const lines = (unread + chunk).split('\n');
            unread = lines.pop();
            for (const line of lines) {
                if (!line.startsWith('QC ')) continue;
                const said = JSON.parse(line.slice(3));
                if (said.progress === undefined) answer = said;
                else onProgress?.(said.progress);
            }
        });
        const done = () => {
            running.delete(host);
            finish(answer);
            if (closing && !running.size) app.quit();
        };
        host.on('error', done);
        host.on('close', done);
        // The host can be gone before it has read everything. 'close' reports that.
        host.stdin.on('error', () => {});
        host.stdin.end(toLua(job));
    });
}

function answerWindow(store) {
    const report = (event) => (amount) => event.sender.isDestroyed() || event.sender.send('progress', amount);

    ipcMain.handle('load', () => store.load());
    ipcMain.handle('keep-settings', (_, settings) => store.keepSettings(settings));
    ipcMain.handle('keep-presets', (_, presets) => store.keepPresets(presets));
    ipcMain.handle('read', () => run({ name: 'read' }, { timeout: QUICK }));
    // No time limit, because a long timeline takes a while.
    ipcMain.handle('subtitle', (event, timeline) => run({ name: 'subtitle', timeline }, { onProgress: report(event) }));
    ipcMain.handle('listen', (event) => run({ name: 'listen' }, { onProgress: report(event) }));
    ipcMain.handle('save-look', async (_, asked) => {
        const name = safeName(asked) || 'Look';
        const file = store.lookFile(name);
        const answer = await run({ name: 'save', file: `${file}.new` }, { timeout: QUICK });
        if (answer.problem) return answer;
        store.swapIn(file, () => {});
        return { name };
    });
    ipcMain.handle('generate', async (event, job) => {
        const answer = await run({
            ...job, name: 'generate',
            look: job.look ? store.lookFile(job.look) : undefined,
            preview: job.template ? store.previewFile(job.template) : undefined,
        }, { onProgress: report(event) });
        return answer;
    });
}

function openWindow() {
    const window = new BrowserWindow({
        width: 840, height: 720, minWidth: 400, minHeight: 400, useContentSize: true,
        title: 'QuickCaptions', backgroundColor: '#1b1b1f',
        // A normal window disappears behind Resolve as soon as someone clicks the timeline.
        alwaysOnTop: true,
        webPreferences: { preload: path.join(__dirname, 'preload.js') },
    });
    window.removeMenu();
    // A full-screen Resolve has a space of its own on a Mac, where other windows don't show without this.
    if (MAC) window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    window.webContents.on('will-navigate', (event) => event.preventDefault());
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    // Stopping halfway would leave loose titles on the timeline and lose In and Out, so a job finishes first.
    window.on('close', (event) => {
        if (!running.size) return;
        event.preventDefault();
        closing = true;
        window.hide();
    });
    window.loadFile('index.html');
    return window;
}

if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on('window-all-closed', () => app.quit());
    app.whenReady().then(() => {
        // With a language set, Chromium downloads a spelling dictionary.
        session.defaultSession.setSpellCheckerLanguages([]);
        answerWindow(openStore(FOLDER));
        const window = openWindow();
        app.on('second-instance', () => {
            if (window.isMinimized()) window.restore();
            closing = false;
            window.show();
        });
    });
}
