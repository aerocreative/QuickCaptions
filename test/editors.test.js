const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { decodeSrt, readSrt, writeSrt } = require('../editors/app/srt.js');
const { cutWords } = require('../editors/app/words.js');
const { openMov } = require('../editors/app/mov.js');
const { openLooks, checkStyle, DEFAULT_STYLE } = require('../editors/app/looks.js');
const { openLink } = require('../editors/app/link.js');
const { readProject, addCaptions } = require('../editors/app/shotcut.js');
const { build, EDITORS, VERSION } = require('../editors/build.js');
const { keysFor } = require('../plugin/animations.js');

const NTSC = [30000, 1001];
const temporary = (t) => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'quickcaptions-'));
    t.after(() => fs.rmSync(folder, { recursive: true }));
    return folder;
};

test('subtitle files: messy ones are read, and writing one gives the same frames back', () => {
    const messy = '\uFEFF1\r\n00:00:01,000 --> 00:00:02.500 X1:0\r\n<i>Hello</i>\r\nthere\r\n\r\nnot a subtitle\r\n\r\n00:00:03,000 --> 00:00:03,000\r\nno length\r\n\r\n7\r\n0:0:4,5 --> 0:0:5,000\r\n{\\an8}2 < 3\r\n';
    assert.deepEqual(readSrt(messy, [25, 1]).map(({ text, from, to }) => [text.split('\n')[0], from, to]), [['Hello', 25, 63], ['2 < 3', 113, 125]]);
    const captions = Array.from({ length: 500 }, (_, i) => ({ text: `Caption ${i}`, from: 7 + i * 41, to: 7 + i * 41 + 40 }));
    assert.deepEqual(readSrt(writeSrt(captions, NTSC, 7), NTSC, 7), captions);
});

test('subtitle files that are not UTF-8 keep their letters', () => {
    const said = 'Café, déjà vu';
    for (const bytes of [Buffer.from(said), Buffer.from(`\uFEFF${said}`, 'utf16le'), Buffer.from(`\uFEFF${said}`, 'utf16le').swap16(), Buffer.from(said, 'latin1')]) assert.equal(decodeSrt(bytes), said);
});

test('a transcript is cut at pauses, ends of sentences and long lines', () => {
    const say = (text, from, to, type = 'word') => ({ text, from, to, type });
    const { subtitles, heard } = cutWords([
        say('Hello', 0, 10), say('there', 10, 20), say('.', 20, 20, 'punctuation'), say('Then', 21, 30), say('a', 30, 32), say('pause', 60, 70),
        say('supercalifragilistic', 70, 90), say('expialidocious', 90, 120),
    ], [25, 1]);
    assert.deepEqual(subtitles.map(({ text }) => text), ['Hello there.', 'Then a', 'pause supercalifragilistic', 'expialidocious']);
    assert.equal(heard[1].text, 'there.');
});

test('a look from someone else is made safe', () => {
    const style = checkStyle({ font: 'x"; } body { background: url(http://a) }', size: 9e9, fill: 'red', weight: 'bold', box: { color: '#fff', alpha: 7 }, extra: 1 });
    assert.equal(style.font, DEFAULT_STYLE.font);
    assert.deepEqual([style.size, style.fill, style.weight, style.box.color, style.box.alpha, style.extra], [0.4, '#ffffff', 400, '#000000', 1, undefined]);
});

test('looks and presets are shared, settings are per editor', (t) => {
    const folder = temporary(t);
    const blender = openLooks(folder, 'blender');
    blender.keepLook('Mine', { ...DEFAULT_STYLE, fill: '#123456' });
    blender.keepSettings({ limit: 30 });
    const shotcut = openLooks(folder, 'shotcut').load();
    assert.equal(shotcut.looks.Mine.fill, '#123456');
    assert.equal(shotcut.settings.limit, 18);
    assert.equal(blender.load().settings.limit, 30);
    blender.removeLook('Mine');
    assert.deepEqual(blender.load().looks, {});
    fs.writeFileSync(path.join(folder, 'looks.json'), '{ damaged');
    assert.deepEqual(blender.load().looks, {});
});

test('the app and an editor find each other through a folder', async (t) => {
    const folder = temporary(t);
    const ask = openLink(() => folder);
    const editor = setInterval(() => {
        const file = path.join(folder, 'ask.json');
        if (!fs.existsSync(file)) return;
        const { ask: about, name, plan } = JSON.parse(fs.readFileSync(file));
        fs.rmSync(file);
        fs.writeFileSync(path.join(folder, 'answer.json'), JSON.stringify({ ask: about, id: 'the timeline', name, plan }));
    }, 10);
    t.after(() => clearInterval(editor));
    const answers = await Promise.all([ask('read'), ask('place', { plan: 1 })]);
    assert.deepEqual(answers, [{ id: 'the timeline', name: 'read' }, { id: 'the timeline', name: 'place', plan: 1 }]);
    clearInterval(editor);
    assert.deepEqual(await ask('read', {}, { timeout: 100 }), { problem: 'connect', taken: false });
    // An editor that took the question may still be using the video, so the app has to know.
    const late = ask('place', {}, { timeout: 200 });
    setTimeout(() => fs.rmSync(path.join(folder, 'ask.json')), 50);
    assert.deepEqual(await late, { problem: 'connect', taken: true });
    assert.deepEqual(await openLink(() => undefined)('read'), { problem: 'connect' });
});

