// Turns captions into one see-through video. The captions stand in it one after another, without the gaps.
const { BrowserWindow } = require('electron');
const os = require('node:os');
const path = require('node:path');
const { openMov } = require('./mov.js');

// Several pages draw at the same time, each its own caption. Half of the processor stays free for the editor.
const PAGES = Math.min(4, Math.max(1, Math.floor(os.availableParallelism() / 2)));

// Returns a function that draws one caption. It hands over each different picture, and returns
// [picture, how many frames it stays] for the whole caption.
async function openStage(window, scene) {
    const page = window.webContents;
    page.on('will-navigate', (event) => event.preventDefault());
    page.setWindowOpenHandler(() => ({ action: 'deny' }));
    await window.loadFile(path.join(__dirname, 'stage.html'));
    page.setFrameRate(240); // every picture waits for the page's next frame
    page.debugger.attach();
    const tell = (command, options) => page.debugger.sendCommand(command, options);
    const run = (name, value) => page.executeJavaScript(`${name}(${JSON.stringify(value)})`);
    const { width, height } = scene;
    // The size of the video, whatever the size and scale of the screen.
    await tell('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await tell('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    await run('setScene', scene);
    return async (caption, take) => {
        const { count, order } = await run('setCaption', caption);
        const pictures = [];
        for (let look = 0; look < count; look++) {
            await run('setLook', look);
            const { data } = await tell('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
            pictures.push(take(Buffer.from(data, 'base64')));
        }
        return order.map(([look, times]) => [pictures[look], times]);
    };
}

// scene: { style, width, height, across, up, highlight }, rate: [30000, 1001]
// Returns the first frame of each caption in the video. stop() is asked before every picture.
async function film(file, { scene, rate, captions }, onProgress, stop = () => false) {
    const windows = [];
    const video = openMov(file, { width: scene.width, height: scene.height, rate });
    let ended = false; // the other pages may still be busy with a picture when one of them fails
    const take = (png) => {
        if (ended || stop()) throw new Error('cancelled');
        return video.add(png);
    };
    try {
        const filmed = Array(captions.length);
        let next = 0;
        let done = 0;
        await Promise.all(Array.from({ length: Math.min(PAGES, captions.length) }, async () => {
            const window = new BrowserWindow({ show: false, webPreferences: { offscreen: true, backgroundThrottling: false } });
            windows.push(window);
            const draw = await openStage(window, scene);
            while (next < captions.length) {
                const i = next++;
                filmed[i] = await draw(captions[i], take);
                onProgress(++done);
            }
        }));
        video.finish(filmed.flat());
        let frame = 0;
        return captions.map(({ from, to }) => {
            const start = frame;
            frame += to - from;
            return start;
        });
    } catch (error) {
        ended = true;
        video.cancel();
        throw error;
    } finally {
        for (const window of windows) window.destroy();
    }
}

module.exports = { film };
