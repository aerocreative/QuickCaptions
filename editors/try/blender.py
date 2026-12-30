# Runs in a visible Blender window with settings of its own (BLENDER_USER_RESOURCES), never in the background:
# blender --python editors/try/blender.py -- <add-on .zip> <results folder>
# With MANY=400 in the environment there are that many short captions, to see how long it takes.
# Then start editors/try/drive.js with --link=<results folder>/link. A file called "finish" in the results folder ends it.
import json
import os
import sys
import traceback

import bpy

zipped, results = sys.argv[sys.argv.index("--") + 1:]
link = os.path.join(results, "link")
os.makedirs(link, exist_ok=True)


def log(text):
    with open(os.path.join(results, "blender.txt"), "a", encoding="utf-8") as out:
        out.write(f"{text}\n")


def prepare():
    log(bpy.app.version_string)
    log(bpy.ops.extensions.package_install_files(filepath=zipped, repo="user_default", enable_on_install=True))
    addon = sys.modules["bl_ext.user_default.quickcaptions"]
    addon.folder = link
    addon.start_listening()
    scene = addon.current_scene()
    scene.render.resolution_x, scene.render.resolution_y = 1080, 1920
    scene.render.fps, scene.render.fps_base = 30, 1.001
    scene.frame_end = 200
    editor = scene.sequence_editor or scene.sequence_editor_create()
    back = editor.strips.new_effect("back", "COLOR", 1, 1, length=200)
    back.color = 0.1, 0.3, 0.5
    captions = (("Hello there you", 1, 50), ("this is a longer caption to wrap", 60, 120), ("and the last one", 120, 190))
    if "MANY" in os.environ:
        captions = [(f"short caption number {number}", 1 + 20 * number, 21 + 20 * number) for number in range(int(os.environ["MANY"]))]
    for number, (text, start, end) in enumerate(captions):
        strip = editor.strips.new_effect(f"words {number}", "TEXT", 2, start, length=end - start)
        strip.text = text
    log("ready")


def finish():
    addon = sys.modules["bl_ext.user_default.quickcaptions"]
    scene = addon.current_scene()
    strips = scene.sequence_editor.strips
    log(json.dumps([[s.name, s.type, s.channel, *addon.span(s), s.mute, bool(s.get("quickcaptions")), s.blend_type] for s in strips]))
    channels = sorted({s.channel for s in strips if s.get("quickcaptions")})
    scene.render.image_settings.file_format = "PNG"
    for channel in channels:
        for strip in strips:
            if strip.get("quickcaptions"):
                strip.mute = strip.channel != channel
        for frame in (3, 14, 40, 80, 150):
            scene.frame_set(frame)
            scene.render.filepath = os.path.join(results, f"channel {channel} frame {frame}.png")
            bpy.ops.render.render(write_still=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(results, "test.blend"))
    log("end")


def step(work, then):
    def run():
        try:
            return work() if then is None else (work(), then)[1]
        except Exception:
            log(traceback.format_exc())
            return None
    return run


def watch():
    if not os.path.exists(os.path.join(results, "finish")):
        return 0.5
    finish()
    bpy.ops.wm.quit_blender()


bpy.app.timers.register(step(prepare, None), first_interval=2)
bpy.app.timers.register(step(watch, None), first_interval=4)
