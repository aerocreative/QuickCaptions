// Expected values were measured on frames rendered by Resolve, 1080 pixels wide.
const test = require('node:test');
const assert = require('node:assert/strict');
const { ANIMATION_NAMES, keysFor, motionAt } = require('../plugin/animations.js');

const near = (got, wanted, slack, what) => assert.ok(Math.abs(got - wanted) <= slack, `${what}: ${got}, measured ${wanted}`);

const SCALES = {
    25: {
        'Pop Up V01': [0.7997, 0.9, 1, 1.1001, 1.0664, 1.0328, 1],
        'Pop Up V02': [0.4994, 0.6493, 0.7997, 0.95, 1.1001, 1.0502, 1],
        'Snap Bold V02': [0.7997, 0.9725, 1.1466, 1.3198, 1.2131, 1.1068, 1],
        'Snap Beast': [0.4994, 0.8325, 1.1663, 1.4996, 1.25, 1],
        'Snap Beast (V)': [1, 1.25, 1.4996, 1.25, 1],
    },
    50: {
        'Pop Up V01': [0.7997, 0.8497, 0.9, 0.95, 1, 1.0502, 1.1001, 1.0825, 1.0664, 1.0502, 1.0328, 1.0163, 1],
        'Pop Up V02': [0.4994, 0.5741, 0.6493, 0.7244, 0.7997, 0.874, 0.95, 1.0242, 1.1001, 1.0744, 1.0502, 1.0242, 1],
        'Snap Bold V02': [0.7997, 0.886, 0.9725, 1.0599, 1.1466, 1.2328, 1.3198, 1.2665, 1.2131, 1.1599, 1.1068, 1.0533, 1],
        'Snap Beast': [0.4994, 0.6659, 0.8325, 1, 1.1663, 1.3327, 1.4996, 1.3746, 1.25, 1.1245, 1],
        'Snap Beast (V)': [1, 1.1245, 1.25, 1.3746, 1.4996, 1.3327, 1.1663, 1],
    },
};
SCALES[24] = SCALES[25];

test('whole captions scale as measured', () => {
    for (const rate of [24, 25]) {
        for (const [name, measured] of Object.entries(SCALES[rate])) {
            const keyed = keysFor(name, 50, rate);
            measured.forEach((value, frame) => near(motionAt(keyed, frame, 1).scale, value, 0.002, `${name} at ${rate} fps, frame ${frame}`));
            assert.equal(motionAt(keyed, 40, 1).scale, 1);
        }
    }
});

test('and at 50 fps', () => {
    for (const [name, measured] of Object.entries(SCALES[50])) {
        const keyed = keysFor(name, 50, 50);
        measured.forEach((value, frame) => near(motionAt(keyed, frame, 1).scale, value, 0.002, `${name}, frame ${frame}`));
    }
});

test('Zoom In runs over the whole caption', () => {
    const at = (length, frame) => motionAt(keysFor('Zoom In', length, 25), frame, 1).scale / motionAt(keysFor('Zoom In', length, 25), length - 1, 1).scale;
    [[1, 0.1594], [2, 0.3198], [5, 0.8034], [6, 0.8076], [20, 0.8702], [48, 0.9955]].forEach(([frame, value]) => near(at(50, frame), value, 0.002, frame));
    [[1, 0.4039], [2, 0.809], [3, 0.82], [10, 0.8991], [18, 0.9886]].forEach(([frame, value]) => near(at(20, frame), value, 0.002, frame));
});

test('Type Writer shows each letter on its measured frame', () => {
    const firstFrames = (text, length) => [...text].map((_, i) => {
        const keyed = keysFor('Type Writer', length, 25);
        return Array.from({ length }, (_, frame) => frame).find((frame) => motionAt(keyed, frame, text.length).letter(i).opacity);
    }).filter((_, i) => /\S/.test(text[i]));
    assert.deepEqual(firstFrames('HUMID MILK', 50), [1, 4, 7, 10, 14, 20, 24, 27, 30]);
    assert.deepEqual(firstFrames('HUMID MILK', 20), [1, 2, 3, 4, 6, 8, 10, 11, 12]);
    assert.deepEqual(firstFrames('HUMID MILK\nTHIN LIME', 50), [1, 2, 4, 5, 7, 10, 12, 14, 15, 19, 20, 22, 24, 27, 29, 30, 32]);
});

