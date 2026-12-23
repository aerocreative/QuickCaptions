// Reads a Shotcut project (.mlt) and writes a copy of it with the captions on a new track on top.
// Everything else in the project stays letter for letter the same. Frames count from 0.
const { readSrt } = require('./srt.js');

const NAMES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' };
const decode = (text) => text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, code, name) => (hex || code ? String.fromCodePoint(hex ? parseInt(hex, 16) : Number(code)) : NAMES[name] ?? all));
// Leaves out what XML can't hold at all, besides writing the rest safely.
const encode = (text) => String(text).replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').replace(/[&<>"\n]/g, (sign) => `&#${sign.charCodeAt(0)};`);

const attribute = (tag, name) => decode(tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? '');
const property = (body, name) => decode(body.match(new RegExp(`<property name="${name}">([^<]*)</property>`))?.[1] ?? '');
const TRACK = 'QuickCaptions';

// The timeline is the tractor that the project names as its producer. It's the last one in the file.
function timelineOf(xml) {
    const id = attribute(xml.match(/<mlt\b[^>]*>/)?.[0] ?? '', 'producer');
    const start = [...xml.matchAll(/<tractor\b[^>]*>/g)].findLast(([tag]) => attribute(tag, 'id') === id)?.index;
    const end = start === undefined ? -1 : xml.indexOf('</tractor>', start);
    if (end < 0 || !/<property name="shotcut">/.test(xml.slice(start, end))) return null;
    return { start, end, body: xml.slice(start, end) };
}

const filtersIn = (body, service) => [...body.matchAll(/<filter\b[^>]*>.*?<\/filter>/gs)].filter(([filter]) => property(filter, 'mlt_service') === service);

function readProject(xml) {
    const profile = xml.match(/<profile\b[^>]*>/)?.[0];
    const timeline = timelineOf(xml);
    if (!profile || !timeline) return null;
    const get = (name) => Number(attribute(profile, name));
    const rate = [get('frame_rate_num'), get('frame_rate_den')];
    if (!(rate[0] > 0 && rate[1] > 0 && get('width') > 0 && get('height') > 0)) return null;
    const tracks = filtersIn(timeline.body, 'subtitle_feed').map(([filter]) => ({
        name: property(filter, 'feed') || 'Subtitles', on: true, subtitles: readSrt(property(filter, 'text'), rate),
    }));
    return { width: get('width'), height: get('height'), rate, tracks };
}

const write = (properties) => Object.entries(properties).map(([name, value]) => `<property name="${encode(name)}">${encode(value)}</property>`).join('');

// "0=x y w h 1;3=..." for growing around the caption's own middle.
function scaleRect(scale, { width, height, across, up }) {
    const middle = [across * width, (1 - up) * height];
    return scale.map(([frame, size]) => {
        const box = [middle[0] * (1 - size), middle[1] * (1 - size), width * size, height * size].map((value) => Math.round(value * 1000) / 1000);
        return `${Math.round(frame)}=${box.join(' ')} 1`;
    }).join(';');
}

// The points of a movement between two frames, counted from the first of them.
function between(keys, first, last) {
    const at = (frame) => {
        const next = keys.findIndex(([time]) => time > frame);
        if (next <= 0) return keys.at(next)[1];
        const [[before, from], [after, to]] = keys.slice(next - 1, next + 1);
        return from + (to - from) * (frame - before) / (after - before);
    };
    return [[0, at(first)], ...keys.filter(([time]) => time > first && time < last).map(([time, value]) => [time - first, value]), [last - first, at(last)]];
}

const color = (hex, alpha = 1) => `#${Math.round(alpha * 255).toString(16).padStart(2, '0')}${hex.slice(1)}`;

const seeThrough = (hex, alpha) => `rgba(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(',')},${alpha})`;

