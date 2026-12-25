// The window: shows the settings, previews them and asks for captions.
const $ = (id) => document.getElementById(id);

const SPOTS = { Top: 0.78, Upper: 0.64, Middle: 0.5, Lower: 0.36 }; // heights from the bottom of the frame
// A preset keeps the name of a spot, or a height of its own.
const heightOf = (spot) => SPOTS[spot] ?? spot;
const spotAt = (height) => Object.keys(SPOTS).find((name) => Math.abs(SPOTS[name] - height) < 0.001) ?? height;
const acrossOf = (style) => style?.place?.across ?? 0.5;
const SAMPLE = 'Your caption here';
const EXAMPLE = 'This is where your captions will sit on the screen';
const PREVIEW = { fps: 25, length: 50, pause: 10 };

// What each app covers, in the pixels of its 1080 x 1920 picture.
const covers = (name, left, top, right = SCREEN.width, bottom = SCREEN.height) => ({ name, left, top, right, bottom });
const APPS = {
    Reels: { picture: 'reels.png', covered: [
        covers('the Reels title', 0, 0, 1080, 200), covers('the like and share buttons', 935, 1150), covers('the post text', 0, 1550, 935),
    ] },
    TikTok: { picture: 'tiktok.png', covered: [
        covers('the tabs at the top', 0, 0, 1080, 170), covers('the like and share buttons', 910, 860), covers('the post text', 0, 1565, 910),
    ] },
    Shorts: { picture: 'shorts.png', covered: [
        covers('the search button', 835, 0, 1080, 190), covers('the like and share buttons', 920, 955), covers('the post text', 0, 1575, 920),
    ] },
};

const problemText = ({ problem, detail }) => HOST.problems[problem] ?? HOST.stopped(detail);

let settings;
let defaults;
let presets;
let looks;
let templateLooks;
let timeline = null; // what engine.lua read last, or { problem }
let heard = null; // { of, words, failed }: what Resolve heard, and the subtitles it belongs to
let busy = false;

// ------------------------------------------------------------------ helpers

const option = (value, label = value) => element('option', { value, textContent: label });

// The value of the look list says where a look comes from: '', 'look:Name' or 'template:Name'.
function lookFrom(value) {
    const [, kind = '', name = HOST.plain.name] = value.match(/^(look|template):(.*)$/s) ?? [];
    if (!kind) return { kind, name, style: HOST.plain.style() };
    return { kind, name, style: (kind === 'look' ? looks[name] : templateLooks[name] ?? KNOWN_TEMPLATES[name]) ?? null };
}

const inFrame = (height) => spotAt(Math.min(0.975, Math.max(0.025, height)));
const percentOf = (height) => `${Math.round(height * 1000) / 10}%`;

// Choosing a look also puts the captions where they were when it was saved. They can still be moved after.
function withPlace(look) {
    const place = lookFrom(look).style?.place;
    return place ? { look, spot: inFrame(place.height) } : { look };
}

const track = () => (timeline?.problem ? null : timeline?.tracks[settings.track] ?? null);
// Then Generate has Resolve make subtitles first.
const needsSubtitles = () => Boolean(timeline?.tracks) && !timeline.tracks.some(({ subtitles }) => subtitles.length);
const heardKey = () => JSON.stringify([timeline.id, track().subtitles]);
const heardWords = () => (heard && track() && heard.of === heardKey() ? heard.words : null);

// Kept until something they depend on changes, because one redraw asks for them several times.
let made = {};

function captionsNow() {
    if (!track()) return [];
    const { limit, removed, letterCase, gaps, maxFill } = settings;
    const key = JSON.stringify([settings.track, limit, removed, letterCase, gaps, maxFill]);
    if (made.key !== key || made.timeline !== timeline || made.heard !== heard) {
        const captions = makeCaptions({ subtitles: track().subtitles, range: timeline.range, heard: heardWords() ?? [] }, settings);
        made = { key, timeline, heard, captions };
    }
    return made.captions;
}

const plainText = (caption) => caption.lines.map((line) => line.join(' ')).join('\n');

