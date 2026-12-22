// How captions come on screen. Placeholder poses until the measured motion is in.
const ANIMATION_NAMES = ['None', 'Pop Up V01', 'Pop Up V02', 'Snap Bold V02', 'Snap Beast', 'Snap Beast (V)', 'Zoom In', 'Type Writer', 'Snikky Snake', 'Snap Disco'];

function motionAt() {
    return { scale: 1, opacity: 1 };
}

function keysFor() {
    return undefined;
}

if (typeof module === 'object') module.exports = { ANIMATION_NAMES, motionAt };