// Shotcut's own text filters. `em` is the size of the letters in pixels and `line` how far lines are apart.
function textFilters(caption, { style, em, line, scene }, part) {
    const { width, height, across, up, highlight } = scene;
    const base = {
        geometry: `${Math.round((across - 0.5) * width)} ${Math.round((0.5 - up) * height)} ${width} ${height} 1`,
        halign: 'center', valign: 'middle',
    };
    let filter;
    if (highlight) {
        // Only rich text can have a color of its own for one word. It has no outline, and always starts at the top
        // of its area, so the area gets the height of the text.
        const tall = Math.round(caption.text.split('\n').length * line);
        base.geometry = `${Math.round((across - 0.5) * width)} ${Math.round((1 - up) * height - tall / 2)} ${width} ${tall} 1`;
        const said = caption.words.findLastIndex(({ from }) => from <= part.from);
        let word = 0;
        const words = caption.text.split(/([ \n])/).map((piece) => {
            if (piece === '\n') { word++; return '<br>'; }
            if (piece === ' ') { word++; return ' '; }
            return word === said ? `<span style="color:${highlight}">${encode(piece)}</span>` : encode(piece);
        });
        const css = `font-family:'${style.font}'; font-size:${Math.round(em)}px; font-weight:${style.weight}; font-style:${style.italic ? 'italic' : 'normal'}; color:${style.fill}`;
        const box = style.box ? `background-color:${seeThrough(style.box.color, style.box.alpha)}` : '';
        filter = {
            mlt_service: 'qtext', 'shotcut:filter': 'richText', argument: '', ...base,
            html: `<!DOCTYPE HTML><html><body><p align="center" style="margin:0; ${css}"><span style="${box}">${words.join('')}</span></p></body></html>`,
            bgcolour: '#00000000', 'overflow-y': 1,
        };
    } else {
        const typed = caption.motion.typed;
        filter = {
            mlt_service: typed ? 'qtext' : 'dynamictext', 'shotcut:filter': typed ? 'typewriter' : 'dynamicText', argument: caption.text, ...base,
            family: style.font, size: Math.round(em), weight: style.weight, style: style.italic ? 'italic' : 'normal',
            fgcolour: color(style.fill), bgcolour: style.box ? color(style.box.color, style.box.alpha) : '#00000000', pad: style.box ? Math.round(em * 0.16) : 0,
            olcolour: style.outline ? color(style.outline.color) : '#00000000', outline: style.outline ? Math.max(1, Math.round(style.outline.thickness * style.size * width)) : 0,
        };
        if (typed) {
            const letters = caption.text.length;
            Object.assign(filter, {
                typewriter: 1, 'typewriter.step_length': Math.max(1, Math.round(typed.at(-1)[0] / letters)), 'typewriter.macro_type': 1,
                'typewriter.step_sigma': 0, 'typewriter.cursor': 0,
            });
        }
    }
    const made = [filter];
    if (caption.motion.scale) {
        made.push({
            mlt_service: 'affine', 'shotcut:filter': 'affineSizePosition', background: 'color:#00000000', 'transition.fill': 1, 'transition.distort': 0,
            'transition.rect': scaleRect(between(caption.motion.scale, part.from - caption.from, part.to - caption.from - 1), scene),
            'transition.valign': 'middle', 'transition.halign': 'center', 'transition.threads': 0,
        });
    }
    return made;
}

// A highlighted caption becomes one clip for each word that lights up.
function partsOf(caption, highlight) {
    if (!highlight) return [{ from: caption.from, to: caption.to }];
    const cuts = [...new Set([caption.from, ...caption.words.map(({ from }) => from), caption.to])].filter((cut) => cut >= caption.from && cut <= caption.to).sort((a, b) => a - b);
    return cuts.slice(1).map((to, i) => ({ from: cuts[i], to }));
}

