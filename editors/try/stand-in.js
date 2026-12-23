// Runs drive.js in a finished app, and answers it like the editor would:
// node editors/try/stand-in.js <blender|premiere|shotcut> <the app's program> <its app folder> <results folder>
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');

const [editor, program, source, given] = process.argv.slice(2);
const results = path.resolve(given);
const link = path.join(results, editor === 'premiere'
    ? 'settings/Adobe/UXP/PluginsStorage/PPRO/27/External/com.aerocreative.quickcaptions.premiere/PluginData' : 'link');
fs.rmSync(results, { recursive: true, force: true });
fs.mkdirSync(link, { recursive: true });
if (editor === 'premiere') fs.writeFileSync(path.join(link, 'open.json'), '{}');

const word = (text, from, to) => ({ text, from, to, type: 'word' });
const track = editor === 'premiere' ? { name: 'Audio 1', on: true, words: [word('Hello', 0, 10), word('there.', 12, 30), word('Bye', 60, 80)] }
    : { name: 'Channel 2', on: true, subtitles: [{ text: 'Hello there', from: 1, to: 50 }, { text: 'Bye', from: 60, to: 90 }] };
const timeline = { id: 'a', name: 'Clip', folder: results, width: 1080, height: 1920, rate: [30000, 1001], start: 0, range: null, tracks: [track] };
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

const child = spawn(program, [path.join(__dirname, 'drive.js'), source, results, editor === 'shotcut' ? project : '-', `--link=${link}`], { stdio: 'inherit' });
const late = setTimeout(() => child.kill(), 120_000);
child.on('close', () => {
    clearTimeout(late);
    const log = fs.readFileSync(path.join(results, 'log.txt'), 'utf8');
    assert.equal(log.match(/: Done\. 2 captions are/g)?.length, 3, log);
    assert.doesNotMatch(log, /^(console|failed):/m);
    const made = editor === 'shotcut' ? fs.readdirSync(results).filter((file) => /with captions/.test(file)) : plans;
    assert.equal(made.length, 3);
    console.log('window: all fine');
    process.exit();
});
