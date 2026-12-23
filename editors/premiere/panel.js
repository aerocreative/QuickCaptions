// Does what the QuickCaptions app asks for inside Premiere: read() and place(). They talk through files in this
// plugin's own data folder, the only one it may use. There is no network.
const ppro = require('premierepro');
const { shell, entrypoints } = require('uxp');
const fs = require('fs');
const os = require('os');

const APP = 'QuickCaptions for Premiere';
const NAME = 'QuickCaptions'; // of the track and the bin
const SECOND = 254016000000; // in Premiere's ticks
const { TrackItemType, MediaType } = ppro.Constants;
const CLIP = TrackItemType.CLIP;

const inData = (file) => `plugin-data:/${file}`;
let said = Promise.resolve(); // one at a time, so an older answer can't end up over a newer one
const say = (data) => { said = said.catch(() => {}).then(() => fs.writeFile(inData('answer.json'), JSON.stringify(data), { encoding: 'utf-8' })); return said; };

const divisor = (a, b) => (b ? divisor(b, a % b) : a);
const ticks = (number) => ppro.TickTime.createWithTicks(String(Math.round(number)));

// ------------------------------------------------------------------ reading

const transcripts = new Map(); // project item: its words, in seconds from the start of the file

async function wordsOf(item) {
    const clip = item && ppro.ClipProjectItem.cast(item);
    if (!clip || !ppro.Transcript.hasTranscript(clip)) return [];
    const json = await ppro.Transcript.exportToJSON(clip);
    const kept = transcripts.get(item.getId());
    if (kept?.json === json) return kept.words;
    const words = [];
    for (const segment of JSON.parse(json).segments ?? []) {
        for (const { text, start, duration, type } of segment.words ?? []) {
            if (type !== 'word' && type !== 'punctuation' && type !== undefined) continue;
            words.push({ text, start, end: start + duration, type });
        }
    }
    transcripts.set(item.getId(), { json, words });
    return words;
}

// The words of one audio track where they are in the sequence, in frames.
async function wordsOn(track, timebase) {
    const heard = [];
    for (const item of track.getTrackItems(CLIP, false)) {
        if (await item.isDisabled()) continue;
        const words = await wordsOf(await item.getProjectItem().catch(() => null));
        if (!words.length || await item.isSpeedReversed()) continue;
        const [start, first, last, speed] = [(await item.getStartTime()).seconds, (await item.getInPoint()).seconds, (await item.getOutPoint()).seconds, await item.getSpeed() || 1];
        const toFrame = (time) => Math.round((start + (Math.min(last, Math.max(first, time)) - first) / speed) * SECOND / timebase);
        for (const { text, start: from, end: to, type } of words) {
            if ((from + to) / 2 >= first && (from + to) / 2 < last) heard.push({ text, from: toFrame(from), to: toFrame(to), type });
        }
    }
    return heard;
}

async function current() {
    const project = await ppro.Project.getActiveProject();
    const sequence = await project?.getActiveSequence();
    return sequence ? { project, sequence, timebase: Number(await sequence.getTimebase()) } : null;
}

async function read() {
    const now = await current();
    if (!now) return { problem: 'timeline' };
    const { project, sequence, timebase } = now;
    const { width, height } = await sequence.getFrameSize();
    const tracks = [];
    for (let i = 0; i < await sequence.getAudioTrackCount(); i++) {
        const track = await sequence.getAudioTrack(i);
        const words = await wordsOn(track, timebase);
        if (words.length) tracks.push({ name: track.name || `Audio ${i + 1}`, on: !await track.isMuted(), words });
    }
    const [from, to, end] = [await sequence.getInPoint(), await sequence.getOutPoint(), await sequence.getEndTime()].map((time) => Math.round(time.ticksNumber / timebase));
    const part = from >= 0 && to > from && (from > 0 || to < end);
    const same = divisor(SECOND, timebase);
    return {
        id: String(sequence.guid), name: sequence.name, folder: project.path.replace(/[\\/][^\\/]*$/, ''),
        width, height, rate: [SECOND / same, timebase / same], start: 0, range: part ? { from, to } : null, tracks,
    };
}

// ------------------------------------------------------------------ placing

function change(project, label, makeActions) {
    let done = false;
    project.lockedAccess(() => {
        done = project.executeTransaction((all) => { for (const action of makeActions()) all.addAction(action); }, label);
    });
    if (!done) throw new Error(`Premiere refused: ${label}`);
}

