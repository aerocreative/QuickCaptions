// Everything the window may ask of main.js.
const { contextBridge, ipcRenderer } = require('electron/renderer');

const ask = (name) => (value) => ipcRenderer.invoke(name, value);

contextBridge.exposeInMainWorld('quick', {
    load: ask('load'),
    read: ask('read'),
    keepSettings: ask('keep-settings'),
    keepPresets: ask('keep-presets'),
    saveLook: ask('save-look'),
    height: ask('height'),
    subtitle: ask('subtitle'),
    listen: ask('listen'),
    generate: ask('generate'),
    onProgress: (show) => ipcRenderer.removeAllListeners('progress').on('progress', (_, amount) => show(amount)),
});
