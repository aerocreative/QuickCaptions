// Everything the window may ask of main.js. The first part has the same names as in the Resolve version.
const { contextBridge, ipcRenderer } = require('electron/renderer');

const ask = (name) => (value) => ipcRenderer.invoke(name, value);

contextBridge.exposeInMainWorld('quick', {
    load: ask('load'),
    read: ask('read'),
    keepSettings: ask('keep-settings'),
    keepPresets: ask('keep-presets'),
    saveLook: ask('save-look'),
    subtitle: ask('subtitle'),
    listen: ask('listen'),
    generate: ask('generate'),
    onProgress: (show) => ipcRenderer.removeAllListeners('progress').on('progress', (_, amount) => show(amount)),

    editor: process.argv.find((arg) => arg.startsWith('--editor=')).slice('--editor='.length),
    removeLook: ask('remove-look'),
    openProject: ask('open-project'),
    openSrt: ask('open-srt'),
    addOn: ask('add-on'),
    cancel: ask('cancel'),
    openMade: ask('open-made'),
    onReopened: (reread) => ipcRenderer.on('reopened', () => reread()),
});