async function importFile(project, file) {
    const root = await project.getRootItem();
    const find = async () => (await root.getItems()).find((item) => item.name === NAME && item.type === ppro.Constants.ProjectItemType.BIN);
    if (!await find()) change(project, 'Add a bin for captions', () => [root.createBinAction(NAME, false)]);
    const bin = await find();
    if (!await project.importFiles([file], true, bin)) return null;
    const folder = ppro.FolderItem.cast(bin);
    const name = file.split(/[\\/]/).pop();
    return (await folder.getItems()).reverse().find((item) => item.name === name || item.name === name.replace(/\.\w+$/, '')) ?? null;
}

async function place({ timeline, file, captions }) {
    const now = await current();
    if (!now || String(now.sequence.guid) !== timeline) return { problem: 'changed' };
    const { project, sequence, timebase } = now;
    const item = await importFile(project, file);
    if (!item) return { problem: 'place' };
    if (!captions.length) return {}; // an .srt only goes in the project

    // Captions made before would show through.
    const old = [];
    const count = await sequence.getVideoTrackCount();
    for (let i = 0; i < count; i++) {
        const track = await sequence.getVideoTrack(i);
        for (const clip of track.getTrackItems(CLIP, false)) {
            const source = await clip.getProjectItem().catch(() => null);
            const media = source && await ppro.ClipProjectItem.cast(source)?.getMediaFilePath().catch(() => '');
            if (/[\\/]QuickCaptions[\\/][^\\/]* captions( \d+)?\.mov$/.test(media) && !await clip.isDisabled()) old.push(clip);
        }
    }
    const clip = ppro.ClipProjectItem.cast(item);
    const editor = ppro.SequenceEditor.getEditor(sequence);
    change(project, 'Add captions', () => [
        ...captions.flatMap(({ from, to, at }) => [
            clip.createSetInOutPointsAction(ticks(at * timebase), ticks((at + to - from) * timebase)),
            editor.createOverwriteItemAction(clip, ticks(from * timebase), count, -1),
        ]),
        clip.createClearInOutPointsAction(),
        ...old.map((clip) => clip.createSetDisabledAction(true)),
    ]);
    const track = await sequence.getVideoTrack(count);
    const made = track?.getTrackItems(CLIP, false) ?? [];
    // Looks at what is really there, because Premiere doesn't say when it leaves something out.
    const right = made.length === captions.length && (await Promise.all(made.map(async (item, i) => {
        const [start, end, first] = [await item.getStartTime(), await item.getEndTime(), await item.getInPoint()].map((time) => Math.round(time.ticksNumber / timebase));
        return start === captions[i].from && end === captions[i].to && first === captions[i].at;
    }))).every(Boolean);
    if (!right) return { problem: 'error', detail: `${made.length} of ${captions.length} captions are in place, or they are at the wrong time. Undo in Premiere takes them away` };
    change(project, 'Name the caption track', () => [track.createSetNameAction(NAME)]);
    return {};
}

// ------------------------------------------------------------------ listening

let busy = false;

async function listen() {
    if (busy) return;
    busy = true;
    try {
        let ask;
        try {
            ask = JSON.parse(await fs.readFile(inData('ask.json'), { encoding: 'utf-8' }));
            await fs.unlink(inData('ask.json'));
        } catch {
            return; // nothing asked
        }
        const work = { read, place: () => place(ask.plan) }[ask.name];
        if (!work) return;
        // The app waits as long as it keeps hearing something.
        const alive = setInterval(() => say({ ask: ask.ask, progress: 0 }), 3000);
        let answer;
        try {
            answer = await work();
        } catch (error) {
            answer = { problem: 'error', detail: String(error?.message ?? error) };
        }
        clearInterval(alive);
        await say({ ...answer, ask: ask.ask });
    } finally {
        busy = false;
    }
}

function openApp() {
    const home = os.homedir();
    const file = os.platform() === 'darwin' ? `/Applications/${APP}.app` : `${home}\\AppData\\Local\\Programs\\${APP}\\${APP}.exe`;
    shell.openPath(file).then((problem) => {
        if (problem) document.getElementById('note').textContent = `Install the ${APP} app first. This panel only works together with it.`;
    });
}

entrypoints.setup({ panels: { quickcaptions: { show() {} } } });
fs.writeFile(inData('open.json'), '{}', { encoding: 'utf-8' });
setInterval(listen, 150);
document.addEventListener('DOMContentLoaded', () => document.getElementById('open').addEventListener('click', openApp));
