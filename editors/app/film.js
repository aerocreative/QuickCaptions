// Turns captions into one see-through video. The captions stand in it one after another, without the gaps.
const { BrowserWindow } = require('electron');
const path = require('node:path');
const { openMov } = require('./mov.js');

// scene: { style, width, height, across, up, highlight }, rate: [30000, 1001]
// Returns the first frame of each caption in the video.
async function film(file, { scene, rate, captions }, onProgress) {
    const window = new BrowserWindow({ show: false, webPreferences: { offscreen: true, backgroundThrottling: false } });
    const page = window.webContents;
    let video;
    try {
        page.on('will-navigate', (event) => event.preventDefault());
        page.setWindowOpenHandler(() => ({ action: 'deny' }));
        await window.loadFile(path.join(__dirname, 'stage.html'));
        page.debugger.attach();
        const tell = (command, options) => page.debugger.sendCommand(command, options);
        const run = (name, value) => page.executeJavaScript(`${name}(${JSON.stringify(value)})`);
        const { width, height } = scene;
        // The size of the video, whatever the size and scale of the screen.
        await tell('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        await tell('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
        await run('setScene', scene);
        video = openMov(file, { width, height, rate });
        const starts = [];
        let frame = 0;
        for (const [i, caption] of captions.entries()) {
            starts.push(frame);
            const times = await run('setCaption', caption);
            for (const [look, count] of times.entries()) {
                await run('setLook', look);
                const { data } = await tell('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
                video.add(Buffer.from(data, 'base64'), count);
                frame += count;
            }
            onProgress(i + 1);
        }
        video.finish();
        return starts;
    } catch (error) {
        video?.cancel();
        throw error;
    } finally {
        window.destroy();
    }
}

module.exports = { film };
