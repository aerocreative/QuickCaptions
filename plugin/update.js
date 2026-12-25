// Looks on GitHub for a newer version when the window opens, and installs it if the person says yes.
// This is the only thing in QuickCaptions that uses the internet. It sends nothing about the person or their work.
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const GITHUB = ['github.com', 'api.github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com'];

async function get(url, { timeout, accept = '*/*' }) {
    const answer = await fetch(url, { headers: { 'User-Agent': 'QuickCaptions', Accept: accept }, signal: AbortSignal.timeout(timeout) });
    const { protocol, hostname } = new URL(answer.url);
    if (!answer.ok || protocol !== 'https:' || !GITHUB.includes(hostname)) throw new Error(`GitHub answered with ${answer.status}`);
    return answer;
}

const numbers = (version) => version.split('.').map(Number);
const isNewer = (a, b) => {
    const [ours, theirs] = [numbers(b), numbers(a)];
    const first = theirs.findIndex((part, i) => part !== ours[i]);
    return first >= 0 && theirs[first] > ours[first];
};

// The newest release of one product. The repository has several, each with tags of its own: v3.1.0, blender-v1.1.0.
// Only one with the installer and its checksum counts, because GitHub adds those a few minutes after publishing.
function newest(releases, { prefix, file, version }) {
    return releases.filter(({ draft, prerelease }) => !draft && !prerelease).flatMap(({ tag_name: tag, assets }) => {
        const number = tag.startsWith(prefix) ? tag.slice(prefix.length) : '';
        const [, sum] = assets.find(({ name }) => name === file)?.digest?.match(/^sha256:([0-9a-f]{64})$/) ?? [];
        return /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(number) && sum && isNewer(number, version) ? [{ version: number, tag, file, sum }] : [];
    }).reduce((best, found) => (!best || isNewer(found.version, best.version) ? found : best), null);
}

async function findUpdate(product) {
    const { repo } = product;
    const answer = await get(`https://api.github.com/repos/${repo}/releases?per_page=100`, { timeout: 10_000, accept: 'application/vnd.github+json' });
    const update = newest(await answer.json(), product);
    return update && { ...update, repo };
}

// Returns where the installer is. It's only written to disk once it matches the checksum.
async function download({ repo, tag, file, sum }, onProgress) {
    const answer = await get(`https://github.com/${repo}/releases/download/${tag}/${file}`, { timeout: 30 * 60_000 });
    const size = Number(answer.headers.get('content-length'));
    const parts = [];
    let got = 0;
    for await (const part of answer.body) {
        parts.push(part);
        got += part.length;
        if (size) onProgress(got / size);
    }
    const bytes = Buffer.concat(parts);
    if (createHash('sha256').update(bytes).digest('hex') !== sum) throw new Error('the download doesn\'t match its checksum');
    const saved = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'quickcaptions-')), file);
    fs.writeFileSync(saved, bytes, { flag: 'wx' });
    return saved;
}

// product: { name, repo, prefix, file, version }. Without a repo it never looks. busy() says if captions are being made. install(file) runs the installer.
async function offerUpdate(window, product, { busy, install }) {
    if (!product.repo) return;
    const { app, dialog, shell } = require('electron');
    const skipped = path.join(app.getPath('userData'), 'skipped-version.txt');
    let update;
    try {
        update = await findUpdate(product);
        if (!update || (fs.existsSync(skipped) && fs.readFileSync(skipped, 'utf8') === update.version)) return;
    } catch {
        return; // no internet, or GitHub is down: the next time is soon enough
    }
    if (window.isDestroyed()) return;
    const page = `https://github.com/${product.repo}/releases/tag/${update.tag}`;
    const windows = process.platform === 'win32';
    const { response } = await dialog.showMessageBox(window, {
        type: 'info', title: product.name, noLink: true, defaultId: 0, cancelId: 1,
        message: `${product.name} ${update.version} is out. You have ${product.version}.`,
        detail: windows ? 'QuickCaptions can download and install it now. Your looks, presets and settings stay.' : 'You can download it from GitHub. Your looks, presets and settings stay.',
        buttons: [windows ? 'Install' : 'Open download page', 'Not now', 'Skip this version'],
    });
    if (window.isDestroyed()) return;
    try {
        if (response === 2) fs.writeFileSync(skipped, update.version);
        if (response !== 0) return;
        if (!windows) return await shell.openExternal(page);
        const title = window.getTitle();
        const file = await download(update, (part) => {
            if (window.isDestroyed()) return;
            window.setProgressBar(part);
            window.setTitle(`Downloading ${update.version}, ${Math.round(part * 100)}%`);
        }).finally(() => {
            if (window.isDestroyed()) return;
            window.setProgressBar(-1);
            window.setTitle(title);
        });
        // Captions that are being made come first.
        while (busy()) await new Promise((wait) => setTimeout(wait, 500));
        if (window.isDestroyed()) return;
        window.hide();
        await install(file);
    } catch (error) {
        if (window.isDestroyed()) return;
        window.show();
        const { response: open } = await dialog.showMessageBox(window, {
            type: 'warning', title: product.name, noLink: true, defaultId: 0, cancelId: 1,
            message: `${product.name} ${update.version} wasn't installed.`,
            detail: `Reason: ${error.message}. You can still install it yourself from GitHub.`,
            buttons: ['Open download page', 'Close'],
        });
        if (open === 0) await shell.openExternal(page);
    }
}

module.exports = { newest, download, offerUpdate };
