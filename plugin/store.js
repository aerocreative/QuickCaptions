// Looks, presets and settings on disk. They live in Resolve's own folder, so every project shares them.
const fs = require('node:fs');
const path = require('node:path');

const DEFAULTS = {
    look: '', animation: 'Pop Up V01', highlight: false, highlightColor: '#FFD60A', limit: 18, spot: 'Lower', app: 'Reels',
    letterCase: '', removed: [], gaps: 'all', maxFill: 10, track: 0,
};

const WEIGHTS = [
    [/thin|hairline/i, 100], [/(extra|ultra) ?light/i, 200], [/light/i, 300], [/medium/i, 500],
    [/(semi|demi) ?bold/i, 600], [/(extra|ultra) ?bold/i, 800], [/bold/i, 700], [/black|heavy/i, 900],
];

// What the window needs to draw a Text+ look. A look leaves out values still at their defaults, so those are here.
function describe(setting) {
    const read = (input, fallback) => {
        const [, text, number] = setting.match(new RegExp(`\\b${input} = Input \\{\\s*Value = (?:"((?:[^"\\\\]|\\\\.)*)"|(-?[\\d.]+(?:e-?\\d+)?))`)) ?? [];
        return text ?? (number === undefined ? fallback : Number(number));
    };
    const color = (layer, defaults) => ({
        rgb: ['Red', 'Green', 'Blue'].map((channel, i) => Math.round(255 * read(channel + layer, defaults[i]))),
        alpha: read(`Alpha${layer}`, 1) * read(`Opacity${layer}`, 1),
    });
    const css = ({ rgb, alpha }) => `rgb(${rgb.join(' ')} / ${alpha})`;
    const [, x = 0.05, y = -0.05] = setting.match(/\bOffset3 = Input \{\s*Value = \{\s*(-?[\d.e-]+),\s*(-?[\d.e-]+)/) ?? [];
    const [, across, height] = setting.match(/\bCenter = Input \{\s*Value = \{\s*(-?[\d.e-]+),\s*(-?[\d.e-]+)/) ?? [];
    const second = read('Enabled2', 0) ? color(2, [1, 0, 0]) : null;
    const boxed = read('ElementShape2', 1) >= 2;
    const face = read('Style', 'Semibold');
    return {
        font: read('Font', 'Open Sans'),
        weight: WEIGHTS.find(([name]) => name.test(face))?.[1] ?? 400,
        italic: /italic|oblique/i.test(face),
        size: read('Size', 0.09),
        // Where the text was when the look was saved. Looks saved before that was kept have none.
        place: height ? { across: Number(across), height: Number(height) } : null,
        lineSpacing: read('LineSpacing', 1),
        fill: css(color(1, [1, 1, 1])),
        outline: second && !boxed ? { color: css(second), thickness: read('Thickness2', 0.02) } : null,
        box: second && boxed ? { color: css({ ...second, alpha: 1 }), alpha: second.alpha, round: read('Round2', 0) } : null,
        shadow: read('Enabled3', 0) ? { color: css(color(3, [0, 0, 0])), x: Number(x), y: Number(y) } : null,
    };
}

// Resolve runs whatever code is in a look file, and people pass looks on to each other. So Resolve only gets one
// that is nothing but values: names, numbers, quoted text and { }, with nothing that could call a function.
function isOnlyValues(setting) {
    if (setting.includes('\0')) return false;
    const bones = setting.replace(/"(?:[^"\\\n]|\\.)*"/g, '\0').replace(/\bordered\(\)/g, '');
    // Taking away the innermost { } over and over leaves nothing when the file is one table with nothing after it.
    let rest = bones;
    for (let before; before !== rest;) [before, rest] = [rest, rest.replace(/\{[^{}]*\}/g, '')];
    return bones.trim() !== '' && rest.trim() === ''
        && /^[\w\s{}\[\],;=.+\0-]*$/.test(bones)
        && !/--|\[\s*[[=]/.test(bones) // comments and long quotes, which could hide the rest from this check
        && !/[\w\]}\0]\s*\0|[\]}\0]\s*\{|[a-z_]\w*\s*\./i.test(bones); // name "text", {} {} and name.name
}

function openStore(folder) {
    // What a template looks like is only known after it has been used once. Those are kept apart from saved looks.
    const previews = path.join(folder, 'Template previews');
    fs.mkdirSync(previews, { recursive: true });

    // A file is written under another name and swapped in, so a crash can't leave half of one.
    const swapIn = (file, write) => {
        write(`${file}.new`);
        fs.renameSync(`${file}.new`, file);
    };
    const keep = (name, value) => swapIn(path.join(folder, name), (file) => fs.writeFileSync(file, JSON.stringify(value, null, 4)));
    const recall = (name) => {
        try {
            return JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8')) ?? {};
        } catch {
            return {};
        }
    };
    const fileFor = (name, where = folder) => path.join(where, `${path.basename(name)}.setting`);
    const looksIn = (where) => Object.fromEntries(fs.readdirSync(where)
        .filter((file) => file.toLowerCase().endsWith('.setting'))
        .flatMap((file) => {
            try {
                return [[file.slice(0, -'.setting'.length), describe(fs.readFileSync(path.join(where, file), 'utf8'))]];
            } catch {
                return []; // one file that can't be read shouldn't keep the window from opening
            }
        }));

    return {
        swapIn,
        lookFile: (name) => fileFor(name),
        // The checked text itself, so the file can't change in between. Empty when it can't be used.
        readLook: (name) => {
            const file = fileFor(name);
            const setting = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
            return isOnlyValues(setting) ? setting : '';
        },
        previewFile: (name) => fileFor(safeName(name), previews),
        keepSettings: (settings) => keep('settings.json', settings),
        keepPresets: (presets) => keep('presets.json', presets),
        keepWindow: (bounds) => keep('window.json', bounds),
        lastWindow: () => recall('window.json'),
        load: () => ({
            settings: { ...DEFAULTS, ...recall('settings.json') },
            defaults: DEFAULTS,
            presets: recall('presets.json'),
            looks: looksIn(folder),
            templates: looksIn(previews),
        }),
    };
}

// Leaves out what Windows doesn't allow in a file name, on a Mac too, so looks can be shared between them.
const safeName = (name) => name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().replace(/[. ]+$/, '');

module.exports = { openStore, describe, isOnlyValues, safeName };
