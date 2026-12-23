// The parts of the window that only Blender, Premiere and Shotcut have: where the words come from,
// video clips or the editor's own text, and changing a look. Resolve gets its looks from Text+ instead.
const BUNDLED = [
    { family: 'Bangers', style: 'Regular', file: 'Bangers-Regular.ttf' },
    { family: 'Hind', style: 'Bold', file: 'Hind-Bold.ttf' },
    { family: 'Montserrat', style: 'SemiBold', file: 'Montserrat-SemiBold.ttf' },
    { family: 'Montserrat', style: 'Bold', file: 'Montserrat-Bold.ttf' },
    { family: 'Roboto', style: 'Regular', file: 'Roboto-Regular.ttf' },
];
const FACE_WEIGHTS = [
    [/thin|hairline/i, 100], [/(extra|ultra) ?light/i, 200], [/light/i, 300], [/medium/i, 500],
    [/(semi|demi) ?bold/i, 600], [/(extra|ultra) ?bold/i, 800], [/bold/i, 700], [/black|heavy/i, 900],
];
const weightOf = (face) => FACE_WEIGHTS.find(([name]) => name.test(face))?.[1] ?? 400;
let fonts = new Map(); // family: [{ style, file or data }]

function listFonts(found) {
    fonts = new Map();
    for (const font of [...BUNDLED, ...found]) {
        const faces = fonts.get(font.family) ?? fonts.set(font.family, []).get(font.family);
        if (!faces.some(({ style }) => style.replace(/ /g, '').toLowerCase() === font.style.replace(/ /g, '').toLowerCase())) faces.push(font);
    }
}

const currentStyle = () => lookFrom(settings.look).style ?? settings.style;

// Changing anything turns a saved look into the custom one. The saved look stays as it was.
function changeStyle(changes) {
    change({ look: '', style: { ...currentStyle(), ...changes } });
    $('look').value = '';
    settle();
}

const parts = {
    outline: { color: '#000000', thickness: 0.08 },
    shadow: { color: '#000000', x: 0.05, y: -0.05 },
    box: { color: '#000000', alpha: 0.6, round: 0.4 },
};

function drawExtras() {
    const style = currentStyle();
    const families = [...new Set([style.font, ...fonts.keys()])].sort((a, b) => a.localeCompare(b));
    if ($('font').options.length !== families.length) $('font').replaceChildren(...families.map((family) => option(family)));
    $('font').value = style.font;
    const faces = [...new Set([style.face, ...(fonts.get(style.font) ?? []).map((font) => font.style)])];
    $('face').replaceChildren(...faces.map((face) => option(face)));
    $('face').value = style.face;
    $('size').value = style.size;
    $('size-value').textContent = Math.round(style.size * 1000) / 10;
    $('fill').value = style.fill;
    for (const [part, otherwise] of Object.entries(parts)) {
        $(part).checked = Boolean(style[part]);
        $(`${part}-color`).value = (style[part] ?? otherwise).color;
        $(`${part}-color`).disabled = !style[part];
    }
    $('delete-look').disabled = !settings.look;
    for (const box of $('output').querySelectorAll('input')) box.checked = box.value === settings.output;
    $('output-help').textContent = settings.output === 'text' ? EDITOR.limits
        : 'Every animation works. To change a word or the look, change it here and generate again.';
    $('open-srt').disabled = busy || !timeline || Boolean(timeline.problem);
    $('add-on').hidden = !EDITOR.addOn || timeline?.problem !== 'connect';
    $('project').hidden = quick.editor !== 'shotcut';
    $('project-name').textContent = timeline && !timeline.problem ? timeline.name : 'None open';
    $('open-project').disabled = busy;
    // "Try again" can't help when there's no project to read.
    if (timeline?.problem === 'project') $('retry').hidden = true;
}

async function editorJob(captions) {
    const style = currentStyle();
    await loadFont(style);
    const ratio = lineRatio(style);
    const em = 0.8 * style.size * timeline.width / ratio;
    let font;
    if (settings.output === 'text' && quick.editor === 'blender') {
        const face = (fonts.get(style.font) ?? []).find((known) => known.style === style.face);
        // Blender needs the file of a font, not just its name.
        font = face?.file ? { file: face.file } : face?.blob ? { name: face.postscriptName, data: new Uint8Array(await (await face.blob()).arrayBuffer()) } : undefined;
    }
    return {
        output: settings.output, style, em, line: em * ratio * style.lineSpacing, font,
        highlight: settings.highlight ? settings.highlightColor : null,
    };
}

// A line's height is measured, and that only goes right once the font is there.
async function loadFont({ font, weight, italic }) {
    await document.fonts.load(`${italic ? 'italic' : 'normal'} ${weight} 100px "${font}"`);
    lineRatios.clear();
}

async function reread() {
    readBefore = '';
    await read();
}

function startExtras() {
    document.title = `QuickCaptions for ${EDITOR.name}`;
    $('text-choice').append(EDITOR.text);
    listFonts([]);
    document.fonts.addEventListener('loadingdone', () => { lineRatios.clear(); settle(); drawScreen(); });
    $('output').addEventListener('change', ({ target }) => change({ output: target.value }));
    $('font').addEventListener('change', () => {
        const faces = (fonts.get($('font').value) ?? []).map(({ style }) => style);
        const face = faces.find((name) => name === currentStyle().face) ?? faces.find((name) => /^bold$/i.test(name)) ?? faces[0] ?? 'Regular';
        changeStyle({ font: $('font').value, face, weight: weightOf(face), italic: /italic|oblique/i.test(face) });
    });
    $('face').addEventListener('change', () => changeStyle({ face: $('face').value, weight: weightOf($('face').value), italic: /italic|oblique/i.test($('face').value) }));
    $('size').addEventListener('input', () => changeStyle({ size: Number($('size').value) }));
    $('fill').addEventListener('input', () => changeStyle({ fill: $('fill').value }));
    for (const [part, otherwise] of Object.entries(parts)) {
        $(part).addEventListener('change', () => changeStyle({ [part]: $(part).checked ? { ...otherwise, color: $(`${part}-color`).value } : null }));
        $(`${part}-color`).addEventListener('input', () => changeStyle({ [part]: { ...(currentStyle()[part] ?? otherwise), color: $(`${part}-color`).value } }));
    }
    $('delete-look').addEventListener('click', async () => {
        const { name, style } = lookFrom(settings.look);
        await quick.removeLook(name);
        ({ looks } = await quick.load());
        change({ look: '', style: style ?? settings.style });
        redraw();
        say(`Deleted ${name}. It's still in the window, so Save brings it back.`);
    });
    if (EDITOR.addOn) $('get-add-on').textContent = EDITOR.addOn.button;
    $('get-add-on').addEventListener('click', async () => {
        const answer = await quick.addOn();
        say(answer.problem ? problemText(answer) : EDITOR.addOn.next);
    });
    $('open-project').addEventListener('click', async () => {
        if (await quick.openProject()) await reread();
    });
    $('open-srt').addEventListener('click', async () => {
        const answer = await quick.openSrt();
        if (answer.problem) return say(problemText(answer));
        if (!answer.opened) return;
        await reread();
        change({ track: timeline.tracks.length - 1 });
        redraw();
    });
    // The list of fonts is only given after a click in the window.
    addEventListener('pointerdown', async () => {
        try {
            listFonts(await queryLocalFonts());
        } catch {
            return; // the fonts that come along still work
        }
        if (!busy) drawExtras();
    }, { once: true });
}
