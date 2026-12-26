# QuickCaptions

Turns the speech or subtitles on a DaVinci Resolve timeline into styled, animated captions. Each caption is a normal Text+ clip on its own video track, so you can still edit any of them by hand.

![The QuickCaptions window](docs/window.png)

## Pick your editor

| Editor | Download | How to use it |
|---|---|---|
| DaVinci Resolve Studio | [Latest release](https://github.com/aerocreative/QuickCaptions/releases/latest) | This page |
| Blender | [Blender releases](https://github.com/aerocreative/QuickCaptions/releases?q=blender-v) | [QuickCaptions for Blender](docs/blender.md) |
| Premiere Pro | [Premiere releases](https://github.com/aerocreative/QuickCaptions/releases?q=premiere-v) | [QuickCaptions for Premiere](docs/premiere.md) |
| Shotcut | [Shotcut releases](https://github.com/aerocreative/QuickCaptions/releases?q=shotcut-v) | [QuickCaptions for Shotcut](docs/shotcut.md) |

You only need the one for your editor. The rest of this page is about DaVinci Resolve.

## Install

You need DaVinci Resolve Studio 21.1 or later on Windows or a Mac. The free version of Resolve can't run workflow integrations. It's tested in Resolve 21.2.2 on Windows. The Mac version installs and opens on macOS 26, but nobody has made captions with it in Resolve on a Mac yet.

### Windows

1. Download `QuickCaptions-Setup.exe` from the [latest release](https://github.com/aerocreative/QuickCaptions/releases/latest).
2. Run it. You don't need admin rights.
3. In Resolve, open **Preferences > System > General** and set **External scripting using** to **Local**.
4. Restart Resolve.

Windows will probably say "Windows protected your PC", because the installer isn't signed. Click **More info**, then **Run anyway**. To check the file first, open PowerShell in your Downloads folder and type `Get-FileHash QuickCaptions-Setup.exe`. The code should match the `.sha256` file on the release page.

### Mac

You need Resolve from the Blackmagic Design website, not from the App Store.

1. Download `QuickCaptions.pkg` from the [latest release](https://github.com/aerocreative/QuickCaptions/releases/latest).
2. Open it. macOS says it can't check the file, because the installer isn't signed. Click **Done**.
3. Open **System Settings > Privacy & Security**, scroll down to the message about QuickCaptions and click **Open Anyway**.
4. Go through the installer. It asks for your Mac password, because Resolve keeps its plugins in a shared folder.
5. In Resolve, open **DaVinci Resolve > Preferences > System > General** and set **External scripting using** to **Local**.
6. Restart Resolve.

To check the file first, open Terminal and type `shasum -a 256 ~/Downloads/QuickCaptions.pkg`. The code should match the `.sha256` file on the release page.

## Make captions

1. Open your timeline.
2. Go to **Workspace > Workflow Integrations > QuickCaptions**.
3. Pick a look, an animation, a position and how many characters fit on a line. For a height of your own, drag the caption on the example screen, or click where you want it.
4. Click the yellow button. It says **Generate captions** when the timeline has none, and Resolve then makes subtitles from the audio first, which can take a few minutes and replaces the timeline's own transcript. It says **Apply animations** when captions are already there. Once it says it's making captions, you can close the window and it finishes on its own.

The buttons above the example screen switch between Reels, TikTok and Shorts, so you can check that nothing covers your captions. They only change the example.

If a word is wrong, fix it in the subtitle track and apply animations again. QuickCaptions uses the subtitles that are there and never changes them. You can also make them yourself first, with **Timeline > Create Subtitles from Audio**. If you've deleted the subtitles, it goes by the captions it made before.

The captions go on a new video track called QuickCaptions, and the subtitle track is switched off so you don't see both. If you change your mind, change the settings and apply animations again. You get another track, and the older captions are switched off but never changed or deleted.

QuickCaptions leaves your own titles and overlays alone, even one you put on a QuickCaptions track. It marks each caption it makes, and only ever switches those off. If you copy one of its captions, move it and type something else, that one is yours too.

To caption only part of the timeline, set In and Out first.

## Save your own look

1. Style a Text+ clip the way you want it.
2. Park the playhead on it.
3. Click **Save** next to **Font and shading** and give it a name.

This keeps the font, the shading, the size and where the text sits. When you choose the look, your captions go to that place, and you can still move them after.

It's now in the list in every project. Your looks are files in this folder:

- Windows: `%APPDATA%\Blackmagic Design\DaVinci Resolve\Support\Fusion\QuickCaptions Styles`
- Mac: `~/Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/QuickCaptions Styles`

Delete a file there to remove a look, or give it to someone else to put in their own folder. A look file can only hold settings. QuickCaptions won't use one that has code in it.

**Preset**, at the top of the window, saves everything in the window except the subtitle track and the app in the example. If you've moved a caption in Resolve, park the playhead on it before you click **Save**. The preset then keeps that height. Clear the checkbox if you'd rather keep the height in the window.

If you have title templates in a media pool bin called "Snap Captions", they show up in the list too. None come with QuickCaptions.

## Highlight words

Switch on **Highlight words** to light up each word as it's said. The first time, Resolve listens to the timeline to find out when each word is spoken, which can take a minute. That replaces the timeline's own transcript. Transcripts on your clips aren't touched.

If you've rewritten a caption so it no longer matches what was said, its timing is estimated from the length of the words.

## If something goes wrong

| What you see | What to do |
|---|---|
| "QuickCaptions can't reach Resolve" | Set **External scripting using** to **Local** (see the install steps) |
| Captions are blank | The font isn't on your computer. Install it, restart Resolve and apply animations again |
| "This runs into the like and share buttons" | Use fewer characters per line, or another height |
| QuickCaptions isn't in the Workspace menu | Restart Resolve, and check that it's the Studio version |

## Update or remove

From version 3.1, QuickCaptions looks on GitHub for a newer version each time you open it. If there is one, it asks first. On Windows, click **Install** and it downloads the installer, checks it against GitHub's checksum, installs it and opens again. On a Mac it opens the download page. **Skip this version** stops it from asking until the next one.

You can also run the newer installer yourself, which you need to do once if you have version 3.0. Your looks, presets and settings stay either way. To remove it on Windows, go to **Settings > Apps > Installed apps**.

To remove it on a Mac, choose **Go > Go to Folder** in Finder, paste `/Library/Application Support/Blackmagic Design/DaVinci Resolve/Workflow Integration Plugins` and delete the folder `com.aerocreative.quickcaptions`.

Your looks and the fonts stay on the computer either way.

## How it's built

There's nothing to compile. Resolve runs the files in `plugin/` as they are. The only thing in them that uses the internet is the check for a newer version, and it sends nothing about you or your project.

| File | What it does |
|---|---|
| `main.js`, `preload.js` | Open the window and connect it to the rest |
| `window.js`, `index.html`, `window.css` | The window |
| `host.js` | What the window says about Resolve |
| `drawing.js` | Draws a caption in its look |
| `captions.js` | Line wrapping, gaps, letter case and word timing |
| `animations.js` | The animations, as keyframes for both the preview and Resolve |
| `engine.lua` | Everything that happens inside Resolve |
| `templates.js` | How the known templates look, for the preview |
| `lua.js` | Turns a job into Lua for the engine |
| `update.js` | Finds and installs a newer version |
| `store.js` | Looks, presets and settings on disk |

The versions for the other editors are in `editors/`. They use the same window, caption rules and animations, and come with Electron, which Resolve has built in. They use the same check for a newer version, and nothing else in them uses the internet.

| Folder | What's in it |
|---|---|
| `editors/app` | What those three have in common, and how Shotcut projects are read and written |
| `editors/blender` | The add-on for Blender, under GPL-3.0-or-later |
| `editors/premiere` | The panel for Premiere |
| `editors/try` | Runs a finished app the way a person would |

Run the tests with `node --test` and `luajit test/engine.test.lua`. GitHub builds both installers after every push to `main`. To release a version, change it in `plugin/package.json` and `plugin/manifest.xml`, then publish a release with a tag such as `v3.0.0`. For the other editors, change it in `editors/build.js` and in the manifest of the add-on or panel, and use a tag such as `blender-v1.0.0`. Leave **Set as the latest release** off for those, because the Resolve links go to the latest one.

The fonts in the installer (Bangers, Hind, Montserrat, Roboto) and in the window (Open Sans) come from Google Fonts under the SIL Open Font License. See `plugin/font-licenses.txt`.
