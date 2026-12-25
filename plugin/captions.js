// Turns subtitles into captions: cleans the text, wraps it, closes gaps and times each word.
// Nothing in here knows about Resolve or the window, so test/captions.test.js can run it alone.
// Times are timeline frames. A caption runs from its `from` up to, but not including, its `to`.

// Signs in front of a digit stay, because $3.50, 10:30 and -5 would turn into other numbers.
const PUNCTUATION = [
    { name: 'Periods', sign: '.', pattern: /\.(?!\d)/g },
    { name: 'Commas', sign: ',', pattern: /,(?!\d)/g },
    { name: 'Question marks', sign: '?', pattern: /\?/g },
    { name: 'Exclamation marks', sign: '!', pattern: /!/g },
    { name: 'Quotes', sign: '"', pattern: /["“”„]/g },
    { name: 'Colons', sign: ':', pattern: /:(?!\d)/g },
    { name: 'Semicolons', sign: ';', pattern: /;/g },
    // Between letters it leaves a space: well-known, COVID-19.
    { name: 'Dashes', sign: '-', pattern: /[-–—](?!\d)|(?<=\p{L})[-–—]/gu, leaves: ' ' },
];

const CASES = {
    lower: (text) => text.toLowerCase(),
    upper: (text) => text.toUpperCase(),
    // The first letter of each word and of each part after a hyphen, but not after an apostrophe or a digit: Don't, Well-Known, 3rd.
    words: (text) => text.toLowerCase().replace(/(?<![\p{L}\p{M}\p{N}'’])\p{L}/gu, (letter) => letter.toUpperCase()),
};

const graphemes = new Intl.Segmenter();
// Splitting is slow, and plain English letters are always one character each.
const lengthOf = (text) => (/^[ -~\n]*$/.test(text) ? text.length : [...graphemes.segment(text)].length);

function cleanWords(text, { removed, letterCase }) {
    text = text.replace(/\{\\[^}]*\}/g, ''); // placing codes from some subtitle files, such as {\an8}
    for (const { name, pattern, leaves = '' } of PUNCTUATION) {
        if (removed.includes(name)) text = text.replace(pattern, leaves);
    }
    return (CASES[letterCase]?.(text) ?? text).split(/\s+/).filter(Boolean);
}

// The fewest lines that keep to the limit, then the most even ones. A word over the limit gets its own line.
function wrap(words, limit) {
    const lengths = words.map(lengthOf);
    // best[i] is the best way to set the words from i on.
    const best = Array(words.length + 1);
    best[words.length] = { lines: 0, unevenness: 0 };
    for (let first = words.length - 1; first >= 0; first--) {
        let width = -1;
        for (let next = first + 1; next <= words.length; next++) {
            width += lengths[next - 1] + 1;
            if (width > limit && next > first + 1) break;
            const lines = best[next].lines + 1;
            const unevenness = best[next].unevenness + width * width;
            const now = best[first];
            // On a tie the later one wins, which puts the longer line on top.
            if (!now || lines < now.lines || (lines === now.lines && unevenness <= now.unevenness)) best[first] = { lines, unevenness, next };
        }
    }
    const lines = [];
    for (let i = 0; i < words.length; i = best[i].next) lines.push(words.slice(i, best[i].next));
    return lines;
}

const bare = (word) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

const middle = ({ from, to }) => (from + to) / 2;

// A heard word can be two words in the caption, once its dash is gone.
function splitHeard(word, settings) {
    if (!/[-–—]/.test(word.text)) return word;
    const parts = cleanWords(word.text, settings);
    return parts.map((text, i) => ({ text, from: Math.round(word.from + (word.to - word.from) * i / parts.length) }));
}

// When each word starts. Heard times count only when Resolve heard about the same words.
function timeWords(words, subtitle, inside) {
    const same = words.filter((word, i) => inside[i] && bare(word) === bare(inside[i].text)).length;
    if (inside.length === words.length && same * 2 >= words.length) return { starts: inside.map(({ from }) => from), estimated: false };

    const shares = words.map((word) => lengthOf(word) + 1);
    const total = shares.reduce((sum, share) => sum + share, 0);
    let before = 0;
    const starts = shares.map((share) => {
        const start = subtitle.from + (subtitle.to - subtitle.from) * before / total;
        before += share;
        return Math.round(start);
    });
    return { starts, estimated: true };
}

function closeGaps(captions, gaps, maxFill) {
    captions.sort((a, b) => a.from - b.from);
    captions.slice(1).forEach((next, i) => {
        const caption = captions[i];
        const gap = next.from - caption.to;
        if (gap < 0 || gaps === 'all' || (gaps === 'short' && gap <= maxFill)) caption.to = next.from;
    });
    // Two subtitles that start together leave the first with no time at all.
    return captions.filter(({ from, to }) => to > from);
}

// subtitles: [{ text, from, to }], range: { from, to } or null, heard: [{ text, from, to }]
function makeCaptions({ subtitles, range = null, heard = [] }, settings) {
    const captions = [];
    // Both in order, so finding a subtitle's words doesn't go through all of them each time.
    const spoken = heard.map((word, order) => ({ ...word, order })).sort((a, b) => middle(a) - middle(b));
    let first = 0;
    for (const subtitle of subtitles.toSorted((a, b) => a.from - b.from)) {
        while (first < spoken.length && middle(spoken[first]) < subtitle.from) first++;
        let after = first;
        while (after < spoken.length && middle(spoken[after]) < subtitle.to) after++;
        const from = Math.max(subtitle.from, range?.from ?? -Infinity);
        const to = Math.min(subtitle.to, range?.to ?? Infinity);
        const words = cleanWords(subtitle.text, settings);
        if (to <= from || !words.length) continue;
        const inside = spoken.slice(first, after).sort((a, b) => a.order - b.order).flatMap((word) => splitHeard(word, settings));
        captions.push({ from, to, lines: wrap(words, settings.limit), ...timeWords(words, subtitle, inside) });
    }
    const placed = closeGaps(captions, settings.gaps, settings.maxFill);
    for (const caption of placed) {
        // A word said before In, or out of order, still gets a turn inside its caption.
        let earliest = caption.from;
        caption.starts = caption.starts.map((start) => {
            earliest = Math.min(Math.max(start, earliest), caption.to - 1);
            return earliest;
        });
    }
    return placed;
}

// What engine.lua needs of a caption: its text, and which letters light up when, as parts of the whole text.
function forResolve({ from, to, lines, starts }) {
    const text = lines.map((line) => line.join(' ')).join('\n');
    const total = lengthOf(text);
    let at = 0;
    const words = lines.flat().map((word, i) => {
        const first = at;
        at += lengthOf(word) + 1; // the space or line break after it
        // Text+ drops a letter when Start is even slightly past its edge, so this rounds down.
        return { from: starts[i], first: Math.floor(first / total * 1e6) / 1e6, last: Math.min(1, Math.ceil((at - 1) / total * 1e6) / 1e6) };
    });
    return { from, to, text, words };
}

if (typeof module === 'object') module.exports = { PUNCTUATION, makeCaptions, wrap, forResolve };
