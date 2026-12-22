// The window: shows the settings, previews them and asks for captions.
const $ = (id) => document.getElementById(id);

const SPOTS = { Top: 0.78, Upper: 0.64, Middle: 0.5, Lower: 0.36 }; // heights from the bottom of the frame
const PLAIN = {
    font: 'Open Sans', weight: 600, italic: false, size: 0.09, lineSpacing: 1,
    fill: 'rgb(255 255 255 / 1)', outline: null, box: null, shadow: null,
};
const SAMPLE = 'Your caption here';
const EXAMPLE = 'This is where your captions will sit on the screen';
const PREVIEW = { fps: 25, length: 50, pause: 10 };

// What the Reels screen covers, in its own 1080 x 1920 pixels.
const SCREEN = { width: 1080, height: 1920 };
const COVERED = [
    { name: 'the Reels title', left: 0, right: 1080, top: 0, bottom: 200 },
    { name: 'the like and share buttons', left: 935, right: 1080, top: 1150, bottom: 1920 },
    { name: 'the post text', left: 0, right: 935, top: 1550, bottom: 1920 },
];

const PROBLEMS = {
    connect: 'QuickCaptions can\'t reach Resolve. In Resolve, open Preferences > System > General and set "External scripting using" to Local.',
    timeline: 'Open a timeline in Resolve first.',
    track: 'Resolve wouldn\'t add a video track. Check that the timeline isn\'t locked.',
    title: 'Resolve wouldn\'t add a Text+ title. Open the Edit page and try again.',
    place: 'Resolve wouldn\'t move a caption into place, so the new track was removed.',
    template: 'That template can\'t be used. Check that it\'s still in the Snap Captions bin.',
    textless: 'That template has no Text+ in it, so there\'s nowhere to put the words.',
    look: 'That look can\'t be read. Save it again from a Text+ clip.',
    park: 'Park the playhead on a Text+ clip first, then press Save. Its track has to be switched on.',
    changed: 'Another timeline is open now. Check the settings and press Generate captions again.',
    write: 'Resolve couldn\'t save that look.',
};
const problemText = ({ problem, detail }) => PROBLEMS[problem] ?? `Resolve stopped with an error: ${detail}`;

let settings;
let defaults;
let presets;
let looks;
let templateLooks;
let timeline = null; // what engine.lua read last, or { problem }
let heard = null; // { of, words }: what Resolve heard, and the subtitles it belongs to
let busy = false;


// ------------------------------------------------------------------ helpers

function element(tag, properties = {}, children = []) {
    const made = Object.assign(document.createElement(tag), properties);
    made.append(...children);
    return made;
}

const option = (value, label = value) => element('option', { value, textContent: label });

// The value of the look list says where a look comes from: '', 'look:Name' or 'template:Name'.
function lookFrom(value) {
    const [, kind = '', name = 'Plain Text+'] = value.match(/^(look|template):(.*)$/s) ?? [];
    if (!kind) return { kind, name, style: PLAIN };
    return { kind, name, style: (kind === 'look' ? looks : templateLooks)[name] ?? null };
}

const track = () => (timeline?.problem ? null : timeline?.tracks[settings.track] ?? null);
const heardKey = () => JSON.stringify([timeline.id, track().subtitles]);
const heardWords = () => (heard && track() && heard.of === heardKey() ? heard.words : null);

function captionsNow() {
    if (!track()) return [];
    return makeCaptions({ subtitles: track().subtitles, range: timeline.range, heard: heardWords() ?? [] }, settings);
}

const plainText = (caption) => caption.lines.map((line) => line.join(' ')).join('\n');

// ------------------------------------------------------------------ drawing a look

const lineRatios = new Map();

// How tall a line is in a font, for a letter size of 1.
function lineRatio(style) {
    const key = `${style.italic ? 'italic' : 'normal'} ${style.weight} 100px "${style.font}", "Segoe UI", sans-serif`;
    if (!lineRatios.has(key)) {
        const probe = element('span', { textContent: 'x' });
        probe.style.cssText = 'position: absolute; visibility: hidden; line-height: normal';
        probe.style.font = key;
        document.body.append(probe);
        lineRatios.set(key, probe.getBoundingClientRect().height / 100);
        probe.remove();
    }
    return lineRatios.get(key);
}

