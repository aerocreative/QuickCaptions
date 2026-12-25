const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { toLua } = require('../plugin/lua.js');
const { describe, isOnlyValues, openStore } = require('../plugin/store.js');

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

test('a look that can\'t be read doesn\'t stop the others', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'quickcaptions-'));
    const store = openStore(folder);
    fs.mkdirSync(path.join(folder, 'Folder.setting'));
    fs.writeFileSync(store.lookFile('Mine'), look('Size = Input { Value = 0.1, },'));
    assert.deepEqual(Object.keys(store.load().looks), ['Mine']);
    fs.rmSync(folder, { recursive: true });
});

test('a long job has no function with too many tables for Lua', () => {
    const lua = toLua({ captions: [{ text: 'a', words: [{ from: 1 }], motion: { scale: [[0, 1]] } }, { text: 'b' }] });
    assert.equal(lua.match(/\(function\(\)return /g).length, 3);
    assert.equal(lua.match(/ end\)\(\)/g).length, 3);
});
