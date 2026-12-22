// How the eight templates that came with Snap Captions 1.6.06 look, so the window can draw them before they're used.
// Measured on frames rendered by Resolve, in pixels on a frame 1080 wide. `em` is the letter size and `line`
// the distance between two lines. Any other template is remembered the first time captions are made with it.

const WHITE = 'rgb(255 255 255)';
const BLACK = 'rgb(0 0 0)';
const drawn = (font, weight, em, line, more) => ({ font, weight, em, line, italic: false, fill: WHITE, outline: null, box: null, shadow: null, ...more });
const outlined = (pixels) => ({ outline: { color: BLACK, pixels } });

const KNOWN_TEMPLATES = {
    'Zoom In Text': drawn('Open Sans', 600, 77, 143, outlined(6.5)),
    'Snap Bold': drawn('Bangers', 400, 90, 80, outlined(6)),
    'Snap Bold V02': drawn('Bangers', 400, 112, 100, { ...outlined(8), side: { color: 'rgb(12 12 12)', x: -28, y: 17 } }),
    'Snap Tok': drawn('Montserrat', 700, 76, 125, outlined(6)),
    'Snap Tok With Background': drawn('Montserrat', 600, 74, 81, { fill: BLACK, box: { color: WHITE, alpha: 1, pad: [21, 19, 19, 26], corner: 10 } }),
    'Pop Up V01': drawn('Open Sans', 700, 78, 93, { fill: 'rgb(251 216 66)', shadow: { color: BLACK, x: 8 / 78, y: -1 / 78, blur: 0.06 } }),
    'Pop Up V02': drawn('Hind', 700, 86, 190, outlined(9)),
    'YT Captions': drawn('Roboto', 400, 79, 81, { box: { color: BLACK, alpha: 0.5, pad: [35, 20, 37, 26], corner: 0 } }),
};
