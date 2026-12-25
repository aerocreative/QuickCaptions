const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { newest, download } = require('../plugin/update.js');

const FILE = 'QuickCaptions-Setup.exe';
const product = { prefix: 'v', file: FILE, version: '3.1.0' };
const release = (tag, more) => ({ tag_name: tag, draft: false, prerelease: false, assets: [{ name: FILE, digest: `sha256:${'a'.repeat(64)}` }], ...more });
const found = (...releases) => newest(releases, product)?.version;

test('finds the newest version, by number and not by order', () => {
    assert.equal(found(release('v3.2.0'), release('v3.10.0'), release('v3.9.9')), '3.10.0');
    assert.equal(found(release('v4.0.0')), '4.0.0');
    assert.equal(found(release('v3.1.0'), release('v3.0.9'), release('v2.9.9')), undefined);
});

test('leaves out other products, drafts and releases without a checked installer', () => {
    assert.equal(found(release('blender-v9.0.0'), release('v9.0.0', { draft: true }), release('v9.0.0', { prerelease: true }), release('v9.0.0/../x'),
        release('v9.0.0', { assets: [] }), release('v9.0.0', { assets: [{ name: FILE, digest: null }] })), undefined);
    assert.equal(newest([release('v9.0.0'), release('blender-v1.2.0')], { ...product, prefix: 'blender-v', version: '1.1.0' }).tag, 'blender-v1.2.0');
});

test('only keeps a download that matches its checksum and comes from GitHub', async (t) => {
    const sum = createHash('sha256').update('installer').digest('hex');
    let url = 'https://release-assets.githubusercontent.com/x';
    t.mock.method(globalThis, 'fetch', async () => Object.defineProperty(new Response('installer'), 'url', { value: url }));
    const file = await download({ repo: 'a/b', tag: 'v3.2.0', file: FILE, sum }, () => {});
    assert.equal(fs.readFileSync(file, 'utf8'), 'installer');
    fs.rmSync(path.dirname(file), { recursive: true });
    await assert.rejects(download({ repo: 'a/b', tag: 'v3.2.0', file: FILE, sum: 'b'.repeat(64) }, () => {}), /checksum/);
    for (url of ['https://github.com.example.org/x', 'http://github.com/x']) await assert.rejects(download({ repo: 'a/b', tag: 'v3.2.0', file: FILE, sum }, () => {}), /GitHub/);
});
