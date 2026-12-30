// The app for Blender, Premiere and Shotcut. It opens the window, draws the caption video and has the editor
// place it. Which editor this copy is for is in package.json. Only update.js uses the internet.
const { app, BrowserWindow, dialog, ipcMain, screen, session, shell } = require('electron');
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { openLooks } = require('./looks.js');
const { openLink } = require('./link.js');
const { film } = require('./film.js');
const { decodeSrt, readSrt, writeSrt } = require('./srt.js');
const { cutWords } = require('./words.js');
const shotcut = require('./shotcut.js');
const { offerUpdate } = require('./update.js');
const { editor, productName, repository, updates, version } = require('./package.json');

const MAC = process.platform === 'darwin';
const BIGGEST_SRT = 5_000_000;

let window;
let running = 0;
let closing = false; // the window was closed while something was running

// ------------------------------------------------------------------ files

function unused(folder, name, extension) {
    for (let count = 1; ; count++) {
        const file = path.join(folder, `${name}${count > 1 ? ` ${count}` : ''}${extension}`);
        if (!fs.existsSync(file)) return file;
    }
}

// Next to the project, or with the user's videos when the project hasn't been saved yet.
function folderFor(timeline) {
    const own = timeline.folder && fs.existsSync(timeline.folder);
    const folder = path.join(own ? timeline.folder : app.getPath('videos'), 'QuickCaptions');
    fs.mkdirSync(folder, { recursive: true });
    return folder;
}

const plainName = (name) => name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().replace(/[. ]+$/, '').slice(0, 80) || 'Captions';

// ------------------------------------------------------------------ the editors
// Each one can read() the timeline, and place() a caption video or its own text there.

const updaters = {
    // The add-on does it itself, since 1.0.1.
    blender: async (file, theirs, ask) => theirs !== '1.0.0' && !(await ask('update', { file })).problem,
    // Adobe's own installer. Premiere shows the new panel after a restart.
    premiere: (file) => new Promise((done) => {
        if (MAC) return done(false);
        const agent = path.join(process.env.CommonProgramFiles, 'Adobe', 'Adobe Desktop Common', 'RemoteComponents', 'UPI', 'UnifiedPluginInstallerAgent', 'UnifiedPluginInstallerAgent.exe');
        execFile(agent, ['/install', file], { windowsHide: true, timeout: 60_000 }, (error) => done(!error));
    }),
};

function linked(findFolder) {
    const ask = openLink(findFolder);
    return {
        async read() {
            const { version: theirs, ...timeline } = await ask('read');
            // The part inside the editor isn't updated along with the app. Version 1.0.0 didn't say which one it is.
            return timeline.problem ? timeline : { ...timeline, outdated: theirs !== version && (theirs ?? '1.0.0') };
        },
        // Swaps it for the one in this app. Returns whether that's under way.
        update: (file, theirs) => updaters[editor](file, theirs, ask),
        place: (plan, onProgress) => ask('place', { plan }, { timeout: 60_000, onProgress }),
    };
}

const EDITORS = {
    // The add-on starts this app and says which folder it's listening in.
    blender: () => linked(() => linkFolder),
    // The panel can only write in its own folder, which Adobe keeps in a place that has Premiere's version in it.
    premiere: () => linked(() => {
        const storage = path.join(app.getPath('appData'), 'Adobe', 'UXP', 'PluginsStorage', 'PPRO');
        const found = [];
        for (const version of fs.existsSync(storage) ? fs.readdirSync(storage) : []) {
            for (const kind of ['External', 'Developer']) {
                const folder = path.join(storage, version, kind, 'com.aerocreative.quickcaptions.premiere', 'PluginData');
                const sign = path.join(folder, 'open.json');
                if (fs.existsSync(sign)) found.push({ folder, at: fs.statSync(sign).mtimeMs });
            }
        }
        return found.sort((a, b) => b.at - a.at)[0]?.folder;
    }),
    // Shotcut has no way in for other programs, so this works on the project file and saves a copy.
    shotcut: () => {
        let file = null;
        return {
            async read() {
                if (!file || !fs.existsSync(file)) return { problem: 'project' };
                const project = shotcut.readProject(fs.readFileSync(file, 'utf8'));
                if (!project) return { problem: 'unreadable' };
                return { ...project, id: file, name: path.basename(file, '.mlt'), folder: path.dirname(file), start: 0, range: null };
            },
            async place(plan) {
                const made = shotcut.addCaptions(fs.readFileSync(file, 'utf8'), plan);
                const name = path.basename(file, '.mlt').replace(/ with captions( \d+)?$/, '');
                const copy = unused(path.dirname(file), `${name} with captions`, '.mlt');
                fs.writeFileSync(copy, made, { flag: 'wx' });
                return { file: copy };
            },
            async open() {
                const { filePaths: [picked] } = await dialog.showOpenDialog(window, {
                    title: 'Open a Shotcut project', properties: ['openFile'], filters: [{ name: 'Shotcut project', extensions: ['mlt'] }],
                });
                if (picked) file = picked;
                return Boolean(picked);
            },
        };
    },
};

