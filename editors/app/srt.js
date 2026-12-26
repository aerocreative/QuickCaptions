// Reads and writes subtitle files (.srt). Times become frames of the timeline.
// `rate` is [frames, seconds], such as [30000, 1001].
const TIME = /(\d+):(\d\d?):(\d\d?)[,.](\d{1,3})/;
const toMs = (time) => {
    const [, h, m, s, ms] = time.match(TIME);
    return ((h * 60 + Number(m)) * 60 + Number(s)) * 1000 + Number(ms.padEnd(3, '0'));
};
const pad = (number, digits = 2) => String(number).padStart(digits, '0');
const toTime = (ms) => `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;

const msToFrame = (ms, [frames, seconds]) => Math.round(ms * frames / seconds / 1000);
const frameToMs = (frame, [frames, seconds]) => Math.round(frame * seconds * 1000 / frames);

// Subtitle files don't say how their letters are stored. Older ones are often not UTF-8.
function decodeSrt(bytes) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
        return new TextDecoder('windows-1252').decode(bytes);
    }
}

// `start` is the timeline's first frame. Anything that isn't a subtitle is skipped.
function readSrt(text, rate, start = 0) {
    const subtitles = [];
    for (const block of text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n(?=(?:\d+\n)?\d+:\d\d?:\d\d?[,.]\d{1,3} *-->)/)) {
        const lines = block.split('\n');
        const at = lines.findIndex((line) => line.includes('-->') && TIME.test(line.split('-->')[0]) && TIME.test(line.split('-->')[1]));
        if (at < 0) continue;
        const [from, to] = lines[at].split('-->').map((time) => start + msToFrame(toMs(time), rate));
        const said = lines.slice(at + 1).join('\n').replace(/<\/?[a-z][^<>]*>|\{\\[^{}]*\}/gi, '').trim();
        if (said && to > from) subtitles.push({ text: said, from, to });
    }
    return subtitles.sort((a, b) => a.from - b.from);
}

function writeSrt(captions, rate, start = 0) {
    return captions.map(({ text, from, to }, i) => `${i + 1}\n${toTime(frameToMs(from - start, rate))} --> ${toTime(frameToMs(to - start, rate))}\n${text}\n`).join('\n');
}

module.exports = { decodeSrt, readSrt, writeSrt };
