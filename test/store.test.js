const test = require('node:test');
const assert = require('node:assert/strict');
const { describe, isOnlyValues } = require('../plugin/store.js');

const look = (inputs) => `{\n\tTools = {\n\t\tLook = TextPlus {\n\t\t\tInputs = {\n${inputs}\n\t\t\t},\n\t\t},\n\t},\n}`;

test('reads the size and place a look was saved with', () => {
    const { size, place } = describe(look('Size = Input { Value = 0.0725, },\nCenter = Input {\n\tValue = {\n\t\t0.4,\n\t\t0.6123\n\t},\n},'));
    assert.equal(size, 0.0725);
    assert.deepEqual(place, { across: 0.4, height: 0.6123 });
});

test('a look saved before places were kept has none', () => {
    assert.equal(describe(look('Font = Input { Value = "Inter", },')).place, null);
});

test('takes a look that is only values', () => {
    assert.ok(isOnlyValues(look('Font = Input { Value = "Say \\"hi\\" (now) -- [[ os.exit() ]]", },\nSize = Input { Value = 1.5e-05, },\n["Red1"] = Input { Value = -0.5, },')));
    assert.ok(isOnlyValues('{ Tools = ordered() { Look = TextPlus { Inputs = { Type1 = Input { Value = FuID { "Solid" } }, Shading = { [0] = { 0, 0, 1 }, true } } } } }'));
});

test('refuses a look with code in it', () => {
    const inside = (value) => look(`Size = Input { Value = ${value}, },`);
    for (const bad of [
        '(function() while true do end end)()', 'os.time()', 'os.time {}', 'dofile "x.lua"', "dofile 'x.lua'", 'dofile [[x.lua]]', 'dofile [=[x.lua]=]',
        'loadstring "x()" {}', 'loadstring {} {}', 'x"a""b"', '1 --[[ " ]] + f() --[[ " ]]', '1 -- "\n, f "x" --"', 'a:b {}', '#x', 'ordered(f())',
    ]) assert.ok(!isOnlyValues(inside(bad)), bad);
    for (const bad of ['', '{} f()', 'f {}', '{} {}', '{ x = "unfinished }', '{ a = { } } ; while true do end ; local x = { }', '{ } while true do end', '{ a = { }', '{ } }', '{\0}']) assert.ok(!isOnlyValues(bad), bad);
});