// `width` is the width of the drawn video frame. Without it the letters keep a fixed size.
function dress(node, style, width) {
    const ratio = lineRatio(style);
    // One line of Text+ is 0.8 x Size x the frame's width tall, whatever the font.
    const size = width ? 0.8 * style.size * width / ratio : 28;
    Object.assign(node.style, {
        fontFamily: `"${style.font}", "Segoe UI", sans-serif`,
        fontWeight: style.weight,
        fontStyle: style.italic ? 'italic' : 'normal',
        fontSize: `${size}px`,
        lineHeight: width ? ratio * style.lineSpacing : '',
        color: style.fill,
        paintOrder: 'stroke fill',
        webkitTextStroke: style.outline ? `${style.outline.thickness}em ${style.outline.color}` : '',
        textShadow: style.shadow ? `${style.shadow.x}em ${-style.shadow.y}em ${style.shadow.color}` : '',
    });
    node.style.setProperty('--box', style.box?.color ?? 'transparent');
    node.style.setProperty('--round', `${(style.box?.round ?? 0) / 2}em`);
}

// ------------------------------------------------------------------ the preview box

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const letters = [];
const player = { look: '', animation: 'None', startedAt: 0, looping: false, playing: false, request: 0 };
const [sampleCaption] = makeCaptions(
    { subtitles: [{ text: SAMPLE, from: 0, to: PREVIEW.length }] },
    { limit: 42, removed: [], letterCase: '', gaps: 'all', maxFill: 1 });

function buildSample() {
    SAMPLE.split(' ').forEach((word, i) => {
        if (i) $('sample').append(' ');
        const spans = [...word].map((letter) => element('span', { textContent: letter }));
        spans.forEach((span) => letters.push({ span, word: i }));
        $('sample').append(element('span', {}, spans));
    });
}

function drawSample(frame) {
    const lit = settings.highlight ? sampleCaption.starts.findLastIndex((start) => start <= frame) : -1;
    const motion = motionAt(player.animation, frame, { length: PREVIEW.length, fps: PREVIEW.fps, letters: letters.length });
    $('sample').style.scale = motion.scale;
    $('sample').style.opacity = motion.opacity;
    letters.forEach(({ span, word }, i) => {
        const { shown = 1, rise = 0, color = '' } = motion.letter?.(i) ?? {};
        span.style.opacity = shown;
        span.style.translate = rise ? `0 ${rise}em` : '';
        span.style.color = word === lit ? settings.highlightColor : color;
    });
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
    let index = 0;
    const text = element('span');
    lines.forEach((line, row) => {
        if (row) text.append('\n');
        line.forEach((word, i) => {
            if (i) text.append(' ');
            const span = element('span', { textContent: word });
            if (settings.highlight && index++ === Math.floor(words.length / 2)) span.style.color = settings.highlightColor;
            text.append(span);
        });
    });
    $('caption').replaceChildren(text);
    const phone = $('caption').parentElement.getBoundingClientRect();
    dress($('caption'), style ?? PLAIN, phone.width);
    $('caption').style.top = `${100 * (1 - SPOTS[settings.spot])}%`;

    const scale = SCREEN.width / phone.width;
    const box = text.getBoundingClientRect();
    const area = {
        left: (box.left - phone.left) * scale, right: (box.right - phone.left) * scale,
        top: (box.top - phone.top) * scale, bottom: (box.bottom - phone.top) * scale,
    };
    const hit = COVERED.find((part) => area.left < part.right && area.right > part.left && area.top < part.bottom && area.bottom > part.top);
    $('fit').textContent = area.left < 0 || area.right > SCREEN.width ? 'This runs off the sides of the screen. Try fewer characters per line.'
        : hit ? `This runs into ${hit.name}. Try fewer characters per line or another spot.`
        : kind === 'template' && !style ? `The window can show ${name} properly after you've made captions with it once.`
        : longest ? 'This is the longest caption in your timeline.'
        : 'This is example text.';
}

