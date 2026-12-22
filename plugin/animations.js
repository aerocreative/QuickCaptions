// How captions come on screen. Each animation is a few turning points with straight lines between them.
// The window samples them for its preview, and engine.lua gets the same points as keyframes.
//
// Points are [time, value]. Times are in 25ths of a second, unless `whole` is set: then 1 is the whole caption.

const RAINBOW = [[0, [1, 0, 1]], [5, [1, 0, 0]], [10, [1, 1, 0]], [15, [0, 1, 1]], [20, [0, 0, 1]], [25, [1, 0, 1]]];

const ANIMATIONS = {
    'None': {},
    'Pop Up V01': { scale: [[0, 0.8], [3, 1.1], [6, 1]] },
    'Pop Up V02': { scale: [[0, 0.5], [4, 1.1], [6, 1]] },
    'Snap Bold V02': { scale: [[0, 0.8], [3, 1.32], [6, 1]] },
    'Snap Beast': { scale: [[0, 0.5], [3, 1.5], [5, 1]] },
    // 3.7 is what gives the measured 4 frames at 24 and 25 fps and 7 at 50.
    'Snap Beast (V)': { scale: [[0, 1], [2, 1.5], [3.7, 1]] },
    'Zoom In': { whole: true, scale: [[0, 0], [0.1, 0.8], [1, 1]] },
    // How much of the text is typed.
    'Type Writer': { whole: true, typed: [[0, 0], [2 / 3, 1]] },
    // Letter by letter, each `delay` (also in 25ths of a second) after the one before. The rise is a part of the frame's width.
    'Snikky Snake': { letters: { delay: 0.2, opacity: [[0, 0], [3, 1]], rise: [[0, -0.07], [5, 0.02], [6, 0.04], [11, 0]] } },
    'Snap Disco': { color: RAINBOW },
};

const ANIMATION_NAMES = Object.keys(ANIMATIONS);

// The turning points as keyframes. Points in time land on whole frames, so a peak is never skipped.
// At a low frame rate two of them can round to the same frame. The later one then moves on by one.
function keysFor(name, length, rate) {
    const { whole, scale, typed, letters, color } = ANIMATIONS[name] ?? {};
    const toFrame = (time) => (whole ? time * length : Math.round(time * rate / 25));
    const keys = (points) => points?.reduce((made, [time, value]) => {
        const frame = toFrame(time);
        const earliest = whole || !made.length ? frame : made.at(-1)[0] + 1;
        return [...made, [Math.max(frame, earliest), value]];
    }, []);
    const keyed = { scale: keys(scale), typed: keys(typed) };
    if (letters) keyed.letters = { delay: letters.delay * rate / 25, opacity: keys(letters.opacity), rise: keys(letters.rise) };
    if (color) {
        // Goes round for as long as the caption lasts.
        const turn = keys(color);
        const [last] = turn.at(-1);
        keyed.color = [];
        for (let start = 0; start < length; start += last) keyed.color.push(...turn.slice(0, -1).map(([frame, value]) => [frame + start, value]));
        keyed.color.push([Math.ceil(length / last) * last, turn[0][1]]);
    }
    return keyed;
}

function valueAt(keys, frame) {
    const next = keys.findIndex(([at]) => at > frame);
    if (next === 0) return keys[0][1];
    if (next < 0) return keys.at(-1)[1];
    const [[before, from], [after, to]] = keys.slice(next - 1, next + 1);
    const mix = (a, b) => a + (b - a) * (frame - before) / (after - before);
    return Array.isArray(from) ? from.map((part, i) => mix(part, to[i])) : mix(from, to);
}

// How a caption looks on one frame. `letters` counts every character, spaces and line breaks too.
// `letter(i)` gives what is different about one of them.
function motionAt(keyed, frame, letters) {
    const color = keyed.color && valueAt(keyed.color, frame);
    return {
        scale: keyed.scale ? valueAt(keyed.scale, frame) : 1,
        color: color && `rgb(${color.map((part) => Math.round(part * 255)).join(' ')})`,
        letter(i) {
            if (keyed.typed) {
                const typed = valueAt(keyed.typed, frame) * letters;
                return { opacity: typed > 0 && typed + 1e-6 >= i ? 1 : 0, rise: 0 };
            }
            if (!keyed.letters) return { opacity: 1, rise: 0 };
            const own = frame - i * keyed.letters.delay;
            return { opacity: valueAt(keyed.letters.opacity, own), rise: valueAt(keyed.letters.rise, own) };
        },
    };
}

if (typeof module === 'object') module.exports = { ANIMATION_NAMES, keysFor, motionAt };
