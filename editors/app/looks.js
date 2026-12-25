// Looks, presets and settings on disk, in one folder for Blender, Premiere and Shotcut together.
// Looks are plain values that people can pass on to each other, so each one is checked before it's used.
const fs = require('node:fs');
const path = require('node:path');

const HEX = /^#[0-9a-f]{6}$/i;
const DEFAULT_STYLE = {
    font: 'Montserrat', face: 'Bold', weight: 700, italic: false, size: 0.09, lineSpacing: 1,
    fill: '#ffffff', outline: { color: '#000000', thickness: 0.08 }, box: null, shadow: null, place: null,
};
const DEFAULTS = {
    look: '', animation: 'Pop Up V01', highlight: false, highlightColor: '#FFD60A', limit: 18, spot: 'Lower', app: 'Reels',
    letterCase: '', removed: [], gaps: 'all', maxFill: 10, track: 0, output: 'clips', style: DEFAULT_STYLE,
};

const number = (value, low, high, otherwise) => (Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : otherwise);
const color = (value, otherwise) => (HEX.test(value) ? value : otherwise);
const name = (value, otherwise) => (typeof value === 'string' && /^[^\p{C}"'\\;{}<>]{1,100}$/u.test(value) ? value : otherwise);

// Returns a look with every value known and in range, whatever was in the file.
function checkStyle(given) {
    const from = given && typeof given === 'object' ? given : {};
    const { outline, box, shadow, place } = from;
    return {
        font: name(from.font, DEFAULT_STYLE.font),
        face: name(from.face, 'Regular'),
        weight: number(from.weight, 100, 900, 400),
        italic: from.italic === true,
        size: number(from.size, 0.01, 0.4, DEFAULT_STYLE.size),
        lineSpacing: number(from.lineSpacing, 0.3, 3, 1),
        fill: color(from.fill, DEFAULT_STYLE.fill),
        outline: outline ? { color: color(outline.color, '#000000'), thickness: number(outline.thickness, 0, 0.5, 0.08) } : null,
        box: box ? { color: color(box.color, '#000000'), alpha: number(box.alpha, 0, 1, 1), round: number(box.round, 0, 1, 0.4) } : null,
        shadow: shadow ? { color: color(shadow.color, '#000000'), x: number(shadow.x, -1, 1, 0.05), y: number(shadow.y, -1, 1, -0.05) } : null,
        place: place ? { across: number(place.across, 0, 1, 0.5), height: number(place.height, 0, 1, 0.36) } : null,
    };
}

function openLooks(folder, editor) {
    fs.mkdirSync(folder, { recursive: true });
    const recall = (file) => {
        try {
            const kept = JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8'));
            return kept && typeof kept === 'object' && !Array.isArray(kept) ? kept : {};
        } catch {
            return {};
        }
    };
    // Written under another name and swapped in, so a crash can't leave half a file.
    const keep = (file, value) => {
        fs.writeFileSync(path.join(folder, `${file}.new`), JSON.stringify(value, null, 4));
        fs.renameSync(path.join(folder, `${file}.new`), path.join(folder, file));
    };
    const looks = () => Object.fromEntries(Object.entries(recall('looks.json')).map(([look, style]) => [look, checkStyle(style)]));
    const checkSettings = (kept) => ({ ...DEFAULTS, ...kept, style: checkStyle(kept.style ?? DEFAULT_STYLE) });
    return {
        load: () => ({
            settings: checkSettings(recall(`${editor}.json`)),
            defaults: DEFAULTS,
            presets: Object.fromEntries(Object.entries(recall('presets.json')).map(([preset, kept]) => [preset, checkSettings(kept)])),
            looks: looks(),
            templates: {},
        }),
        lastWindow: () => recall(`${editor} window.json`),
        keepWindow: (bounds) => keep(`${editor} window.json`, bounds),
        keepSettings: (settings) => keep(`${editor}.json`, settings),
        keepPresets: (presets) => keep('presets.json', presets),
        keepLook: (look, style) => keep('looks.json', { ...looks(), [look]: checkStyle(style) }),
        removeLook: (look) => keep('looks.json', Object.fromEntries(Object.entries(looks()).filter(([kept]) => kept !== look))),
    };
}

module.exports = { openLooks, checkStyle, DEFAULT_STYLE };