// ------------------------------------------------------------------ lists

function fillLooks() {
    const templates = timeline?.templates ?? [];
    const { kind, name } = lookFrom(settings.look);
    const byName = Object.keys(looks).sort((a, b) => a.localeCompare(b));
    const list = [option('', 'Plain Text+'), ...byName.map((look) => option(`look:${look}`, look))];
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

// A preset is every setting but the subtitle track, which belongs to the timeline.
function setup(from = settings) {
    return Object.fromEntries(Object.keys(defaults).filter((key) => key !== 'track').map((key) => [key, from[key] ?? defaults[key]]));
}

const fingerprint = (from) => JSON.stringify({ ...setup(from), removed: [...setup(from).removed].sort(), highlightColor: setup(from).highlightColor.toLowerCase() });
const currentPreset = () => Object.keys(presets).find((name) => fingerprint(presets[name]) === fingerprint(settings));

function fillPresets() {
    const names = Object.keys(presets).sort((a, b) => a.localeCompare(b));
    const current = currentPreset();
    const list = names.map((name) => option(name));
    if (current === undefined) list.unshift(Object.assign(option('', names.length ? 'Choose one' : 'None yet'), { hidden: names.length > 0 }));
    $('preset').replaceChildren(...list);
    $('preset').value = current ?? '';
    $('preset').disabled = !names.length;
    $('delete-preset').disabled = current === undefined;
}

// ------------------------------------------------------------------ the whole window

function timingNote() {
    if (!settings.highlight || !track()?.subtitles.length) return '';
    const words = heardWords();
    if (!words) return 'When you generate, Resolve listens for the timing of each word.';
    if (!words.length) return 'Resolve couldn\'t make out the words, so their timing is estimated.';
    const captions = captionsNow();
    const estimated = captions.filter((caption) => caption.estimated).length;
    return estimated ? `Word timing is estimated in ${estimated} of ${captions.length} captions, where Resolve heard something else.` : '';
}

const count = (number) => `${number} ${number === 1 ? 'caption' : 'captions'}`;

function normalStatus() {
    if (!timeline) return 'Reading the timeline';
    if (timeline.problem) return problemText(timeline);
    if (!timeline.tracks.some(({ subtitles }) => subtitles.length)) {
        return 'This timeline has no subtitles yet. Make some with Create Subtitles from Audio in Resolve\'s Timeline menu.';
    }
    if (!track().subtitles.length) return 'This subtitle track is empty.';
    const captions = captionsNow();
    if (!captions.length && timeline.range) return 'There are no subtitles between In and Out.';
    return `${count(captions.length)} from ${timeline.name}${timeline.range ? ', between In and Out' : ''}`;
}

const say = (text) => { $('status').textContent = text; };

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
    $('spots').querySelector(`[value="${settings.spot}"]`).checked = true;
    $('retry').hidden = !timeline?.problem;
    $('generate').disabled = busy || !captionsNow().length;
    drawScreen();
}

function redraw() {
    fillLooks();
    fillTracks();
    settle();
    draw();
}

