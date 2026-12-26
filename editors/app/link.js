// Talks to the add-on inside Blender or Premiere by leaving files in a folder that only this user can open.
// There is no server and no network. One question at a time: ask.json goes in, answer.json comes back.
const fs = require('node:fs');
const path = require('node:path');

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

function openLink(findFolder) {
    let last = Date.now();
    let turn = Promise.resolve();

    async function put(name, data, { timeout, onProgress }) {
        const folder = findFolder();
        if (!folder || !fs.existsSync(folder)) return { problem: 'connect' };
        const id = ++last;
        const ask = path.join(folder, 'ask.json');
        const answer = path.join(folder, 'answer.json');
        fs.writeFileSync(`${ask}.new`, JSON.stringify({ ask: id, name, ...data }));
        fs.renameSync(`${ask}.new`, ask);
        for (let heard = Date.now(); Date.now() - heard < timeout;) {
            await wait(60);
            let said;
            try {
                said = JSON.parse(fs.readFileSync(answer, 'utf8'));
            } catch {
                continue; // not there yet, or being written
            }
            const { ask: about, ...rest } = said;
            if (about !== id) continue;
            if (rest.progress === undefined) return rest;
            onProgress?.(rest.progress);
            heard = Date.now();
        }
        // When the editor took the question, it may still be working on it.
        const taken = !fs.existsSync(ask);
        fs.rmSync(ask, { force: true });
        return { problem: 'connect', taken };
    }

    return (name, data = {}, options = {}) => {
        const next = turn.then(() => put(name, data, { timeout: 8000, ...options }));
        turn = next.catch(() => {});
        return next;
    };
}

module.exports = { openLink };