// ------------------------------------------------------------------ the preview box

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const letters = [];
const player = { keys: {}, request: 0 };
const [sampleCaption] = makeCaptions(
    { subtitles: [{ text: SAMPLE, from: 0, to: PREVIEW.length }] },
    { limit: 42, removed: [], letterCase: '', gaps: 'all', maxFill: 1 });

function buildSample() {
    // One entry for every character with its element in both layers. Spaces count toward the timing too.
    [...SAMPLE].forEach((letter, i) => letters.push({ word: SAMPLE.slice(0, i).split(' ').length - 1, spans: [] }));
    $('sample').append(...layers(() => [...SAMPLE].map((letter, i) => {
        const span = element('span', { textContent: letter });
        letters[i].spans.push(span);
        return span;
    })));
}

function drawSample(frame) {
    const lit = settings.highlight ? sampleCaption.starts.findLastIndex((start) => start <= frame) : -1;
    const motion = motionAt(player.keys, frame, letters.length);
    $('sample').style.scale = motion.scale;
    letters.forEach(({ word, spans }, i) => {
        const { opacity, rise } = motion.letter(i);
        for (const span of spans) {
            span.style.opacity = opacity;
            // In Resolve the rise goes by the width of the frame, which is about 14 letters at this size.
            span.style.translate = rise ? `0 ${-rise * 14}em` : '';
        }
        spans[1].style.color = word === lit ? settings.highlightColor : motion.color ?? '';
    });
}

function setAnimation(name) {
    player.keys = keysFor(name, PREVIEW.length, PREVIEW.fps);
}

function play({ loop = false, asked = false } = {}) {
    cancelAnimationFrame(player.request);
    if (calm.matches && !asked) return drawSample(PREVIEW.length - 1);
    const begun = performance.now();
    const step = (now) => {
        const frame = Math.max(0, Math.floor((now - begun) * PREVIEW.fps / 1000));
        const turn = loop ? frame % (PREVIEW.length + PREVIEW.pause) : frame;
        drawSample(Math.min(turn, PREVIEW.length - 1));
        if (loop || frame < PREVIEW.length) player.request = requestAnimationFrame(step);
    };
    player.request = requestAnimationFrame(step);
    drawSample(0);
}

function showLook(value) {
    dress($('sample'), lookFrom(value).style ?? PLAIN);
}

// Shows whatever the mouse or the arrow keys are on in an open list, and the chosen one when it closes.
function previewWhileOpen(select, show, settle) {
    const on = ({ target }) => (target.closest?.('option') ? show(target.closest('option').value) : settle());
    select.addEventListener('pointerover', (event) => event.target.closest('option') && on(event));
    select.addEventListener('focusin', on);
}

// ------------------------------------------------------------------ the example screen

function drawScreen() {
    const { kind, name, style } = lookFrom(settings.look);
    const captions = captionsNow();
    const longest = captions.reduce((best, caption) => (!best || plainText(caption).length > plainText(best).length ? caption : best), null);
    const lines = (longest ?? makeCaptions({ subtitles: [{ text: EXAMPLE, from: 0, to: 9 }] }, settings)[0])?.lines ?? [];
    const words = lines.flat();
    const middle = settings.highlight ? Math.floor(words.length / 2) : -1;
    const text = lines.flatMap((line, row) => line.map((word, i) => word + (i < line.length - 1 ? ' ' : row < lines.length - 1 ? '\n' : '')));
    $('caption').replaceChildren(...layers((front) => text.map((word, i) => {
        const span = element('span', { textContent: word });
        if (front && i === middle) span.style.color = settings.highlightColor;
        return span;
    })));
    const phone = $('caption').parentElement.getBoundingClientRect();
    dress($('caption'), style ?? PLAIN, phone.width);
    $('caption').style.top = `${100 * (1 - heightOf(settings.spot))}%`;
    $('caption').style.left = `${100 * acrossOf(style)}%`;

    const scale = SCREEN.width / phone.width;
    const box = $('caption').querySelector('.front .lines').getBoundingClientRect();
    const area = {
        left: (box.left - phone.left) * scale, right: (box.right - phone.left) * scale,
        top: (box.top - phone.top) * scale, bottom: (box.bottom - phone.top) * scale,
    };
    const hit = APPS[settings.app].covered.find((part) => area.left < part.right && area.right > part.left && area.top < part.bottom && area.bottom > part.top);
    $('fit').textContent = area.left < 0 || area.right > SCREEN.width ? 'This runs off the sides of the screen. Try fewer characters per line.'
        : hit ? `This runs into ${hit.name}. Try fewer characters per line or another height.`
        : kind === 'template' && !style ? `The window can show ${name} properly after you've made captions with it once.`
        : longest ? 'Largest caption in timeline is shown above.'
        : 'This is example text.';
}

