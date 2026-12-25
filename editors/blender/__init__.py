# SPDX-License-Identifier: GPL-3.0-or-later
"""Opens the QuickCaptions app and does what it asks for in the Video Sequencer: read() and place().

They talk through files in a folder that only this user can open. There is no network."""

import functools
import json
import math
import os
import subprocess
import sys
import tempfile
import time

import bpy

APP = "QuickCaptions for Blender"
VERSION = "1.0.1"  # the app offers an update when it has another one
MARK = "quickcaptions"  # on every strip made here, so nothing else is ever hidden
CHANNELS = 128

folder = None  # where the app leaves its questions


def app_path():
    if sys.platform == "darwin":
        return f"/Applications/{APP}.app/Contents/MacOS/{APP}"
    return os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs", APP, f"{APP}.exe")


def current_scene():
    # Since 5.0 the sequencer can show another scene than the window.
    return getattr(bpy.context.workspace, "sequencer_scene", None) or bpy.context.scene


def span(strip):
    """First frame and the frame after the last. The names changed during Blender 5."""
    if hasattr(strip, "left_handle"):
        return strip.left_handle, strip.right_handle
    return strip.frame_final_start, strip.frame_final_end


def trim(strip, start, end):
    names = ("left_handle", "right_handle") if hasattr(strip, "left_handle") else ("frame_final_start", "frame_final_end")
    setattr(strip, names[0], start)
    setattr(strip, names[1], end)


def text_channels(editor):
    """The channels with Text strips from the user, from the bottom up: [(channel, strips)]."""
    found = {}
    for strip in editor.strips if editor else ():
        if strip.type == "TEXT" and not strip.get(MARK) and strip.text.strip():
            found.setdefault(strip.channel, []).append(strip)
    return sorted(found.items())


def timeline_id(scene):
    return f"{bpy.data.filepath}|{scene.name}"


