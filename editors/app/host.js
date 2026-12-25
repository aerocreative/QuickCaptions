// What the window says and does for Blender, Premiere and Shotcut. plugin/host.js is the same for Resolve.
const EDITORS = {
    blender: {
        name: 'Blender',
        connect: 'QuickCaptions can\'t reach Blender. Open it from Blender: in the Video Sequencer, press N, pick the QuickCaptions tab and click Open QuickCaptions.',
        empty: 'There are no words yet. Open a subtitle file (.srt), or add Text strips in Blender.',
        addOn: {
            button: 'Save the add-on to Downloads',
            update: 'Save the new add-on to Downloads',
            updated: 'The add-on in Blender was updated too.',
            next: 'Drag quickcaptions-blender.zip from Downloads into Blender\'s window and click OK.',
        },
        done: 'on a new channel at the top',
        text: 'Blender text',
        limits: 'You can edit these by hand in Blender. Its text can\'t color one word or move single letters, so word highlighting, Type Writer and Snikky Snake are left out.',
    },
    premiere: {
        name: 'Premiere',
        connect: 'QuickCaptions can\'t reach Premiere. Start Premiere and open a project. If that doesn\'t help, check that QuickCaptions is under Window > UXP Plugins.',
        empty: 'There are no words yet. In Premiere, transcribe your clips in the Text panel, or open a subtitle file (.srt) here.',
        addOn: {
            button: 'Add the panel to Premiere',
            update: 'Update the panel in Premiere',
            updated: 'The panel in Premiere was updated too. Restart Premiere to use the new one.',
            next: 'Creative Cloud asks if you want to install it. After that, restart Premiere and open Window > UXP Plugins > QuickCaptions.',
        },
        done: 'on a new video track at the top',
        text: 'Premiere text',
        limits: 'You can edit these by hand in Premiere. Plugins can\'t style or animate them, so only the words, lines and timing come from here. You drag them from the Project panel to the timeline and pick a style there.',
    },
    shotcut: {
        name: 'Shotcut',
        connect: 'QuickCaptions can\'t read that project.',
        empty: 'There are no words yet. In Shotcut, use Speech to Text in the Subtitles panel and save, or open a subtitle file (.srt) here.',
        done: 'on a new track in a copy of your project',
        text: 'Shotcut text',
        limits: 'You can edit these by hand in Shotcut. Its text can\'t move single letters or keep changing color, so Snikky Snake and Snap Disco are left out. Captions with highlighted words have no outline or shadow.',
    },
};
const EDITOR = EDITORS[quick.editor];

const HOST = {
    problems: {
        connect: EDITOR.connect,
        project: 'Save your project in Shotcut, then open it here.',
        unreadable: 'This doesn\'t look like a Shotcut project with a timeline. Add something to the timeline, save it and open it again.',
        timeline: quick.editor === 'premiere' ? 'Open a sequence in Premiere first.' : 'Open a project first.',
        changed: 'Another timeline is open now. Check the settings and try again.',
        'creative-cloud': 'Nothing on this computer opens the panel\'s file. Install Adobe Creative Cloud and try again.',
        srt: 'There are no subtitles in that file.',
        full: 'There\'s no room for another channel in Blender. Its limit is 128.',
        place: `${EDITOR.name} wouldn't put the captions on the timeline, so nothing was changed.`,
        speech: EDITOR.empty,
        cancelled: 'Cancelled. Nothing was changed.',
        shotcut: 'Shotcut didn\'t open. Start it and open the project from there.',
    },
    stopped: (detail) => `QuickCaptions stopped with an error: ${detail}`,
    plain: { name: 'Custom', style: () => settings.style },
    makesSubtitles: false,
    empty: EDITOR.empty,
    ready: (part) => `Ready to make captions for ${part ? 'the part between In and Out' : 'the whole timeline'}.`,
    timing: {
        before: quick.editor === 'premiere' ? 'Premiere\'s transcript says when each word is said.' : `${EDITOR.name} doesn't say when each word is said, so that's estimated from the length of the words.`,
        none: 'The timing of each word is estimated from the length of the words.',
        some: (estimated, all) => `Word timing is estimated in ${estimated} of ${all} captions.`,
    },
    again: 'Generate captions',
    made: (captions, number, fresh, answer) => {
        $('open-made').hidden = quick.editor !== 'shotcut';
        const are = `Done. ${captions} ${number === 1 ? 'is' : 'are'}`;
        if (settings.output === 'text' && quick.editor === 'premiere') return `${are} in the Project panel. Drag "${fileName(answer.file)}" to the timeline.`;
        return `${are} ${EDITOR.done}${quick.editor === 'shotcut' ? `: "${fileName(answer.file)}"` : ''}.`;
    },
    saveTitle: 'Save this look',
    look: (name) => ({ name, style: { ...lookFrom(settings.look).style, place: { across: 0.5, height: heightOf(settings.spot) } } }),
    job: (captions) => editorJob(captions),
    draw: () => drawExtras(),
    start: () => startExtras(),
};

const fileName = (file) => file.split(/[\\/]/).at(-1);