// ------------------------------------------------------------------ lists

function fillLooks() {
    const templates = timeline?.templates ?? [];
    const { kind, name } = lookFrom(settings.look);
    const byName = Object.keys(looks).sort((a, b) => a.localeCompare(b));
    const list = [option('', HOST.plain.name), ...byName.map((look) => option(`look:${look}`, look))];
    const missing = kind === 'look' ? !(name in looks) : kind === 'template' && timeline && !timeline.problem && !templates.includes(name);
    if (missing || (kind === 'template' && !templates.includes(name))) list.push(option(settings.look, missing ? `${name} (missing)` : name));
    if (templates.length) {
        list.push(element('optgroup', {}, [element('legend', { textContent: 'Snap Captions bin' }), ...templates.map((template) => option(`template:${template}`, template))]));
    }
    $('look').replaceChildren(...list);
    $('look').value = settings.look;
    $('look-help').hidden = byName.length > 0;
}

function fillTracks() {
    const tracks = timeline?.tracks ?? [];
    $('track').replaceChildren(...(tracks.length ? tracks.map(({ name }, i) => option(i, `${i + 1}: ${name}`)) : [option('', 'No subtitle tracks')]));
    $('track').disabled = !tracks.length;
    if (tracks.length) $('track').value = settings.track;
}

// A preset is every setting but the subtitle track, which belongs to the timeline, and the app in the example.
function setup(from = settings) {
    return Object.fromEntries(Object.keys(defaults).filter((key) => key !== 'track' && key !== 'app').map((key) => [key, from[key] ?? defaults[key]]));
}

const fingerprint = (from) => JSON.stringify({ ...setup(from), removed: [...setup(from).removed].sort(), highlightColor: setup(from).highlightColor.toLowerCase() });
const currentPreset = () => Object.keys(presets).find((name) => fingerprint(presets[name]) === fingerprint(settings));

function fillPresets() {
    const names = Object.keys(presets).sort((a, b) => a.localeCompare(b));
    const current = currentPreset();
    const list = names.map((name) => option(name));
    if (current === undefined) list.unshift(Object.assign(option('', names.length ? 'Choose one' : 'None'), { hidden: names.length > 0 }));
    $('preset').replaceChildren(...list);
    $('preset').value = current ?? '';
    $('preset').disabled = !names.length;
    $('delete-preset').disabled = current === undefined;
}

// ------------------------------------------------------------------ the whole window

function timingNote() {
    if (!settings.highlight || !track()?.subtitles.length) return '';
    const words = heardWords();
    if (!words) return HOST.timing.before;
    if (!words.length) return HOST.timing.none;
    const captions = captionsNow();
    const estimated = captions.filter((caption) => caption.estimated).length;
    return estimated ? HOST.timing.some(estimated, captions.length) : '';
}

const count = (number) => `${number} ${number === 1 ? 'caption' : 'captions'}`;

function normalStatus() {
    if (!timeline) return 'Reading the timeline';
    if (timeline.problem) return problemText(timeline);
    if (needsSubtitles()) return HOST.empty;
    if (!track().subtitles.length) return 'This subtitle track is empty.';
    if (!captionsNow().length && timeline.range) return 'There are no captions between In and Out.';
    return HOST.ready(Boolean(timeline.range));
}

const say = (text) => { $('status').textContent = text; };

// How far a job is, from 0 to 1. Without a number the bar only shows that something is going on.
function progress(part) {
    if (part === undefined) $('progress').removeAttribute('value');
    else $('progress').value = part;
}

