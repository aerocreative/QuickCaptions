// Writes see-through video: a .mov where every frame is a PNG, which Premiere, Blender and Shotcut can all read.
// A caption stands still most of the time, so each different picture is stored once and the frame list points to
// it as often as it's shown. That keeps the file small without a frame rate that varies. The pictures can be in the
// file in any order.
const fs = require('node:fs');

const u16 = (...values) => { const made = Buffer.alloc(2 * values.length); values.forEach((value, i) => made.writeUInt16BE(value, 2 * i)); return made; };
// These two take a list, because an hour of frames is more than a function can have as arguments.
const u32s = (values) => { const made = Buffer.alloc(4 * values.length); values.forEach((value, i) => made.writeUInt32BE(value, 4 * i)); return made; };
const u64s = (values) => { const made = Buffer.alloc(8 * values.length); values.forEach((value, i) => made.writeBigUInt64BE(BigInt(value), 8 * i)); return made; };
const u32 = (...values) => u32s(values);
const text = (value) => Buffer.from(value, 'latin1');

function atom(name, ...parts) {
    const body = Buffer.concat(parts);
    return Buffer.concat([u32(body.length + 8), text(name), body]);
}
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

// frames: [{ at, size }], where each picture is in the file. rate: [30000, 1001] is 29.97 frames a second.
function index(frames, { width, height, rate: [scale, step] }) {
    const duration = frames.length * step;
    const media = atom('minf',
        atom('vmhd', u32(1), u16(0, 0, 0, 0)),
        atom('hdlr', u32(0), text('dhlralis'), u32(0, 0, 0), Buffer.from([0])),
        atom('dinf', atom('dref', u32(0, 1), atom('alis', u32(1)))),
        atom('stbl',
            atom('stsd', u32(0, 1), atom('png ',
                u32(0), u16(0, 1, 0, 0), text('aero'), u32(0, 0x200), u16(width, height), u32(0x480000, 0x480000, 0), u16(1),
                Buffer.from([3]), text('PNG'), Buffer.alloc(28), u16(32, 0xffff))), // 32 bits: color and see-through
            atom('stts', u32(0, 1, frames.length, step)),
            atom('stsc', u32(0, 1, 1, 1, 1)),
            atom('stsz', u32(0, 0, frames.length), u32s(frames.map(({ size }) => size))),
            atom('co64', u32(0, frames.length), u64s(frames.map(({ at }) => at)))));
    return atom('moov',
        atom('mvhd', u32(0, 0, 0, scale, duration, 0x10000), u16(0x100), Buffer.alloc(10), MATRIX, Buffer.alloc(24), u32(2)),
        atom('trak',
            atom('tkhd', u32(0xf, 0, 0, 1, 0, duration, 0, 0), u16(0, 0, 0, 0), MATRIX, u32(width * 0x10000, height * 0x10000)),
            atom('edts', atom('elst', u32(0, 1, duration, 0, 0x10000))),
            atom('mdia',
                atom('mdhd', u32(0, 0, 0, scale, duration), u16(0x7fff, 0)),
                atom('hdlr', u32(0), text('mhlrvide'), u32(0, 0, 0), Buffer.from([0])),
                media)));
}

// add(png) stores a picture. finish([[picture, times], ...]) makes it a video of those. cancel() removes it.
function openMov(file, format) {
    const out = fs.openSync(file, 'wx');
    const start = atom('ftyp', text('qt  '), u32(0x200), text('qt  '));
    // The size of the pictures together isn't known yet, so it's filled in at the end.
    fs.writeSync(out, Buffer.concat([start, u32(1), text('mdat'), u64s([0])]));
    let end = start.length + 16;
    return {
        add(png) {
            const picture = { at: end, size: png.length };
            fs.writeSync(out, png, 0, png.length, end);
            end += png.length;
            return picture;
        },
        finish(shown) {
            const frames = shown.flatMap(([picture, times]) => Array(times).fill(picture));
            fs.writeSync(out, index(frames, format), 0, null, end);
            fs.writeSync(out, u64s([end - start.length]), 0, 8, start.length + 8);
            fs.closeSync(out);
        },
        cancel() {
            fs.closeSync(out);
            fs.rmSync(file, { force: true });
        },
    };
}

module.exports = { openMov };