def read():
    scene = current_scene()
    render = scene.render
    editor = scene.sequence_editor
    tracks = []
    for channel, strips in text_channels(editor):
        subtitles = []
        for strip in sorted(strips, key=lambda strip: span(strip)[0]):
            start, end = span(strip)
            subtitles.append({"text": strip.text, "from": start, "to": end})
        tracks.append({
            "name": editor.channels[channel].name,
            "on": any(not strip.mute for strip in strips),
            "subtitles": subtitles,
        })
    top = math.gcd(round(render.fps * 1000), round(render.fps_base * 1000))
    part = {"from": scene.frame_preview_start, "to": scene.frame_preview_end + 1} if scene.use_preview_range else None
    return {
        "version": VERSION,
        "id": timeline_id(scene),
        "name": bpy.path.display_name_from_filepath(bpy.data.filepath) or scene.name,
        "folder": os.path.dirname(bpy.data.filepath),
        "width": render.resolution_x,
        "height": render.resolution_y,
        "rate": [round(render.fps * 1000) // top, round(render.fps_base * 1000) // top],
        "start": scene.frame_start,
        "range": part,
        "tracks": tracks,
    }


def animate(scene, owner, name, index, keys, first):
    """Straight lines between the points, like in the app's example."""
    data = scene.animation_data or scene.animation_data_create()
    if not data.action:
        data.action = bpy.data.actions.new("QuickCaptions")
    curve = data.action.fcurve_ensure_for_datablock(scene, owner.path_from_id(name), index=index)
    curve.keyframe_points.add(len(keys))
    for point, (frame, value) in zip(curve.keyframe_points, keys):
        point.co = first + frame, value
        point.interpolation = "LINEAR"
    curve.update()


def linear(color, alpha=1.0):
    return [int(color[at:at + 2], 16) / 255 for at in (1, 3, 5)] + [alpha]


def dress(strip, caption, look, font):
    """Gives a Text strip the look and movement from the app."""
    style, scene = look["style"], look["scene"]
    width, height, em, line = scene["width"], scene["height"], look["em"], look["line"]
    strip.text = caption["text"]
    strip.font = font
    strip.font_size = em
    strip.wrap_width = 0
    strip.alignment_x = "CENTER"
    strip.anchor_x = strip.anchor_y = "CENTER"
    # Blender grows a strip around the middle of the frame. So the text sits there, and the whole strip is moved.
    strip.location = 0.5, 0.5
    strip.transform.offset_x = (scene["across"] - 0.5) * width
    strip.transform.offset_y = (scene["up"] - 0.5) * height
    strip.color = linear(style["fill"])
    if hasattr(strip, "space_line"):  # not in every Blender 5
        strip.space_line = style["lineSpacing"]
    outline, shadow, box = style["outline"], style["shadow"], style["box"]
    strip.use_outline = bool(outline)
    if outline:
        strip.outline_color = linear(outline["color"])
        # Half of this times the height of a line, in whole pixels. Blender rounds down, so this goes to the nearest.
        tall = line / style["lineSpacing"]
        pixels = round(outline["thickness"] / 1.6 * tall)
        strip.outline_width = min(1, 2 * (pixels + 0.2) / tall)
    strip.use_shadow = bool(shadow)
    if shadow:
        strip.shadow_color = linear(shadow["color"])
        strip.shadow_angle = math.atan2(shadow["y"], shadow["x"])
        strip.shadow_offset = math.hypot(shadow["x"], shadow["y"]) / 0.8
        strip.shadow_blur = 0
    strip.use_box = bool(box)
    if box:
        tall = line * len(caption["text"].split("\n")) + 0.32 * em
        strip.box_color = linear(box["color"], box["alpha"])
        strip.box_margin = 0.16 * em / width
        strip.box_roundness = min(1, box["round"] * em / tall)


def move(scene, strip, motion, first):
    if motion.get("scale"):
        for name in ("scale_x", "scale_y"):
            animate(scene, strip.transform, name, -1, motion["scale"], first)
    if motion.get("color"):
        for part in range(3):
            animate(scene, strip, "color", part, [(frame, color[part]) for frame, color in motion["color"]], first)


def place(plan):
    """Puts the captions on a new channel on top, in one go: an Undo halfway would pull the strips out from under it."""
    # Someone may have gone on in another scene while the video was being made.
    scene = next((scene for scene in bpy.data.scenes if timeline_id(scene) == plan["timeline"]), None)
    if not scene:
        return {"problem": "changed"}
    editor = scene.sequence_editor or scene.sequence_editor_create()
    before = list(editor.strips)
    channel = max((strip.channel for strip in before), default=0) + 1
    # A new video strip is longer than its caption at first, so it starts one channel higher.
    if channel + 1 > CHANNELS:
        return {"problem": "full"}
    sources = text_channels(editor)
    file, look = plan.get("file"), plan.get("text")
    made = []
    try:
        font = None
        if look:
            font = bpy.data.fonts.load(look["fontFile"], check_existing=False) if look.get("fontFile") else None
            if font:
                font.pack()  # the file it came from is a temporary one
        for caption in plan["captions"]:
            start, end = caption["from"], caption["to"]
            name = caption["text"].replace("\n", " ")[:50]
            if file:
                strip = editor.strips.new_movie(name, file, channel + 1, start - caption["at"], fit_method="ORIGINAL")
                made.append(strip)
                trim(strip, start, end)
                strip.channel = channel
            else:
                strip = editor.strips.new_effect(name, "TEXT", channel, start, length=end - start)
                made.append(strip)
                dress(strip, caption, look, font)
                move(scene, strip, caption["motion"], start)
            strip[MARK] = True
            strip.blend_type = "ALPHA_OVER"
            strip.select = False
            if span(strip) != (start, end) or strip.channel != channel:
                raise RuntimeError(f"a strip ended up at {span(strip)}, channel {strip.channel}")
    except Exception as error:
        for strip in made:
            editor.strips.remove(strip)
        return {"problem": "error", "detail": str(error)}
    editor.channels[channel].name = "QuickCaptions"
    # Captions made before, and the text these came from, would show through.
    used = sources[plan["track"] - 1][1] if plan.get("track") and plan["track"] <= len(sources) else []
    for strip in [strip for strip in before if strip.get(MARK)] + used:
        strip.mute = True
    try:
        bpy.ops.ed.undo_push(message="QuickCaptions")
    except RuntimeError:
        pass  # only possible with a window in view
    return {}


def update(zipped):
    """Swaps this add-on for the one that came with a newer app. The app keeps using the same folder."""
    global folder
    name, kept, folder = __package__, folder, None  # without a folder here, switching this one off leaves it alone
    bpy.ops.extensions.package_install_files(filepath=zipped, repo=name.split(".")[1], enable_on_install=True)
    new = sys.modules[name]
    new.folder = kept
    new.start_listening()


def answer(question, data):
    file = os.path.join(folder, "answer.json")
    with open(f"{file}.new", "w", encoding="utf-8") as out:
        json.dump({**data, "ask": question}, out)
    for _ in range(20):
        try:
            os.replace(f"{file}.new", file)
            return
        except PermissionError:  # Windows, while the app is reading the last one
            time.sleep(0.01)


def listen():
    """Runs ten times a second and looks for one file."""
    file = os.path.join(folder, "ask.json")
    if not os.path.exists(file):
        return 0.1
    try:
        with open(file, encoding="utf-8") as asked:
            ask = json.load(asked)
        os.remove(file)
    except (OSError, ValueError):
        return 0.1  # still being written
    try:
        if ask.get("name") == "read":
            answer(ask["ask"], read())
        elif ask.get("name") == "place":
            answer(ask["ask"], place(ask["plan"]))
        elif ask.get("name") == "update":
            answer(ask["ask"], {})
            # Not from in here, because this timer goes away with the add-on.
            bpy.app.timers.register(functools.partial(update, ask["file"]), first_interval=0.1)
    except Exception as error:
        answer(ask["ask"], {"problem": "error", "detail": str(error)})
    return 0.1


def start_listening():
    global folder
    if not folder or not os.path.isdir(folder):
        folder = tempfile.mkdtemp(prefix="quickcaptions-")
    if not bpy.app.timers.is_registered(listen):
        bpy.app.timers.register(listen, persistent=True)
    return folder


class QUICKCAPTIONS_OT_open(bpy.types.Operator):
    bl_idname = "quickcaptions.open"
    bl_label = "Open QuickCaptions"
    bl_description = "Make animated captions for this timeline"

    def execute(self, context):
        try:
            subprocess.Popen([app_path(), f"--link={start_listening()}"], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except OSError:
            self.report({"ERROR"}, f"Install the {APP} app first. This add-on only works together with it")
            return {"CANCELLED"}
        return {"FINISHED"}


class QUICKCAPTIONS_PT_panel(bpy.types.Panel):
    bl_label = "QuickCaptions"
    bl_space_type = "SEQUENCE_EDITOR"
    bl_region_type = "UI"
    bl_category = "QuickCaptions"

    def draw(self, context):
        self.layout.operator(QUICKCAPTIONS_OT_open.bl_idname, icon="TEXT")


classes = (QUICKCAPTIONS_OT_open, QUICKCAPTIONS_PT_panel)


def register():
    for cls in classes:
        bpy.utils.register_class(cls)


def unregister():
    global folder
    if bpy.app.timers.is_registered(listen):
        bpy.app.timers.unregister(listen)
    if folder:
        for name in ("ask.json", "answer.json", "ask.json.new", "answer.json.new"):
            if os.path.exists(os.path.join(folder, name)):
                os.remove(os.path.join(folder, name))
        if not os.listdir(folder):
            os.rmdir(folder)
        folder = None
    for cls in reversed(classes):
        bpy.utils.unregister_class(cls)
