// Finds out what Premiere accepts when a plugin places clips. Only for a test project.
// Put { "file": "<a caption video>" } in go.json in this plugin's data folder. The answers appear in results.json.
const ppro = require('premierepro');
const { entrypoints } = require('uxp');
const fs = require('fs');

const { TrackItemType, MediaType, ProjectItemType } = ppro.Constants;
const inData = (file) => `plugin-data:/${file}`;
const results = [];
const note = async (name, value) => {
    results.push([name, value]);
    await fs.writeFile(inData('results.json'), JSON.stringify(results, null, 1), { encoding: 'utf-8' });
};
const ticks = (number) => ppro.TickTime.createWithTicks(String(Math.round(number)));

async function probe({ file }) {
    const project = await ppro.Project.getActiveProject();
    const sequence = await project.getActiveSequence();
    const timebase = Number(await sequence.getTimebase());
    const frames = (time) => Math.round(time.ticksNumber / timebase);
    const root = await project.getRootItem();
    await project.importFiles([file], true, root);
    const item = (await root.getItems()).reverse().find(({ name }) => file.endsWith(name));
    const clip = ppro.ClipProjectItem.cast(item);
    const editor = ppro.SequenceEditor.getEditor(sequence);

    const state = async () => {
        const tracks = [];
        for (let i = 0; i < await sequence.getVideoTrackCount(); i++) {
            const track = await sequence.getVideoTrack(i);
            tracks.push([track.name, ...await Promise.all(track.getTrackItems(TrackItemType.CLIP, false).map(async (made) => [frames(await made.getStartTime()), frames(await made.getEndTime()), frames(await made.getInPoint()), await made.isDisabled()]))]);
        }
        return { tracks, audio: await sequence.getAudioTrackCount() };
    };
    const change = (makeActions) => {
        let done;
        project.lockedAccess(() => { done = project.executeTransaction((all) => { for (const action of makeActions()) all.addAction(action); }, 'probe'); });
        return done;
    };
    const attempt = async (name, work) => {
        let said;
        const begun = Date.now();
        try {
            said = await work();
        } catch (error) {
            said = `error: ${error?.message ?? error}`;
        }
        await note(name, { said, ms: Date.now() - begun, ...await state() });
    };
    const set = (at, length) => clip.createSetInOutPointsAction(ticks(at * timebase), ticks((at + length) * timebase));
    const put = (from, video, audio) => editor.createOverwriteItemAction(item, ticks(from * timebase), video, audio);
    const count = () => sequence.getVideoTrackCount();

    await attempt('start', () => [clip === item, item.type, timebase]);
    await attempt('in and out', () => change(() => [set(0, 30)]));
    await attempt('on track 2, audio 0', () => change(() => [put(0, 1, 0)]));
    await attempt('on track 2, audio -1', () => change(() => [put(60, 1, -1)]));
    let top = await count();
    await attempt('new track, audio 0', () => change(() => [put(0, top, 0)]));
    top = await count();
    await attempt('new track by insert', () => change(() => [editor.createInsertProjectItemAction(item, ticks(0), top, 0, true)]));
    top = await count();
    await attempt('three at once', () => change(() => [[0, 0, 30], [30, 30, 40], [90, 70, 20]].flatMap(([from, at, length]) => [set(at, length), put(from, top - 1, 0)])));
    await attempt('three in steps', () => [[100, 0, 30], [130, 30, 40], [190, 70, 20]].map(([from, at, length]) => [change(() => [set(at, length)]), change(() => [put(from, top - 1, 0)])]));
    await attempt('fifty in steps', () => { for (let i = 0; i < 50; i++) { change(() => [set(i, 5)]); change(() => [put(220 + i, top - 1, 0)]); } });
    await attempt('steps in one lock', () => project.lockedAccess(() => {
        for (const [from, at, length] of [[400, 0, 30], [430, 30, 40]]) project.executeTransaction((all) => { all.addAction(set(at, length)); all.addAction(put(from, 1, 0)); }, 'probe');
    }));
    await attempt('clear in and out', () => change(() => [clip.createClearInOutPointsAction()]));
    // Trimming afterwards, as another way.
    await attempt('trimmed after', async () => {
        change(() => [put(500, 1, 0)]);
        const made = (await sequence.getVideoTrack(1)).getTrackItems(TrackItemType.CLIP, false).at(-1);
        return change(() => [made.createSetInPointAction(ticks(40 * timebase)), made.createSetOutPointAction(ticks(70 * timebase))]);
    });
    await attempt('name a track', async () => { const track = await sequence.getVideoTrack(1); return change(() => [track.createSetNameAction('QuickCaptions')]); });
    await attempt('switch off', async () => { const [made] = (await sequence.getVideoTrack(1)).getTrackItems(TrackItemType.CLIP, false); return change(() => [made.createSetDisabledAction(true)]); });
    await attempt('take out of the project', async () => { change(() => [root.createRemoveItemAction(item)]); return (await root.getItems()).map(({ name }) => name); });
    await attempt('new bin', async () => { change(() => [root.createBinAction('Probe', false)]); return (await root.getItems()).map(({ name, type }) => [name, type, ProjectItemType.BIN]); });
    await note('in, out, end', [await sequence.getInPoint(), await sequence.getOutPoint(), await sequence.getEndTime()].map((time) => time.ticks));
    await note('end', MediaType);
}

entrypoints.setup({ panels: { quickcaptions: { show() {} } } });
fs.writeFile(inData('open.json'), '{}', { encoding: 'utf-8' });
const waiting = setInterval(async () => {
    let go;
    try {
        go = JSON.parse(await fs.readFile(inData('go.json'), { encoding: 'utf-8' }));
    } catch {
        return;
    }
    clearInterval(waiting);
    probe(go).catch((error) => note('stopped', String(error?.stack ?? error)));
}, 500);
