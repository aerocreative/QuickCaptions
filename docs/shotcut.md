# QuickCaptions for Shotcut

Puts styled, animated captions in a Shotcut project, on Windows or a Mac. It's made for Shotcut 26.

This is one of the [QuickCaptions](../README.md) versions. It has its own window and doesn't need DaVinci Resolve.

![The QuickCaptions window, here in the Blender version](editors-window.png)

It's tested with Shotcut 26.11.15 on Windows. The Intel Mac version installs and makes captions in a test without Shotcut. The one for Apple chips is built the same way but hasn't been opened yet, and nobody has used either with Shotcut on a Mac.

## Install

Get the files from the newest **shotcut-v** release on the [releases page](https://github.com/aerocreative/QuickCaptions/releases?q=shotcut-v).

On Windows, run `QuickCaptions-Shotcut-Setup.exe`. You don't need admin rights. Windows will probably say "Windows protected your PC", because the installer isn't signed. Click **More info**, then **Run anyway**.

On a Mac with an Apple chip, open `QuickCaptions-Shotcut-Mac.pkg`. On an older Mac with an Intel chip, open `QuickCaptions-Shotcut-Mac-Intel.pkg`. macOS says it can't check the file, because it isn't signed. Click **Done**, open **System Settings > Privacy & Security**, scroll down to the message about QuickCaptions and click **Open Anyway**.

To check a file first, compare its code with the `.sha256` file next to it on the release page. On Windows, type `Get-FileHash` and the file's name in PowerShell. On a Mac, type `shasum -a 256` and the file's name in Terminal.

## Make captions

1. Save your project in Shotcut.
2. Open **QuickCaptions for Shotcut**, click **Open** next to **Project** and pick it.
3. Pick a look, an animation, a position and how many characters fit on a line.
4. Click **Generate captions**.
5. Click **Open it in Shotcut**. The new project is next to yours and has "with captions" in its name.

Drawing the video can take a while on a long timeline. **Cancel** stops it, and nothing is left behind.

Shotcut has no plugins, so QuickCaptions works on a copy of your project file. Your own project never changes.

## Where the words come from

QuickCaptions uses the subtitles in your project. To make them, open **Subtitles** in Shotcut, use **Speech to Text** and save the project.

If you have a subtitle file, click **Open .srt**. It has to fit the timeline from the start.

## Video clips or Shotcut's own text

Under **Captions as** you choose what lands on the timeline. You can switch whenever you like.

**Video clips** come from one see-through video, cut into a clip for each caption. Every look, animation and highlighted word works. The words are part of the picture, so to change one, change it where the words come from and generate again.

**Shotcut text** makes text that you can edit by hand in Shotcut's Filters panel. Its text can't move single letters or keep changing color, so Snikky Snake and Snap Disco are left out. Captions with highlighted words have no outline or shadow.

The captions go on a new track at the top of the copy. Older ones from QuickCaptions are hidden there, and so are subtitles that a filter draws on the picture.

The video is in a folder called QuickCaptions next to your project. Keep that folder with the project.

## Change the look

Open **Change the look** to pick a font, size, color, outline, shadow and a box behind the text. The list has every font on your computer once you've clicked in the window. **Save** keeps the look under a name. The Blender, Premiere and Shotcut versions share saved looks and presets. The ones in Resolve are separate.

## Update it

From version 1.0.1, QuickCaptions looks on GitHub for a newer version each time you open it. If there is one, it asks first. On Windows, click **Install** and it downloads the installer, checks it against GitHub's checksum, installs it and opens again. On a Mac it opens the download page. **Skip this version** stops it from asking until the next one. The check sends nothing about you or your project.

You can also run the newer installer yourself, which you need to do once if you have version 1.0.0.

## Remove it

On Windows, go to **Settings > Apps > Installed apps**. On a Mac, drag **QuickCaptions for Shotcut** from Applications to the Trash. Your looks and presets stay in `%APPDATA%\QuickCaptions Looks` or `~/Library/Application Support/QuickCaptions Looks`.
