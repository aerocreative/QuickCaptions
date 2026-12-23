// Cuts a transcript with a time for every word into subtitles, the way someone would say them.
const LONGEST = 36; // characters, about two lines
const PAUSE = 0.6; // seconds

// words: [{ text, from, to, type }] in frames. Premiere gives some punctuation marks as words of their own.
function cutWords(words, [frames, seconds]) {
    const heard = [];
    for (const { text, from, to, type } of words) {
        const said = text.trim();
        if (type === 'punctuation' && heard.length) heard.at(-1).text += said;
        else if (said) heard.push({ text: said, from, to: Math.max(to, from + 1) });
    }
    const subtitles = [];
    let before;
    for (const { text, from, to } of heard) {
        const now = subtitles.at(-1);
        const starts = !now || /[.!?…]["')\]]*$/.test(before.text) || from - before.to > PAUSE * frames / seconds || now.text.length + 1 + text.length > LONGEST;
        if (starts) subtitles.push({ text, from: Math.max(from, now?.to ?? from), to });
        else Object.assign(now, { text: `${now.text} ${text}`, to });
        before = { text, to };
    }
    return { heard, subtitles: subtitles.filter(({ from, to }) => to > from) };
}

module.exports = { cutWords };