function draw() {
    fillPresets();
    $('animation').value = settings.animation;
    $('highlight').checked = settings.highlight;
    $('highlight-color').value = settings.highlightColor;
    $('highlight-color').disabled = !settings.highlight;
    $('timing').textContent = timingNote();
    $('timing').hidden = !$('timing').textContent;
    $('limit').value = settings.limit;
    $('limit-value').textContent = settings.limit;
    $('case').value = settings.letterCase;
    $('gaps').value = settings.gaps;
    $('max-fill').value = settings.maxFill;
    $('max-fill-row').hidden = settings.gaps !== 'short';
    for (const box of $('punctuation').querySelectorAll('input')) box.checked = settings.removed.includes(box.value);
    $('remove-all').textContent = settings.removed.length === PUNCTUATION.length ? 'None' : 'All';
    for (const spot of $('spots').querySelectorAll('input')) spot.checked = spot.value === settings.spot;
    const custom = !(settings.spot in SPOTS);
    const percent = percentOf(heightOf(settings.spot));
    $('height').value = heightOf(settings.spot);
    $('height').classList.toggle('custom', custom);
    $('height').ariaValueText = `${percent} from the bottom`;
    $('height-help').textContent = custom ? `Custom, ${percent} from the bottom` : 'Drag the caption to put it at any height.';
    $('retry').hidden = !timeline?.problem;
    for (const app of $('apps').querySelectorAll('input')) app.checked = app.value === settings.app;
    $('screen').src = APPS[settings.app].picture;
    $('screen').alt = `Example ${settings.app} screen with its buttons and post text`;
    if (!busy) $('generate').textContent = needsSubtitles() || !track() ? 'Generate captions' : HOST.again;
    $('generate').disabled = busy || !((HOST.makesSubtitles && needsSubtitles()) || captionsNow().length);
    // One job at a time: Resolve has one playhead.
    $('save-look').disabled = busy;
    drawScreen();
    HOST.draw?.();
}

function redraw() {
    fillLooks();
    fillTracks();
    settle();
    draw();
}

function settle() {
    setAnimation(settings.animation);
    showLook(settings.look);
    cancelAnimationFrame(player.request);
    drawSample(PREVIEW.length - 1);
}

function change(changes) {
    Object.assign(settings, changes);
    quick.keepSettings(settings);
    if (!busy) say(normalStatus());
    draw();
}

let readBefore = '';

function show(now) {
    timeline = now;
    if (!timeline.problem && !track()?.subtitles.length) {
        // The track from last time is empty or gone, so take one with words, and one that's switched on if there is any.
        const words = timeline.tracks.map(({ on, subtitles }) => subtitles.length && (on ? 2 : 1));
        settings.track = Math.max(0, words.indexOf(Math.max(...words)));
    }
    redraw();
}

async function read() {
    if (busy) return;
    const now = await quick.read();
    const text = JSON.stringify(now);
    // Redrawing closes an open list, so leave everything alone when nothing changed.
    if (busy || text === readBefore) return;
    readBefore = text;
    show(now);
    say(normalStatus());
}

// ------------------------------------------------------------------ jobs

async function work(message, job) {
    busy = true;
    say(message);
    progress();
    $('progress').hidden = false;
    draw();
    try {
        return await job();
    } catch (error) {
        return { problem: 'error', detail: error.message };
    } finally {
        busy = false;
        $('progress').hidden = true;
        draw();
    }
}

// Returns what went wrong, if anything.
async function makeSubtitles() {
    quick.onProgress((percent) => {
        say(`Resolve is making subtitles from the audio, ${Math.round(percent)}% done`);
        progress(percent / 100);
    });
    const answer = await quick.subtitle(timeline.id);
    if (answer.problem) return problemText(answer);
    show(await quick.read());
    if (timeline.problem) return problemText(timeline);
    return captionsNow().length ? '' : normalStatus();
}

