// Draws captions one frame at a time, for main.js to photograph. It uses the same drawing code as the window.
const stage = document.getElementById('stage');
const letterCutter = new Intl.Segmenter();
let scene; // what stays the same for every caption
let drawn; // the caption that's on the page
let looks; // the different pictures it needs

async function setScene(given) {
    scene = given;
    const { style, width, height, across, up } = scene;
    stage.replaceChildren(...layers(() => []));
    // Asking for a font by name is what makes the page load it.
    await document.fonts.load(`${style.italic ? 'italic' : 'normal'} ${style.weight} 100px "${style.font}"`);
    lineRatios.clear();
    dress(stage, style, width);
    stage.style.left = `${across * width}px`;
    stage.style.top = `${(1 - up) * height}px`;
}

// Puts a caption on the page. Returns how many different pictures it needs, and which one stays for how many frames.
function setCaption({ from, to, text, words, motion }) {
    const letters = [];
    const single = motion.typed || motion.letters; // letters that move on their own need elements of their own
    let word = 0;
    const cut = [...letterCutter.segment(text)].map(({ segment }) => {
        const letter = { segment, word };
        if (/\s/.test(segment)) word++;
        return letter;
    });
    const parts = single ? cut.map((letter) => [letter]) : Object.values(Object.groupBy(cut, (letter) => letter.word));
    const copies = layers(() => parts.map((part) => element('span', { className: 'letter', textContent: part.map(({ segment }) => segment).join('') })));
    stage.replaceChildren(...copies);
    dress(stage, scene.style, scene.width);
    const [behind, front] = copies.map((copy) => [...copy.firstElementChild.children]);
    parts.forEach((part, i) => letters.push({ word: part[0].word, behind: behind[i], front: front[i] }));

    drawn = { letters };
    looks = [];
    const known = new Map(); // a color that goes round comes back to the same pictures
    const order = [];
    for (let frame = 0; frame < to - from; frame++) {
        const lit = scene.highlight ? words.findLastIndex((said) => said.from <= from + frame) : -1;
        const { scale, color, letter } = motionAt(motion, frame, cut.length);
        const look = { scale, color, lit, own: single ? letters.map((_, i) => letter(i)) : null };
        const key = JSON.stringify(look, (_, value) => (typeof value === 'number' ? Math.round(value * 1e4) / 1e4 : value));
        if (!known.has(key)) known.set(key, looks.push(look) - 1);
        const which = known.get(key);
        if (order.at(-1)?.[0] === which) order.at(-1)[1]++;
        else order.push([which, 1]);
    }
    return { count: looks.length, order };
}

function setLook(which) {
    const { scale, color, lit, own } = looks[which];
    stage.style.scale = scale;
    stage.style.visibility = scale > 0 ? 'visible' : 'hidden';
    drawn.letters.forEach(({ word, behind, front }, i) => {
        front.style.color = word === lit ? scene.highlight : color ?? '';
        if (!own) return;
        for (const span of [behind, front]) {
            span.style.opacity = own[i].opacity;
            // The rise is a part of the frame's width, as in Resolve.
            span.style.top = `${-own[i].rise * scene.width}px`;
        }
    });
}