function settle() {
    player.animation = settings.animation;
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

async function read() {
    if (busy) return;
    const now = await quick.read();
    const text = JSON.stringify(now);
    // Redrawing closes an open list, so leave everything alone when nothing changed.
    if (busy || text === readBefore) return;
    readBefore = text;
    timeline = now;
    if (!timeline.problem && !timeline.tracks[settings.track]) settings.track = Math.max(0, timeline.tracks.findIndex(({ on }) => on));
    redraw();
    say(normalStatus());
}

// ------------------------------------------------------------------ jobs

async function work(message, job) {
    busy = true;
    say(message);
    draw();
    try {
        return await job();
    } catch (error) {
        return { problem: 'error', detail: error.message };
    } finally {
        busy = false;
        draw();
    }
}

async function generate() {
    let finished = '';
    await work(settings.highlight && !heardWords() ? 'Listening for when each word is said. This can take a minute.' : 'Making captions', async () => {
        if (settings.highlight && !heardWords()) {
            const of = heardKey();
            quick.onProgress((percent) => say(`Listening for when each word is said, ${Math.round(percent)}% done`));
            const answer = await quick.listen();
            // Without a transcript the timing is estimated, so this never stops the captions.
            heard = { of, words: answer.words ?? [] };
            say('Making captions');
        }
        const captions = captionsNow();
        quick.onProgress((made) => say(`Made ${made} of ${captions.length} captions`));
        const { kind, name } = lookFrom(settings.look);
        const answer = await quick.generate({
            timeline: timeline.id,
            track: settings.track + 1,
            [kind || 'plain']: kind ? name : true,
            height: SPOTS[settings.spot],
            color: settings.highlight ? hexToRgb(settings.highlightColor) : undefined,
            captions: captions.map((caption) => ({ ...forResolve(caption), motion: keysFor(settings.animation, caption, timeline.rate) })),
        });
        finished = answer.problem ? problemText(answer)
            : answer.missingFont ? `Done, but this PC doesn't have the font ${answer.missingFont}, so the captions may look blank. Install it or choose another look.`
            : `Done. ${count(captions.length)} ${captions.length === 1 ? 'is' : 'are'} on a new video track called QuickCaptions.`;
        templateLooks = (await quick.load()).templates;
        return answer;
    });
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

async function savePreset() {
    const name = await askName({ title: 'Save this setup as a preset', name: currentPreset(), taken: (asked) => Object.hasOwn(presets, asked) });
    if (!name) return;
    presets = { ...presets, [name]: setup() };
    await quick.keepPresets(presets);
    draw();
    say(`Saved ${name}`);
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
    const name = await askName({ title: 'Save the look of the Text+ clip under the playhead', taken: (asked) => existing().includes(asked.toLowerCase()) });
    if (!name) return;
    const answer = await work('Saving the look', () => quick.saveLook(name));
    if (answer.problem) return say(problemText(answer));
    ({ looks } = await quick.load());
    change({ look: `look:${answer.name}` });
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
    $('spots').replaceChildren(...Object.entries(SPOTS).map(([name, height]) => {
        const label = element('label', {}, [element('input', { type: 'radio', name: 'spot', value: name }), name]);
        label.style.top = `${100 * (1 - height)}%`;
        return label;
    }));
}

function listen() {
    previewWhileOpen($('look'), (value) => { showLook(value); }, settle);
    previewWhileOpen($('animation'), (name) => { player.animation = name; play({ loop: true }); }, settle);
    const chosen = (changes) => { change(changes); settle(); play(); };
    $('look').addEventListener('change', () => chosen({ look: $('look').value }));
    $('animation').addEventListener('change', () => chosen({ animation: $('animation').value }));
    $('preview').addEventListener('click', () => play({ asked: true }));

    $('highlight').addEventListener('change', () => { change({ highlight: $('highlight').checked }); drawSample(PREVIEW.length - 1); });
    $('highlight-color').addEventListener('input', () => { change({ highlightColor: $('highlight-color').value }); drawSample(PREVIEW.length - 1); });
    $('limit').addEventListener('input', () => change({ limit: Number($('limit').value) }));
    $('track').addEventListener('change', () => change({ track: Number($('track').value) }));
    $('case').addEventListener('change', () => change({ letterCase: $('case').value }));
    $('gaps').addEventListener('change', () => change({ gaps: $('gaps').value }));
    $('max-fill').addEventListener('change', () => change({ maxFill: Math.min(9999, Math.max(1, Math.round(Number($('max-fill').value)) || defaults.maxFill)) }));
    $('spots').addEventListener('change', ({ target }) => change({ spot: target.value }));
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
    redraw();
    say(normalStatus());
    await document.fonts.ready;
    await read();
}

start();