// plan: { captions, file } for a video, where each caption has `at`, its first frame in there,
// or { captions, text: { style, em, scene } } for Shotcut's own text.
function addCaptions(xml, { captions, file, frames, text }) {
    const timeline = timelineOf(xml);
    const used = new Set([...xml.matchAll(/\sid="([^"]*)"/g)].map(([, id]) => id));
    let count = 0;
    const newId = (kind) => {
        let id;
        do id = `quickcaptions_${kind}${count++}`; while (used.has(id));
        return id;
    };
    const producers = [];
    const entries = [];
    let end = 0;
    const put = (id, from, to, first) => {
        if (from > end) entries.push(`<blank length="${from - end}"/>`);
        entries.push(`<entry producer="${id}" in="${first}" out="${first + to - from - 1}"/>`);
        end = to;
    };
    if (file) {
        const id = newId('video');
        producers.push(`<producer id="${id}" in="0" out="${frames - 1}">${write({
            length: frames, eof: 'pause', resource: file, mlt_service: 'avformat-novalidate', seekable: 1, audio_index: -1, video_index: 0,
            'shotcut:skipConvert': 1, 'shotcut:caption': TRACK,
        })}</producer>`);
        for (const { from, to, at } of captions) put(id, from, to, at);
    } else {
        for (const caption of captions) {
            for (const part of partsOf(caption, text.scene.highlight)) {
                const id = newId('text');
                const last = part.to - part.from - 1;
                const filters = textFilters(caption, text, part).map((filter) => `<filter in="0" out="${last}">${write(filter)}</filter>`);
                producers.push(`<producer id="${id}" in="0" out="${last}">${write({
                    length: last + 1, eof: 'pause', resource: '#00000000', mlt_service: 'color', mlt_image_format: 'rgba', 'shotcut:caption': caption.text.replace(/\n/g, ' '),
                })}${filters.join('')}</producer>`);
                put(id, part.from, part.to, 0);
            }
        }
    }
    const track = newId('track');
    producers.push(`<playlist id="${track}">${write({ 'shotcut:video': 1, 'shotcut:name': TRACK })}${entries.join('')}</playlist>`);

    // Track 0 is the black background. The new track goes last, which is on top.
    let { body } = timeline;
    const tracks = [...body.matchAll(/<track\b[^>]*\/>/g)];
    const playlist = (id) => xml.match(new RegExp(`<playlist id="${id.replace(/[^\w-]/g, '\\$&')}"[^>]*>.*?</playlist>`, 's'))?.[0] ?? '';
    const videos = tracks.map(([tag], i) => ({ i, tag, head: playlist(attribute(tag, 'producer')) })).filter(({ head }) => property(head, 'shotcut:video') === '1');
    // Captions made before are hidden, so the two don't show together. So are subtitles that a filter draws.
    for (const { tag, head } of videos) {
        if (property(head, 'shotcut:name') !== TRACK) continue;
        const hide = attribute(tag, 'hide');
        const hidden = hide === 'audio' || hide === 'both' ? 'both' : 'video';
        body = body.replace(tag, hide ? tag.replace(/\shide="[^"]*"/, ` hide="${hidden}"`) : tag.replace('/>', ` hide="${hidden}"/>`));
    }
    for (const [filter] of filtersIn(body, 'subtitle')) {
        const shown = filter.replace(/<property name="disable">[^<]*<\/property>/, '');
        body = body.replace(filter, () => shown.replace('</filter>', '<property name="disable">1</property></filter>'));
    }
    const last = [...body.matchAll(/<track\b[^>]*\/>/g)].at(-1);
    const after = last.index + last[0].length;
    body = `${body.slice(0, after)}<track producer="${track}"/>${body.slice(after)}`;
    // How Shotcut itself joins a new video track to the ones below it.
    const below = videos.at(-1)?.i ?? 0;
    const blend = xml.match(/<property name="mlt_service">(qtblend|frei0r\.cairoblend)<\/property>/)?.[1] ?? 'qtblend';
    const join = (a, properties) => `<transition id="${newId('transition')}">${write({ a_track: a, b_track: tracks.length, ...properties })}</transition>`;
    body += join(0, { mlt_service: 'mix', always_active: 1, sum: 1 }) + join(below, { mlt_service: blend, threads: 0, disable: videos.length ? 0 : 1 });
    return `${xml.slice(0, timeline.start)}${producers.join('\n  ')}\n  ${body}${xml.slice(timeline.end)}`;
}

module.exports = { readProject, addCaptions };