async function generate() {
    let finished = '';
    const result = await work('Reading the timeline', async () => {
        // Coming straight from an edit in Resolve, the click arrives before the window has read that edit.
        const now = await quick.read();
        const same = now.id === timeline.id;
        if (JSON.stringify(now) !== readBefore) show(now);
        if (now.problem) return now;
        if (!same) return { problem: 'changed' };

        const fresh = HOST.makesSubtitles && needsSubtitles();
        if (fresh) {
            say('Resolve is making subtitles from the audio. This can take a few minutes.');
            finished = await makeSubtitles();
            if (finished) return;
        }
        if (!captionsNow().length) {
            finished = normalStatus();
            return;
        }
        if (settings.highlight && (!heardWords() || heard.failed)) {
            say('Listening for when each word is said. This can take a minute.');
            progress();
            const of = heardKey();
            quick.onProgress((percent) => {
                say(`Listening for when each word is said, ${Math.round(percent)}% done`);
                progress(percent / 100);
            });
            const answer = await quick.listen(settings.track);
            // Without a transcript the timing is estimated, so this never stops the captions.
            heard = { of, words: answer.words ?? [], failed: Boolean(answer.problem) };
        }
        say('Making captions');
        const captions = captionsNow();
        progress(0);
        quick.onProgress((made) => {
            say(`Made ${made} of ${captions.length} captions`);
            progress(made / captions.length);
        });
        const { kind, name, style } = lookFrom(settings.look);
        const answer = await quick.generate({
            timeline: timeline.id,
            track: track().made ? undefined : settings.track + 1,
            range: timeline.range,
            [kind || 'plain']: kind ? name : true,
            height: heightOf(settings.spot),
            across: acrossOf(style),
            color: settings.highlight ? hexToRgb(settings.highlightColor) : undefined,
            ...await HOST.job?.(captions),
            captions: captions.map((caption) => ({ ...forResolve(caption), motion: keysFor(settings.animation, caption.to - caption.from, timeline.rate) })),
        });
        if (answer.problem) return answer;
        finished = answer.missingFont ? `Done, but this computer doesn't have the font ${answer.missingFont}, so the captions may look blank. Install it or choose another look.`
            : HOST.made(count(captions.length), captions.length, fresh, answer);
        templateLooks = (await quick.load()).templates;
    });
    if (result?.problem) finished = problemText(result);
    say(finished);
    readBefore = '';
    await read();
    say(finished);
}

const hexToRgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);

// ------------------------------------------------------------------ naming a look or a preset

// Resolves to the typed name, or to null when it was cancelled.
function askName({ title, name = '', taken }) {
    $('naming-title').textContent = title;
    $('name').value = name;
    const check = () => {
        const exists = taken($('name').value.trim());
        $('naming-note').textContent = exists ? 'That name is taken. Saving replaces it.' : '';
        $('naming-save').textContent = exists ? 'Replace' : 'Save';
        $('naming-save').disabled = !$('name').value.trim();
    };
    $('name').oninput = check;
    check();
    $('naming').returnValue = '';
    $('naming').showModal();
    $('name').select();
    return new Promise((done) => {
        $('naming').onclose = () => done($('naming').returnValue === 'save' ? $('name').value.trim() : null);
    });
}

// Offers the height the text really has in Resolve, because someone may have moved it there by hand.
async function savePreset() {
    let asking = true;
    const found = (busy ? undefined : quick.height?.())?.then(({ height }) => {
        const spot = height === undefined ? settings.spot : inFrame(height);
        if (spot === settings.spot) return null;
        if (asking) {
            $('naming-height').lastElementChild.textContent = `Use the height of the text on the timeline, ${percentOf(heightOf(spot))} from the bottom`;
            $('use-height').checked = true;
            $('naming-height').hidden = false;
        }
        return spot;
    });
    const name = await askName({ title: 'Save this setup as a preset', name: currentPreset(), taken: (asked) => Object.hasOwn(presets, asked) });
    asking = false;
    const seen = found && !$('naming-height').hidden;
    if (seen) $('naming-height').hidden = true;
    if (!name) return;
    const spot = seen && !$('use-height').checked ? null : await found;
    if (spot) change({ spot });
    presets = { ...presets, [name]: setup() };
    await quick.keepPresets(presets);
    draw();
    say(spot ? `Saved ${name} with the height of the text on the timeline.` : `Saved ${name}`);
}

async function deletePreset() {
    const name = currentPreset();
    delete presets[name];
    await quick.keepPresets(presets);
    draw();
    say(`Deleted ${name}. Its settings are still in the window, so Save brings it back.`);
}

