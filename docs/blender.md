# QuickCaptions for Blender

Puts styled, animated captions on a timeline in Blender's Video Sequencer. You need Blender 5.0 or later, on Windows or a Mac.

This is one of the [QuickCaptions](../README.md) versions. It has its own window and doesn't need DaVinci Resolve.

![The QuickCaptions window](editors-window.png)

It's tested with Blender 5.3.1 on Windows. The Intel Mac version installs and makes captions in a test without Blender. The one for Apple chips is built the same way but hasn't been opened yet, and nobody has used either with Blender on a Mac.

## Install

Get the files from the newest **blender-v** release on the [releases page](https://github.com/aerocreative/QuickCaptions/releases?q=blender-v).

On Windows, run `QuickCaptions-Blender-Setup.exe`. You don't need admin rights. Windows will probably say "Windows protected your PC", because the installer isn't signed. Click **More info**, then **Run anyway**.

On a Mac with an Apple chip, open `QuickCaptions-Blender-Mac.pkg`. On an older Mac with an Intel chip, open `QuickCaptions-Blender-Mac-Intel.pkg`. macOS says it can't check the file, because it isn't signed. Click **Done**, open **System Settings > Privacy & Security**, scroll down to the message about QuickCaptions and click **Open Anyway**.

To check a file first, compare its code with the `.sha256` file next to it on the release page. On Windows, type `Get-FileHash` and the file's name in PowerShell. On a Mac, type `shasum -a 256` and the file's name in Terminal.

Then add the add-on to Blender:

1. Open **QuickCaptions for Blender** and click **Save the add-on to Downloads**.
2. Drag `quickcaptions-blender.zip` from Downloads into Blender's window and click **OK**. You can also use **Edit > Preferences > Get Extensions > Install from Disk**.

## Make captions

1. In the Video Sequencer, press **N** and pick the **QuickCaptions** tab.
2. Click **Open QuickCaptions**.
3. Pick a look, an animation, a position and how many characters fit on a line.
4. Click **Generate captions**.

Drawing the video can take a while on a long timeline. You can keep working in Blender meanwhile, or click **Cancel**.

To caption only part of the timeline, set Blender's preview range first.

## Where the words come from

Blender can't turn speech into text. Use a subtitle file, or add Text strips. All the Text strips on one channel are one list of captions.

If you have a subtitle file, click **Open .srt**. It has to fit the timeline from the start.

## Video clips or Blender's own text

Under **Captions as** you choose what lands on the timeline. You can switch whenever you like.

**Video clips** come from one see-through video, cut into a clip for each caption. Every look, animation and highlighted word works. The words are part of the picture, so to change one, change it where the words come from and generate again.

**Blender text** makes Text strips that you can edit by hand. Blender can't color one word or move single letters in those, so word highlighting, Type Writer and Snikky Snake are left out.

The captions go on a new channel at the top. Older ones from QuickCaptions are muted, and so are the Text strips the words came from. Nothing is deleted, and Undo takes it all back.

The video is in a folder called QuickCaptions next to your `.blend` file, or in your Videos folder if the project isn't saved yet. Keep that folder with the project.

If white captions look gray, Blender is changing the colors of everything in the scene. Set **Render > Color Management > View Transform** to **Standard**.

## Change the look

Open **Change the look** to pick a font, size, color, outline, shadow and a box behind the text. The list has every font on your computer once you've clicked in the window. **Save** keeps the look under a name. The Blender, Premiere and Shotcut versions share saved looks and presets. The ones in Resolve are separate.

## Update it

From version 1.0.1, QuickCaptions looks on GitHub for a newer version each time you open it. If there is one, it asks first. On Windows, click **Install** and it downloads the installer, checks it against GitHub's checksum, installs it and opens again. On a Mac it opens the download page. **Skip this version** stops it from asking until the next one. The check sends nothing about you or your project.

You can also run the newer installer yourself, which you need to do once if you have version 1.0.0.

The add-on in Blender updates by itself the next time you open QuickCaptions from Blender. Coming from version 1.0.0, or if that doesn't work, QuickCaptions shows **Save the new add-on to Downloads**. Click it and drag the file into Blender again.

## Remove it

On Windows, go to **Settings > Apps > Installed apps**. On a Mac, drag **QuickCaptions for Blender** from Applications to the Trash. To remove the add-on, go to **Edit > Preferences > Add-ons** in Blender. Your looks and presets stay in `%APPDATA%\QuickCaptions Looks` or `~/Library/Application Support/QuickCaptions Looks`.