test('a caption video never replaces a file, and a cancelled one is gone', (t) => {
    const file = path.join(temporary(t), 'a.mov');
    const video = openMov(file, { width: 2, height: 2, rate: NTSC });
    // Four hours at 30 frames a second.
    video.finish([[video.add(Buffer.from('picture')), 432_000]]);
    const made = fs.readFileSync(file);
    assert.ok(made.includes('ftyp') && made.includes('moov'));
    assert.throws(() => openMov(file, { width: 2, height: 2, rate: NTSC }));
    assert.deepEqual(fs.readFileSync(file), made);
    const other = openMov(`${file}2`, { width: 2, height: 2, rate: NTSC });
    other.cancel();
    assert.ok(!fs.existsSync(`${file}2`));
});

const PROJECT = `<?xml version="1.0"?>
<mlt producer="tractor0"><profile width="1080" height="1920" frame_rate_num="25" frame_rate_den="1"/>
<playlist id="background"/><playlist id="playlist0"><property name="shotcut:video">1</property><property name="shotcut:name">V1</property></playlist>
<tractor id="tractor0"><property name="shotcut">1</property><track producer="background"/><track producer="playlist0"/>
<filter id="filter0"><property name="mlt_service">subtitle_feed</property><property name="feed">English</property><property name="text">1
00:00:00,000 --&gt; 00:00:02,000
Tom &amp; me</property></filter></tractor></mlt>`;

test('a Shotcut project gets a track on top and is otherwise unchanged', () => {
    const project = readProject(PROJECT);
    assert.deepEqual(project, { width: 1080, height: 1920, rate: [25, 1], tracks: [{ name: 'English', on: true, subtitles: [{ text: 'Tom & me', from: 0, to: 50 }] }] });
    const scene = { style: DEFAULT_STYLE, width: 1080, height: 1920, across: 0.5, up: 0.36, highlight: '#ffd60a' };
    const captions = [{ from: 5, to: 50, at: 0, text: 'Tom & <b>\n"me"', words: [{ from: 0 }, { from: 9 }, { from: 9 }, { from: 20 }], motion: keysFor('Pop Up V01', 45, 25) }];
    const clips = addCaptions(PROJECT, { captions, file: 'C:\\a & b\\it.mov', frames: 45 });
    assert.match(clips, /a &#38; b/);
    for (const plan of [{ file: 'a.mov', frames: 45 }, { text: { style: DEFAULT_STYLE, em: 60, line: 73, scene } }]) {
        const made = addCaptions(PROJECT, { captions, ...plan });
        assert.equal((made.match(/<track\b/g)).length, 3);
        assert.ok(!made.includes('<b>'));
        for (const line of PROJECT.split('\n').slice(0, 2)) assert.ok(made.includes(line));
        // Making them again hides the ones from before.
        assert.match(addCaptions(made, { captions, ...plan }), /<track producer="[^"]*" hide="video"\/>/);
    }
    assert.equal(readProject('<html></html>'), null);
});

test('the add-on and the panel have the same version as the app', () => {
    const read = (file) => fs.readFileSync(path.join(__dirname, '../editors', file), 'utf8');
    assert.equal(read('blender/blender_manifest.toml').match(/^version = "(.*)"/m)[1], VERSION);
    assert.equal(JSON.parse(read('premiere/manifest.json')).version, VERSION);
    assert.equal(read('blender/__init__.py').match(/^VERSION = "(.*?)"/m)[1], VERSION);
    assert.equal(read('premiere/panel.js').match(/^const VERSION = '(.*?)'/m)[1], VERSION);
});

test('every editor gets an app with all the files its window asks for', (t) => {
    const folder = temporary(t);
    for (const editor of Object.keys(EDITORS)) {
        const out = path.join(folder, editor);
        build(editor, out);
        const { editor: made, updates } = JSON.parse(fs.readFileSync(path.join(out, 'package.json')));
        assert.equal(made, editor);
        // The names that the releases and their installers have.
        assert.deepEqual(updates, { prefix: `${editor}-v`, file: `QuickCaptions-${EDITORS[editor]}-Setup.exe` });
        for (const page of ['index.html', 'stage.html']) {
            for (const [, file] of fs.readFileSync(path.join(out, page), 'utf8').matchAll(/(?:src|href)="([^"#]+)"/g)) assert.ok(fs.existsSync(path.join(out, file)), file);
        }
    }
});

test('Premiere: words land where they are said, also in a trimmed clip with another speed', async () => {
    const source = fs.readFileSync(path.join(__dirname, '../editors/premiere/panel.js'), 'utf8').split('// ------------------------------------------------------------------ placing')[0];
    const load = (name) => (name === 'premierepro' ? { Constants: { TrackItemType: {}, MediaType: {} } } : {});
    const wordsOn = new Function('require', `${source}; return wordsOn;`)(load);
    const later = (value) => async () => value;
    const words = ['one', 'two', 'three', 'four'].map((text, i) => ({ text, start: i * 2, end: i * 2 + 1, type: 'word' }));
    // Seconds 2 to 6 of the file. In and Out are in played time, which is how Premiere gives them.
    const at = (speed) => {
        const item = { isDisabled: later(false), isSpeedReversed: later(false), getProjectItem: later({}), getSpeed: later(speed),
            getStartTime: later({ seconds: 10 }), getInPoint: later({ seconds: 2 / speed }), getOutPoint: later({ seconds: 6 / speed }) };
        return wordsOn({ getTrackItems: () => [item] }, 254016000000 / 30, later(words));
    };
    const places = async (speed) => (await at(speed)).map(({ text, from, to }) => [text, from, to]);
    assert.deepEqual(await places(1), [['two', 300, 330], ['three', 360, 390]]);
    assert.deepEqual(await places(2), [['two', 300, 315], ['three', 330, 345]]);
    assert.deepEqual(await places(0.5), [['two', 300, 360], ['three', 420, 480]]);
});