test('Snikky Snake rises and fades letter by letter', () => {
    const check = (rate, letter, rows) => rows.forEach(([frame, opacity, height]) => {
        const got = motionAt(keysFor('Snikky Snake', 50, rate), frame, 10).letter(letter);
        near(got.opacity, opacity, 0.01, `letter ${letter}, frame ${frame} at ${rate} fps`);
        near(got.rise * 1080, height, 1, `letter ${letter}, frame ${frame} at ${rate} fps`);
    });
    const first = [[1, 0.333, -56.1], [2, 0.664, -36.8], [3, 0.995, -17.2], [4, 1, 2.1], [5, 1, 21.6], [6, 1, 43.1], [7, 1, 34.6], [8, 1, 25.9], [9, 1, 17.2], [10, 1, 8.7], [11, 1, 0]];
    check(25, 0, first);
    check(24, 0, first);
    check(25, 1, [[1, 0.267, -60], [3, 0.932, -21.1], [6, 1, 38.9], [7, 1, 36.2], [13, 1, 0]]);
    check(25, 9, [[2, 0.067, -71.8], [4, 0.734, -32.9], [8, 1, 41.4], [11, 1, 15.5], [13, 1, 0]]);
    // Twice the frames, the same moments.
    check(50, 0, first.map(([frame, ...row]) => [frame * 2, ...row]));
    check(50, 9, [[4, 0.067, -71.8], [8, 0.734, -32.9], [16, 1, 41.4], [22, 1, 15.5], [26, 1, 0]]);
});

test('Snap Disco goes round once a second', () => {
    const at = (rate, frame) => motionAt(keysFor('Snap Disco', 60, rate), frame, 1).color;
    assert.equal(at(25, 0), 'rgb(255 0 255)');
    assert.equal(at(25, 6), 'rgb(255 51 0)');
    assert.equal(at(25, 11), 'rgb(204 255 51)');
    assert.equal(at(25, 24), 'rgb(204 0 255)');
    assert.equal(at(25, 31), 'rgb(255 51 0)');
    assert.equal(at(50, 12), 'rgb(255 51 0)');
    assert.equal(at(24, 12), 'rgb(128 255 128)');
    assert.equal(at(24, 14), 'rgb(0 255 255)');
    assert.equal(at(24, 38), 'rgb(0 255 255)');
});

test('every frame rate Resolve offers gives the same motion', () => {
    for (const rate of [16, 18, 23.976, 24, 25, 29.97, 30, 47.952, 48, 50, 59.94, 60, 72, 95.904, 96, 100, 119.88, 120]) {
        for (const name of ANIMATION_NAMES) {
            const seconds = 2;
            const length = Math.round(seconds * rate);
            const { letters, ...whole } = keysFor(name, length, rate);
            const usual = keysFor(name, seconds * 25, 25);
            const curves = [...Object.entries(whole).map(([part, keys]) => [keys, usual[part]]),
                ...['opacity', 'rise'].map((part) => [letters?.[part], usual.letters?.[part]])].filter(([keys]) => keys);
            for (const [keys, wanted] of curves) {
                keys.forEach(([frame, value], i) => {
                    if (i) assert.ok(frame > keys[i - 1][0], `${name} at ${rate} fps: two points share frame ${frame}`);
                    if (i >= wanted.length) return;
                    assert.deepEqual(value, wanted[i][1], `${name} at ${rate} fps`);
                    // Nothing is further off than one frame. Snap Disco goes round again and again, so it adds up.
                    const slack = name === 'Snap Disco' ? 3 : 1;
                    assert.ok(Math.abs(frame / rate - wanted[i][0] / 25) <= slack * Math.max(1 / rate, 1 / 25), `${name} at ${rate} fps, point ${i}`);
                });
            }
            if (letters) near(letters.delay / rate, 0.2 / 25, 1e-9, `letter delay at ${rate} fps`);
        }
    }
});