let linkFolder = '';
const takeLink = (args) => { linkFolder = args.find((arg) => arg.startsWith('--link='))?.slice('--link='.length) || linkFolder; };

// ------------------------------------------------------------------ what the window can ask for

function answerWindow(host, store) {
    const srt = new Map(); // timeline: { name, text }, opened by hand
    let now = null; // the timeline as it was read last
    let heard = []; // the timing of the words on each of its tracks, where the editor knows it
    let stopped = false; // Cancel was clicked
    let copy; // the last project made for Shotcut
    let updated; // whether the part inside the editor was swapped, once that was tried

    const job = (work) => async (event, ...given) => {
        running++;
        try {
            return await work((amount) => event.sender.isDestroyed() || event.sender.send('progress', amount), ...given);
        } catch (error) {
            // Leaves out where files are on this computer.
            return { problem: 'error', detail: String(error.message).replace(/(?:[A-Z]:)?[\\/][^'"]*[\\/]/gi, '') };
        } finally {
            running--;
            if (closing && !running) app.quit();
        }
    };

    ipcMain.handle('load', () => store.load());
    // Dragging a slider changes the settings many times a second.
    let unsaved = null;
    let saving;
    const saveSettings = () => {
        clearTimeout(saving);
        if (unsaved) store.keepSettings(unsaved);
        unsaved = null;
    };
    ipcMain.handle('keep-settings', (_, settings) => {
        unsaved = settings;
        clearTimeout(saving);
        saving = setTimeout(saveSettings, 300);
    });
    app.on('before-quit', saveSettings);
    ipcMain.handle('keep-presets', (_, presets) => store.keepPresets(presets));
    ipcMain.handle('save-look', (_, { name, style }) => {
        store.keepLook(name, style);
        return { name };
    });
    ipcMain.handle('remove-look', (_, name) => store.removeLook(name));

    const addOn = () => path.join(__dirname, 'add-on', fs.readdirSync(path.join(__dirname, 'add-on'))[0]);

    ipcMain.handle('read', job(async () => {
        const timeline = await host.read();
        if (timeline.problem) return timeline;
        if (timeline.outdated) updated ??= await host.update(addOn(), timeline.outdated);
        const [frames, seconds] = timeline.rate;
        const added = srt.get(timeline.id);
        const cut = timeline.tracks.map(({ words, ...track }) => (words ? { ...track, ...cutWords(words, timeline.rate) } : track));
        heard = cut.map((track) => track.heard);
        const tracks = cut.map(({ heard: _, ...track }) => track);
        if (added) tracks.push({ name: added.name, on: true, subtitles: readSrt(added.text, timeline.rate, timeline.start) });
        now = timeline;
        return { ...timeline, updated, exact: timeline.rate, rate: frames / seconds, tracks, templates: [] };
    }));
    // Only Premiere's transcripts say when each word was said.
    ipcMain.handle('listen', (_, track) => ({ words: heard[track] ?? [] }));
    ipcMain.handle('subtitle', () => ({ problem: 'speech' }));

    ipcMain.handle('open-project', () => host.open?.());
    ipcMain.handle('open-srt', async () => {
        if (!now) return { problem: 'timeline' };
        const { filePaths: [file] } = await dialog.showOpenDialog(window, {
            title: 'Open a subtitle file', properties: ['openFile'], filters: [{ name: 'Subtitles', extensions: ['srt'] }],
        });
        if (!file) return {};
        if (fs.statSync(file).size > BIGGEST_SRT) return { problem: 'srt' };
        const text = decodeSrt(fs.readFileSync(file));
        if (!readSrt(text, now.rate).length) return { problem: 'srt' };
        srt.set(now.id, { name: path.basename(file), text });
        return { opened: true };
    });

    // The part that goes into the editor comes along with the app.
    ipcMain.handle('add-on', async () => {
        const from = addOn();
        // Creative Cloud installs Premiere's. Blender takes a file that someone picks.
        if (editor === 'premiere') return { problem: await shell.openPath(from) ? 'creative-cloud' : undefined };
        const saved = path.join(app.getPath('downloads'), path.basename(from));
        fs.copyFileSync(from, saved);
        shell.showItemInFolder(saved);
        return {};
    });

    ipcMain.handle('cancel', () => { stopped = true; });
    ipcMain.handle('open-made', async () => (await shell.openPath(copy) ? { problem: 'shotcut' } : {}));
    ipcMain.handle('generate', job(async (report, { output, style, em, line, captions, across, height, highlight, track, font }) => {
        const { rate, width, height: tall, id, start } = now;
        const scene = { style, width, height: tall, across, up: height, highlight };
        const place = async (plan) => host.place({ ...plan, timeline: id, track }, plan.file ? undefined : report);
        let file;
        let answer;
        stopped = false;
        if (output === 'clips') {
            file = unused(folderFor(now), `${plainName(now.name)} captions`, '.mov');
            let starts;
            try {
                starts = await film(file, { scene, rate, captions }, report, () => stopped);
            } catch (error) {
                if (stopped) return { problem: 'cancelled' };
                throw error;
            }
            const placed = captions.map(({ from, to, text }, i) => ({ from, to, text, at: starts[i] }));
            const frames = captions.reduce((sum, { from, to }) => sum + to - from, 0);
            try {
                answer = await place({ captions: placed, file, frames });
            } catch (error) {
                answer = { problem: 'error', detail: error.message };
            }
            if (answer.problem && !answer.taken) fs.rmSync(file, { force: true });
        } else if (editor === 'premiere') {
            file = unused(folderFor(now), `${plainName(now.name)} captions`, '.srt');
            fs.writeFileSync(file, writeSrt(captions, rate, start), { flag: 'wx' });
            answer = await place({ file, captions: [] });
        } else {
            let fontFile;
            if (font) {
                fontFile = font.file ? path.join(__dirname, 'fonts', path.basename(font.file)) : path.join(app.getPath('temp'), `quickcaptions-${plainName(font.name)}.ttf`);
                if (font.data) fs.writeFileSync(fontFile, font.data);
            }
            answer = await place({ captions, text: { style, em, line, scene, fontFile } });
            if (font?.data && !answer.taken) fs.rmSync(fontFile, { force: true }); // it's inside the project now
        }
        if (editor === 'shotcut' && !answer.problem) copy = answer.file;
        return { made: captions.length, file, ...answer };
    }));
}

// ------------------------------------------------------------------ newer versions

// Windows locks a running program, so this app closes and the installer opens the new one, listening in the same folder.
function install(file) {
    return new Promise((done, fail) => {
        const installer = spawn(file, ['/SILENT', '/NORESTART', '/update=1', `/link=${linkFolder}`], { detached: true, stdio: 'ignore' });
        installer.on('error', fail);
        installer.on('spawn', () => {
            installer.unref();
            done();
            app.quit();
        });
    });
}

// An installer can't delete itself, so the version that it installed does. It may still be closing by then.
function removeInstallers() {
    const temp = app.getPath('temp');
    for (const name of fs.readdirSync(temp)) {
        const folder = path.join(temp, name);
        if (!/^quickcaptions-\w{6}$/.test(name) || !fs.existsSync(path.join(folder, updates.file))) continue;
        fs.rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 1000 }, () => {});
    }
}

// ------------------------------------------------------------------ the window

// Where the window was last time, as long as the middle of its title bar is still on a screen.
function lastBounds(store) {
    const { x, y, width, height } = store.lastWindow();
    const seen = screen.getAllDisplays().some(({ workArea: area }) => x + width / 2 > area.x && x + width / 2 < area.x + area.width
        && y >= area.y && y < area.y + area.height - 40);
    // 40 for the title bar.
    return seen ? { x, y, width, height } : { width: 840, height: Math.min(840, screen.getPrimaryDisplay().workAreaSize.height - 40), useContentSize: true };
}

function openWindow(store) {
    window = new BrowserWindow({
        ...lastBounds(store), minWidth: 400, minHeight: 400,
        title: productName, backgroundColor: '#1b1b1f',
        // Otherwise it disappears behind the editor as soon as someone clicks there.
        alwaysOnTop: editor !== 'shotcut',
        webPreferences: { preload: path.join(__dirname, 'preload.js'), additionalArguments: [`--editor=${editor}`] },
    });
    window.removeMenu();
    if (MAC) window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    window.webContents.on('will-navigate', (event) => event.preventDefault());
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.on('close', (event) => {
        try {
            store.keepWindow(window.getNormalBounds());
        } catch {
            // Then it opens in the middle next time.
        }
        if (!running) return;
        event.preventDefault();
        closing = true;
        window.hide();
    });
    window.webContents.once('did-finish-load', () => {
        removeInstallers();
        offerUpdate(window, { name: productName, repo: repository, ...updates, version }, { busy: () => running > 0, install });
    });
    window.loadFile(path.join(__dirname, 'index.html'));
}

if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    takeLink(process.argv);
    app.commandLine.appendSwitch('disable-background-networking');
    app.commandLine.appendSwitch('disable-component-update');
    app.on('window-all-closed', () => app.quit());
    app.on('second-instance', (_, args) => {
        takeLink(args);
        if (!window) return;
        if (window.isMinimized()) window.restore();
        closing = false;
        window.show();
        window.focus();
        window.webContents.send('reopened');
    });
    app.whenReady().then(() => {
        const inside = session.defaultSession;
        // With a language set, Chromium downloads a spelling dictionary.
        inside.setSpellCheckerLanguages([]);
        // Nothing but this app's own files, and nothing but the list of fonts from the computer.
        inside.webRequest.onBeforeRequest((request, answer) => answer({ cancel: !request.url.startsWith('file:') && !request.url.startsWith('devtools:') }));
        const allowed = (permission) => permission === 'local-fonts';
        inside.setPermissionCheckHandler((_, permission) => allowed(permission));
        inside.setPermissionRequestHandler((_, permission, answer) => answer(allowed(permission)));
        // Not "QuickCaptions": the Resolve version keeps its window's cache there and removes it when it's uninstalled.
        const store = openLooks(path.join(app.getPath('appData'), 'QuickCaptions Looks'), editor);
        answerWindow(EDITORS[editor](), store);
        openWindow(store);
    });
}
