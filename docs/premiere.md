# QuickCaptions for Premiere

Puts styled, animated captions on a sequence in Premiere Pro. You need Premiere Pro 25.6 or later, on Windows or a Mac.

This is one of the [QuickCaptions](../README.md) versions. It has its own window and doesn't need DaVinci Resolve.

![The QuickCaptions window, here in the Blender version](editors-window.png)

It's tested with Premiere Pro 27.0.1 on Windows. The Intel Mac version installs and makes captions in a test without Premiere. The one for Apple chips is built the same way but hasn't been opened yet, and nobody has used either with Premiere on a Mac.

## Install

Get the files from the newest **premiere-v** release on the [releases page](https://github.com/aerocreative/QuickCaptions/releases?q=premiere-v).

On Windows, run `QuickCaptions-Premiere-Setup.exe`. You don't need admin rights. Windows will probably say "Windows protected your PC", because the installer isn't signed. Click **More info**, then **Run anyway**.

On a Mac with an Apple chip, open `QuickCaptions-Premiere-Mac.pkg`. On an older Mac with an Intel chip, open `QuickCaptions-Premiere-Mac-Intel.pkg`. macOS says it can't check the file, because it isn't signed. Click **Done**, open **System Settings > Privacy & Security**, scroll down to the message about QuickCaptions and click **Open Anyway**.

To check a file first, compare its code with the `.sha256` file next to it on the release page. On Windows, type `Get-FileHash` and the file's name in PowerShell. On a Mac, type `shasum -a 256` and the file's name in Terminal.

Then add the panel to Premiere:

1. Open **QuickCaptions for Premiere** and click **Add the panel to Premiere**.
2. Creative Cloud asks if you want to install it. Agree.
3. Restart Premiere.

## Make captions

1. Open your sequence in Premiere.
2. Go to **Window > UXP Plugins > QuickCaptions** and click **Open QuickCaptions**. You can also start **QuickCaptions for Premiere** like any other app. The panel itself can stay closed.
3. Pick a look, an animation, a position and how many characters fit on a line.
4. Click **Generate captions**.

Drawing the video can take a while on a long sequence. You can keep working in Premiere meanwhile, or click **Cancel**.

To caption only part of the sequence, set In and Out first.

## Where the words come from

QuickCaptions uses the transcripts of the clips in your sequence. If there are none, transcribe your clips in Premiere's Text panel first. The transcript also says when each word is spoken, so highlighted words light up at the right moment.

If you have a subtitle file, click **Open .srt**. It has to fit the timeline from the start.

## Video clips or Premiere's own text

Under **Captions as** you choose what lands on the timeline. You can switch whenever you like.

**Video clips** come from one see-through video, cut into a clip for each caption. Every look, animation and highlighted word works. The words are part of the picture, so to change one, change it where the words come from and generate again.

**Premiere text** makes a subtitle file and adds it to your project. Drag it to the timeline and Premiere makes a caption track that you can edit by hand. Plugins can't style or animate those, so only the words, lines and timing come from QuickCaptions. You pick a style in Premiere.

The clips go on a new video track at the top. Older ones from QuickCaptions are switched off, never deleted. Each caption is its own step in Undo, so to take them all away, delete the track instead.

The video is in a folder called QuickCaptions next to your project. Keep that folder with the project.

## Change the look

Open **Change the look** to pick a font, size, color, outline, shadow and a box behind the text. The list has every font on your computer once you've clicked in the window. **Save** keeps the look under a name. The Blender, Premiere and Shotcut versions share saved looks and presets. The ones in Resolve are separate.

## Update it

From version 1.0.1, QuickCaptions looks on GitHub for a newer version each time you open it. If there is one, it asks first. On Windows, click **Install** and it downloads the installer, checks it against GitHub's checksum, installs it and opens again. On a Mac it opens the download page. **Skip this version** stops it from asking until the next one. The check sends nothing about you or your project.

You can also run the newer installer yourself, which you need to do once if you have version 1.0.0.

On Windows, the panel in Premiere updates by itself the next time you open QuickCaptions with Premiere running. Restart Premiere to use the new one. On a Mac, or if that doesn't work, click **Update the panel in Premiere**, agree in Creative Cloud and restart Premiere.

## Remove it

On Windows, go to **Settings > Apps > Installed apps**. On a Mac, drag **QuickCaptions for Premiere** from Applications to the Trash. To remove the panel, open Creative Cloud and go to **Plugins > Manage plugins**. Your looks and presets stay in `%APPDATA%\QuickCaptions Looks` or `~/Library/Application Support/QuickCaptions Looks`.
