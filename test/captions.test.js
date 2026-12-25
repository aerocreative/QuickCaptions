const test = require('node:test');
const assert = require('node:assert/strict');
const { makeCaptions, wrap } = require('../plugin/captions.js');

const SETTINGS = { limit: 18, removed: [], letterCase: '', gaps: 'all', maxFill: 10 };
const make = (subtitles, settings, more) => makeCaptions({ subtitles, ...more }, { ...SETTINGS, ...settings });
const textOf = (caption) => caption.lines.map((line) => line.join(' ')).join('\n');
const set = (text, limit) => wrap(text.split(' '), limit).map((line) => line.join(' '));

test('wraps into the fewest lines, evenly, longer line on top', () => {
    assert.deepEqual(set("and honestly? I didn't expect it to work.", 18), ['and honestly? I', "didn't expect", 'it to work.']);
    assert.deepEqual(set('one two three four five', 20), ['one two three', 'four five']);
    assert.deepEqual(set('short', 18), ['short']);
});

test('never cuts a long word', () => {
    assert.deepEqual(set('an extraordinarily long day', 8), ['an', 'extraordinarily', 'long day']);
});

test('counts visible characters', () => {
    assert.deepEqual(set('👩‍👩‍👧 café', 6), ['👩‍👩‍👧 café']);
});

test('ignores old line breaks and leaves out captions with no text', () => {
    const captions = make([{ text: 'one\ntwo', from: 0, to: 10 }, { text: ' ... ', from: 10, to: 20 }], { removed: ['Periods'] });
    assert.deepEqual(captions.map(textOf), ['one two']);
});

test('removes punctuation but never apostrophes', () => {
    const removed = ['Periods', 'Commas', 'Quotes', 'Dashes'];
    assert.equal(textOf(make([{ text: 'Well, “don\'t” - go.', from: 0, to: 10 }], { removed })[0]), "Well don't go");
});

test('a dash leaves a space, and … is not a period', () => {
    assert.equal(textOf(make([{ text: 'well-known – wait… COVID-19—yes', from: 0, to: 10 }], { removed: ['Periods', 'Dashes'], limit: 42 })[0]), 'well known wait… COVID 19 yes');
});

test('leaves out placing codes from subtitle files', () => {
    assert.equal(textOf(make([{ text: '{\\an8}Up {here}', from: 0, to: 10 }])[0]), 'Up {here}');
});

test('numbers stay the same number', () => {
    const removed = ['Periods', 'Commas', 'Colons', 'Dashes'];
    assert.equal(textOf(make([{ text: 'At 10:30: $3.50, -5, .5, 1,000 or 555-1234.', from: 0, to: 10 }], { removed, limit: 60 })[0]), 'At 10:30 $3.50 -5 .5 1,000 or 555-1234');
});

test('a heard word that turns into two keeps its time', () => {
    const heard = [{ text: 'a', from: 0, to: 4 }, { text: 'well-known', from: 4, to: 12 }, { text: 'song', from: 12, to: 20 }];
    const [caption] = make([{ text: 'a well-known song', from: 0, to: 20 }], { removed: ['Dashes'] }, { heard });
    assert.deepEqual([caption.starts, caption.estimated], [[0, 4, 8, 12], false]);
});

test('changes letter case', () => {
    const cased = (letterCase) => textOf(make([{ text: 'dON\'T "stop" ÉTÉ 3RD well-known', from: 0, to: 10 }], { letterCase, limit: 42 })[0]);
    assert.equal(cased('words'), 'Don\'t "Stop" Été 3rd Well-Known');
    assert.equal(cased('upper'), 'DON\'T "STOP" ÉTÉ 3RD WELL-KNOWN');
    assert.equal(cased('lower'), 'don\'t "stop" été 3rd well-known');
});

test('closes gaps, sorts, and cuts overlaps', () => {
    const subtitles = [{ text: 'c', from: 60, to: 70 }, { text: 'a', from: 0, to: 10 }, { text: 'b', from: 15, to: 30 }, { text: 'd', from: 65, to: 80 }];
    const ends = (settings) => make(subtitles, settings).map(({ to }) => to);
    assert.deepEqual(ends({ gaps: 'all' }), [15, 60, 65, 80]);
    assert.deepEqual(ends({ gaps: 'short' }), [15, 30, 65, 80]);
    assert.deepEqual(ends({ gaps: 'short', maxFill: 4 }), [10, 30, 65, 80]);
    assert.deepEqual(ends({ gaps: 'none' }), [10, 30, 65, 80]);
});

test('drops the first of two subtitles that start together', () => {
    assert.deepEqual(make([{ text: 'a', from: 0, to: 10 }, { text: 'b', from: 0, to: 12 }]).map(textOf), ['b']);
});

test('keeps to In and Out', () => {
    const subtitles = [{ text: 'a', from: 0, to: 10 }, { text: 'b', from: 10, to: 20 }, { text: 'c', from: 20, to: 30 }];
    const captions = make(subtitles, {}, { range: { from: 5, to: 20 } });
    assert.deepEqual(captions.map(({ from, to }) => [from, to]), [[5, 10], [10, 20]]);
});

test('uses heard times when half the words match', () => {
    const heard = [{ text: 'Hello,', from: 2, to: 5 }, { text: 'word', from: 7, to: 9 }, { text: 'later', from: 40, to: 50 }];
    const [caption] = make([{ text: 'hello world', from: 0, to: 20 }], {}, { heard });
    assert.deepEqual([caption.starts, caption.estimated], [[2, 7], false]);
});

test('estimates when Resolve heard something else', () => {
    const [caption] = make([{ text: 'abc defg', from: 100, to: 109 }], {}, { heard: [{ text: 'nope', from: 100, to: 105 }] });
    assert.deepEqual([caption.starts, caption.estimated], [[100, 104], true]);
});

test('every word starts inside its caption, in order', () => {
    const heard = [{ text: 'a', from: 0, to: 4 }, { text: 'b', from: 12, to: 14 }, { text: 'c', from: 11, to: 13 }];
    const [caption] = make([{ text: 'a b c', from: 0, to: 20 }], {}, { heard, range: { from: 5, to: 13 } });
    assert.deepEqual(caption.starts, [5, 12, 12]);
});

test('finds the words of subtitles that overlap or come out of order', () => {
    const heard = ['a', 'b', 'c', 'd'].map((text, i) => ({ text, from: i * 10 + 1, to: i * 10 + 9 }));
    const captions = make([{ text: 'c d', from: 20, to: 40 }, { text: 'a b c', from: 0, to: 30 }], {}, { heard });
    assert.deepEqual(captions.map(({ starts, estimated }) => [starts, estimated]), [[[1, 11, 19], false], [[21, 31], false]]);
});