async function saveLook() {
    const existing = () => Object.keys(looks).map((look) => look.toLowerCase());
    const name = await askName({ title: HOST.saveTitle, taken: (asked) => existing().includes(asked.toLowerCase()) });
    if (!name) return;
    const answer = await work('Saving the look', () => quick.saveLook(HOST.look(name)));
    if (answer.problem) return say(problemText(answer));
    ({ looks } = await quick.load());
    change(withPlace(`look:${answer.name}`));
    redraw();
    say(`Saved ${answer.name}`);
}

// ------------------------------------------------------------------ start

function build() {
    buildSample();
    $('animation').replaceChildren(...ANIMATION_NAMES.map((name) => option(name)));
    $('punctuation').replaceChildren(...PUNCTUATION.map(({ name, sign }) => element('label', { title: name }, [
        element('input', { type: 'checkbox', value: name, ariaLabel: name }), sign,
    ])));
    $('apps').replaceChildren(...Object.keys(APPS).map((name) => element('label', {}, [element('input', { type: 'radio', name: 'app', value: name }), name])));
    $('spots').replaceChildren(...Object.entries(SPOTS).map(([name, height]) => {
        const label = element('label', {}, [element('input', { type: 'radio', name: 'spot', value: name }), name]);
        label.style.top = `${100 * (1 - height)}%`;
        return label;
    }));
}

function listen() {
    previewWhileOpen($('look'), (value) => { showLook(value); }, settle);
    previewWhileOpen($('animation'), (name) => { setAnimation(name); play({ loop: true }); }, settle);
    const chosen = (changes) => { change(changes); settle(); play(); };
    $('look').addEventListener('change', () => chosen(withPlace($('look').value)));
    $('animation').addEventListener('change', () => chosen({ animation: $('animation').value }));
    $('preview').addEventListener('click', () => play({ asked: true }));

    $('highlight').addEventListener('change', () => { change({ highlight: $('highlight').checked }); drawSample(PREVIEW.length - 1); });
    $('highlight-color').addEventListener('input', () => { change({ highlightColor: $('highlight-color').value }); drawSample(PREVIEW.length - 1); });
    $('limit').addEventListener('input', () => change({ limit: Number($('limit').value) }));
    $('track').addEventListener('change', () => change({ track: Number($('track').value) }));
    $('case').addEventListener('change', () => change({ letterCase: $('case').value }));
    $('gaps').addEventListener('change', () => change({ gaps: $('gaps').value }));
    $('max-fill').addEventListener('change', () => change({ maxFill: Math.min(9999, Math.max(1, Math.round(Number($('max-fill').value)) || defaults.maxFill)) }));
    $('apps').addEventListener('change', ({ target }) => change({ app: target.value }));
    $('spots').addEventListener('change', ({ target }) => change({ spot: target.value }));
    $('height').addEventListener('input', () => change({ spot: spotAt(Number($('height').value)) }));
    $('punctuation').addEventListener('change', () => {
        change({ removed: [...$('punctuation').querySelectorAll(':checked')].map((box) => box.value) });
    });
    $('remove-all').addEventListener('click', () => {
        change({ removed: settings.removed.length === PUNCTUATION.length ? [] : PUNCTUATION.map(({ name }) => name) });
    });

    $('preset').addEventListener('change', () => {
        change(structuredClone(presets[$('preset').value]));
        redraw();
    });
    $('save-preset').addEventListener('click', savePreset);
    $('delete-preset').addEventListener('click', deletePreset);
    $('save-look').addEventListener('click', saveLook);
    $('naming-cancel').addEventListener('click', () => $('naming').close());
    $('retry').addEventListener('click', () => { readBefore = ''; say('Reading the timeline'); read(); });
    $('generate').addEventListener('click', generate);
    addEventListener('focus', read);
    addEventListener('resize', drawScreen);
}

async function start() {
    ({ settings, defaults, presets, looks, templates: templateLooks } = await quick.load());
    build();
    listen();
    HOST.start?.();
    try {
        redraw();
    } catch {
        // Settings from another version, or a damaged file.
        settings = structuredClone(defaults);
        redraw();
    }
    say(normalStatus());
    await document.fonts.ready;
    await read();
}

start();
