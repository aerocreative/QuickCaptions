// Runs drive.js on a finished app and answers it like the editor would, then starts the app itself for a moment:
// node editors/try/stand-in.js <blender|premiere|shotcut> <Electron> <the app's own folder> <results folder> [the app's program]
// A finished app only runs its own code, so drive.js needs a plain Electron.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');

const [editor, electron, source, given, program] = process.argv.slice(2);
const results = path.resolve(given);
const link = path.join(results, editor === 'premiere'
    ? 'settings/Adobe/UXP/PluginsStorage/PPRO/27/External/com.aerocreative.quickcaptions.premiere/PluginData' : 'link');
fs.rmSync(results, { recursive: true, force: true });
fs.mkdirSync(link, { recursive: true });
if (editor === 'premiere') fs.writeFileSync(path.join(link, 'open.json'), '{}');

const word = (text, from, to) => ({ text, from, to, type: 'word' });
const track = editor === 'premiere' ? { name: 'Audio 1', on: true, words: [word('Hello', 0, 10), word('there.', 12, 30), word('Bye', 60, 80)] }
    : { name: 'Channel 2', on: true, subtitles: [{ text: 'Hello there', from: 1, to: 50 }, { text: 'Bye', from: 60, to: 90 }] };
const { version } = JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8'));
const timeline = { version, id: 'a', name: 'Clip', folder: results, width: 1080, height: 1920, rate: [30000, 1001], start: 0, range: null, tracks: [track] };
const plans = [];
setInterval(() => {
    try {
        const { ask, name, plan } = JSON.parse(fs.readFileSync(path.join(link, 'ask.json'), 'utf8'));
        fs.rmSync(path.join(link, 'ask.json'));
        if (plan) plans.push(plan);
        fs.writeFileSync(path.join(link, 'answer.json'), JSON.stringify({ ask, ...(name === 'read' ? timeline : {}) }));
    } catch {
        // nothing asked yet
    }
}, 20);

const project = path.join(results, 'clip.mlt');
fs.writeFileSync(project, `<?xml version="1.0"?>
<mlt producer="tractor0"><profile width="1080" height="1920" frame_rate_num="25" frame_rate_den="1"/>
<playlist id="background"/><playlist id="playlist0"><property name="shotcut:video">1</property></playlist>
<tractor id="tractor0"><property name="shotcut">1</property><track producer="background"/><track producer="playlist0"/>
<filter id="filter0"><property name="mlt_service">subtitle_feed</property><property name="feed">English</property><property name="text">1
00:00:00,000 --&gt; 00:00:02,000
Hello there

2
00:00:03,000 --&gt; 00:00:04,000
Bye</property></filter></tractor></mlt>`);

const child = spawn(electron, [path.join(__dirname, 'drive.js'), source, results, editor === 'shotcut' ? project : '-', `--link=${link}`], { stdio: 'inherit' });
const late = setTimeout(() => child.kill(), 120_000);
child.on('close', () => {
    clearTimeout(late);
    const log = fs.readFileSync(path.join(results, 'log.txt'), 'utf8');
    assert.equal(log.match(/: Done\. 2 captions are/g)?.length, 3, log);
    assert.doesNotMatch(log, /^(console|failed):/m);
    assert.match(log, /^cancel: Cancelled/m);
    assert.equal(fs.readdirSync(path.join(results, 'QuickCaptions')).filter((file) => file.endsWith('.mov')).length, 1);
    const made = editor === 'shotcut' ? fs.readdirSync(results).filter((file) => /with captions/.test(file)) : plans;
    assert.equal(made.length, 3);
    // Montserrat's lines are 1.219 times as tall as its letters. With another number, it wasn't loaded yet.
    const em = editor === 'blender' && plans[1].text.em;
    assert.ok(em === false || Math.abs(em - 0.8 * 0.09 * 1080 / 1.219) < 1, `The letters are ${em} pixels`);
    console.log('window: all fine');
    if (!program) process.exit();
    // It makes this folder when it has started.
    const looks = path.join(process.env.APPDATA ?? path.join(os.homedir(), 'Library/Application Support'), 'QuickCaptions Looks');
    assert.ok(!fs.existsSync(looks), 'There are saved looks here, so this part only runs on a fresh computer');
    const app = spawn(program, { stdio: 'inherit' });
    app.on('exit', (code) => assert.fail(`The app closed by itself: ${code}`));
    setTimeout(() => {
        assert.ok(fs.existsSync(looks), 'The app did not start');
        app.removeAllListeners('exit').on('exit', () => process.exit());
        app.kill();
        console.log('app: starts');
    }, 10_000);
});
