const test = require('node:test');
const assert = require('node:assert/strict');
const { describe } = require('../plugin/store.js');

const look = (inputs) => `{\n\tTools = {\n\t\tLook = TextPlus {\n\t\t\tInputs = {\n${inputs}\n\t\t\t},\n\t\t},\n\t},\n}`;

test('reads the size and place a look was saved with', () => {
    const { size, place } = describe(look('Size = Input { Value = 0.0725, },\nCenter = Input {\n\tValue = {\n\t\t0.4,\n\t\t0.6123\n\t},\n},'));
    assert.equal(size, 0.0725);
    assert.deepEqual(place, { across: 0.4, height: 0.6123 });
});

test('a look saved before places were kept has none', () => {
    assert.equal(describe(look('Font = Input { Value = "Inter", },')).place, null);
});
