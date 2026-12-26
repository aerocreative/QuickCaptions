// Opens the window and passes its requests on: files to store.js, everything in Resolve to engine.lua.
const { app, BrowserWindow, ipcMain, screen, session } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { openStore, safeName } = require('./store.js');
const { toLua } = require('./lua.js');
const { offerUpdate } = require('./update.js');
const { repository, version } = require('./package.json');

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
            finish(host.killed ? { problem: 'busy' } : answer); // only the time limit kills it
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
    ipcMain.handle('height', () => run({ name: 'height' }, { timeout: QUICK }));
    // No time limit, because a long timeline takes a while.
    ipcMain.handle('subtitle', (event, timeline) => run({ name: 'subtitle', timeline }, { onProgress: report(event) }));
    ipcMain.handle('listen', (event) => run({ name: 'listen' }, { onProgress: report(event) }));
    ipcMain.handle('save-look', async (_, asked) => {
        const name = safeName(asked) || 'Look';
        const file = store.lookFile(name);
        // The window only warns about replacing a look when the name is exactly the same.
        if (name !== asked && fs.existsSync(file)) return { problem: 'taken' };
        const answer = await run({ name: 'save', file: `${file}.new` }, { timeout: QUICK });
        if (answer.problem) return answer;
        store.swapIn(file, () => {});
        return { name };
    });
    ipcMain.handle('generate', (event, job) => {
        return run({
            ...job, name: 'generate',
            look: job.look ? store.readLook(job.look) : undefined,
            preview: job.template ? store.previewFile(job.template) : undefined,
        }, { onProgress: report(event) });
    });
}

// Where the window was last time, as long as the middle of its title bar is still on a screen.
function lastBounds(store) {
    const { x, y, width, height } = store.lastWindow();
    const seen = screen.getAllDisplays().some(({ workArea: area }) => x + width / 2 > area.x && x + width / 2 < area.x + area.width
        && y >= area.y && y < area.y + area.height - 40);
    return seen ? { x, y, width, height } : { width: 840, height: 720, useContentSize: true };
}

function openWindow(store) {
    const window = new BrowserWindow({
        ...lastBounds(store), minWidth: 400, minHeight: 400,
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
        try {
            store.keepWindow(window.getNormalBounds());
        } catch {
            // Then it opens in the middle next time.
        }
        if (!running.size) return;
        event.preventDefault();
        closing = true;
        window.hide();
    });
    window.loadFile('index.html');
    return window;
}

// Nothing in this folder is locked while the window is open, so the installer can replace it and the window starts again.
function install(file) {
    return new Promise((finish, fail) => {
        const installer = spawn(file, ['/SILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/NOCLOSEAPPLICATIONS'], { stdio: 'ignore' });
        installer.on('error', fail);
        installer.on('exit', (code) => {
            fs.rmSync(path.dirname(file), { recursive: true, force: true }); // the folder update.js made for it
            if (code !== 0) return fail(new Error(`the installer stopped with code ${code}`));
            app.relaunch();
            app.exit();
            finish();
        });
    });
}

if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on('window-all-closed', () => app.quit());
    app.whenReady().then(() => {
        // With a language set, Chromium downloads a spelling dictionary.
        session.defaultSession.setSpellCheckerLanguages([]);
        const store = openStore(FOLDER);
        answerWindow(store);
        const window = openWindow(store);
        app.on('second-instance', () => {
            if (window.isMinimized()) window.restore();
            closing = false;
            window.show();
        });
        window.webContents.once('did-finish-load', () => offerUpdate(window,
            { name: 'QuickCaptions', repo: repository, prefix: 'v', file: 'QuickCaptions-Setup.exe', version }, { busy: () => running.size > 0, install }));
    });
}
