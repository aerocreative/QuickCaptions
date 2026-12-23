// Draws a caption in its look. The window uses this for its examples.

// Looks and app screens are measured on a frame of this size.
const SCREEN = { width: 1080, height: 1920 };
const PLAIN = {
    font: 'Open Sans', weight: 600, italic: false, size: 0.09, lineSpacing: 1,
    fill: 'rgb(255 255 255 / 1)', outline: null, box: null, shadow: null,
};

function element(tag, properties = {}, children = []) {
    const made = Object.assign(document.createElement(tag), properties);
    made.append(...children);
    return made;
}

const lineRatios = new Map();

// How tall a line is in a font, for a letter size of 1.
function lineRatio(style) {
    const key = `${style.italic ? 'italic' : 'normal'} ${style.weight} 100px "${style.font}", "Segoe UI", sans-serif`;
    if (!lineRatios.has(key)) {
        const probe = element('span', { textContent: 'x' });
        probe.style.cssText = 'position: absolute; visibility: hidden; line-height: normal';
        probe.style.font = key;
        document.body.append(probe);
        lineRatios.set(key, probe.getBoundingClientRect().height / 100);
        probe.remove();
    }
    return lineRatios.get(key);
}

// Two copies of the same text: see .behind and .front in window.css.
function layers(makeText) {
    return ['behind', 'front'].map((className) => element('span', { className, ariaHidden: className === 'behind' ? 'true' : null }, [
        element('span', { className: 'lines' }, makeText(className === 'front')),
    ]));
}

// `width` is the width of the drawn video frame. Without it the letters keep a fixed size.
// A look read from Resolve has a Text+ size. A known template has measured pixels instead, on a frame 1080 wide.
function dress(node, style, width) {
    const ratio = lineRatio(style);
    // One line of Text+ is 0.8 x Size x the frame's width tall, whatever the font.
    const em = style.em ?? 0.8 * style.size * SCREEN.width / ratio;
    const inEm = (pixels) => `${pixels / em}em`;
    // The outline is drawn on both sides of the letter's edge, and the letter covers the inner half.
    // Text+ adds half of Thickness x Size x the frame's width on each side.
    const outline = style.outline && (style.outline.pixels ? inEm(2 * style.outline.pixels) : inEm(style.outline.thickness * style.size * SCREEN.width));
    const { shadow, side, box } = style;
    // Text+ moves the shadow by parts of Size x the frame's width. A known template has it in letter sizes.
    const unit = style.em ? 1 : style.size * SCREEN.width / em;
    const shadows = side ? Array.from({ length: 14 }, (_, i) => `${inEm(side.x * (i + 1) / 14)} ${inEm(side.y * (i + 1) / 14)} ${side.color}`)
        : shadow ? [`${shadow.x * unit}em ${-shadow.y * unit}em ${shadow.blur ?? 0}em ${shadow.color}`] : [];
    const [behind, front] = node.children;
    Object.assign(node.style, {
        fontFamily: `"${style.font}", "Segoe UI", sans-serif`,
        fontWeight: style.weight,
        fontStyle: style.italic ? 'italic' : 'normal',
        fontSize: `${width ? em * width / SCREEN.width : 28}px`,
        lineHeight: width ? style.line / style.em || ratio * style.lineSpacing : '',
    });
    front.style.color = style.fill;
    Object.assign(behind.style, {
        color: outline ? style.outline.color : 'transparent',
        webkitTextStroke: outline ? `${outline} ${style.outline.color}` : '',
        textShadow: shadows.join(', '),
        // On the whole layer, so boxes that overlap don't get darker there.
        opacity: box?.alpha ?? 1,
    });
    node.style.setProperty('--box', box?.color ?? 'transparent');
    node.style.setProperty('--round', box?.corner ? inEm(box.corner) : `${(box?.round ?? 0) / 2}em`);
    node.style.setProperty('--pad', box?.pad ? box.pad.map(inEm).join(' ') : '.08em .16em');
}
