-- Runs engine.lua against a stand-in for Resolve: luajit test/engine.test.lua
-- It checks placing, putting back and time. What Text+ draws can only be checked in Resolve.

local here = arg and arg[0]:match("^(.*)/test/") or "."
local ROW = { __index = function(row, name) return function() return row["_" .. name] end end }

bmd = { wait = function() end }

local function newText()
    local tool = { Name = "Template", inputs = {} }
    local target = { connected = nil }
    function target:ConnectTo(output) self.connected = output end
    local output = { GetConnectedInputs = function() return { target } end }
    local methods = {
        Output = output,
        SaveSettings = function() return { Tools = { Template = { __ctor = "TextPlus", Inputs = { Size = { Value = 0.1 }, StyledText = { Value = "old" }, Red1 = { SourceOp = "x", Value = 1 } } } } } end,
        -- Like Resolve, loading settings takes the size off the timeline's.
        LoadSettings = function(_, settings) tool.loaded = settings; tool.inputs.UseFrameFormatSettings = 0 end,
        GetInput = function(_, name) return ({ Font = "Open Sans", Size = 0.1, StyledText = tool.inputs.StyledText, Center = tool.center or { 0.4, 0.3, 0 } })[name] end,
        SetAttrs = function() end,
    }
    return setmetatable({ tool = tool, target = target, Name = "Template" }, {
        __index = function(_, name)
            if methods[name] then return methods[name] end
            return { SetExpression = function(_, text) tool.inputs[name] = text end, GetExpression = function() end, GetConnectedOutput = function() end }
        end,
        __newindex = function(_, name, value) tool.inputs[name] = value end,
    })
end

local function newWorld(options)
    options = options or {}
    local world = { video = { { name = "V1", on = true, items = {} }, { name = "QuickCaptions", on = true, items = {} } }, subtitleOn = true,
        playhead = options.playhead or 86410, start = 86400, finish = 87000, page = "deliver", marks = { video = { ["in"] = 24, out = 200 } }, dropped = 0, inserted = 0 }
    local timeline = { GetUniqueId = function() return "t" end }
    local function item(track, from)
        local it = { track = track, from = from, to = from + 120, text = newText(), on = true, data = {} }
        local comp = { GetData = function(_, name) return it.data[name] end, SetData = function(_, name, value) it.data[name] = value end, Lock = function() end, Unlock = function() end, GetToolList = function() return { it.text } end,
            AddTool = function(_, kind) local tool = newText(); it[kind] = tool; return tool end,
            BezierSpline = function() return { SetKeyFrames = function(spline, keys) spline.keys = keys end } end }
        function it:GetStart() return self.from end
        function it:GetEnd() return self.to end
        function it:GetDuration() return self.to - self.from end
        function it:SetEnd(to) self.to = to; return true end
        function it:SetPosition(place)
            if options.refuse == self.number then return false end
            local length = self.to - self.from
            for _, other in ipairs(world.placed) do
                assert(other == self or other.to <= place.startFrame or other.from >= place.startFrame + length, "ran over another caption")
            end
            self.track, self.from, self.to = place.trackIndex, place.startFrame, place.startFrame + length
            world.placed[#world.placed + 1] = self
            return true
        end
        function it:GetClipEnabled() return self.on end
        function it:SetClipEnabled(on) self.on = on end
        function it:GetProperty(name) return ({ ZoomX = 2, ZoomY = 2, Pan = 108, Tilt = -108 })[name] end
        function it:SetClipColor(color) self.color = color end
        function it:GetFusionCompCount() return 1 end
        function it:GetFusionCompByIndex() return comp end
        return it
    end
    world.placed, world.items = {}, {}
    -- A title that is there before QuickCaptions starts. `ours` is one it made in an earlier run.
    function world.title(track, from, words, ours)
        local it = item(track, from)
        it.text.StyledText, it.data.QuickCaptions = words, ours and ("%d %s"):format(from, words)
        table.insert(world.video[track].items, it)
        return it
    end
    function timeline:GetSetting(name) return name == "timelineFrameRate" and (options.rate or 24) or 1080 end
    function timeline:GetStartFrame() return world.start end
    function timeline:GetStartTimecode() return options.starts or "01:00:00:00" end
    function timeline:GetEndFrame() return world.finish end
    function timeline:GetTrackCount(kind) return kind == "video" and #world.video or 1 end
    function timeline:AddTrack() if not options.locked then world.video[#world.video + 1] = { on = true } end return not options.locked end
    function timeline:DeleteTrack(_, i) table.remove(world.video, i) return true end
    function timeline:SetTrackName(_, i, name) world.video[i].name = name end
    function timeline:GetTrackName(kind, i) return kind == "video" and world.video[i].name or "Subtitle 1" end
    function timeline:SetTrackEnable(kind, i, on) if kind == "video" then world.video[i].on = on else world.subtitleOn = on end end
    function timeline:GetIsTrackEnabled(kind, i) return kind ~= "video" or world.video[i].on end
    function timeline:GetCurrentVideoItem() return world.video[1].items[1] end
    function timeline:GetMarkInOut() return world.marks end
    function timeline:ClearMarkInOut() world.marks = {} end
    function timeline:SetMarkInOut(a, b, kind) world.marks[kind] = { ["in"] = a, out = b } end
    function timeline:GetName() return 'A "quoted"\nname' end
    function timeline:GetCurrentTimecode() return options.timecode or world.timecode or "01:00:00:10" end
    function timeline:SetCurrentTimecode(code)
        if world.stuck then world.stuck = false return true end -- says yes, does nothing
        world.timecode = code
        return true
    end
    function timeline:InsertFusionTitleIntoTimeline()
        assert(world.page == "edit", "not on the Edit page")
        assert(not next(world.marks), "In and Out were still set")
        world.inserted, world.stuck = world.inserted + 1, true
        local new = item(1, world.finish + (world.inserted - 1) * 120)
        new.number = world.inserted
        world.items[new.number] = new
        return new
    end
    function timeline:DeleteClips(items) world.deleted = #items end
    function timeline:GetMediaPoolItem() return {
        ClearTranscription = function() world.cleared = true end,
        TranscribeAudio = function() return world.page == "edit" and not options.silent end,
        GetTranscription = function() return { segments = { { words = { { text = "hi", start = "01:00:01:00", ["end"] = "01:00:02:00" }, { text = "(...)", start = "01:00:02:00", ["end"] = "01:00:03:00" } } } } } end,
    } end
    function timeline:CreateSubtitlesFromAudio() assert(world.turned, "after listening, Resolve makes nothing until the page changes"); assert(world.cleared, "a transcript stops Resolve from making subtitles"); assert(world.page == "edit", "Resolve refuses this elsewhere"); world.asked = true; if not options.silent then options.blank = false end; return not options.silent end
    function timeline:GetItemListInTrack(kind, i) if kind == "video" then return world.video[i].items end return options.blank and {} or { setmetatable({ _GetName = "hé\tllo", _GetStart = 86400, _GetEnd = 86410 }, ROW) } end
    local folder = { GetSubFolderList = function() return {} end, GetClipList = function() return {} end, GetName = function() return "Master" end }
    local steps = { { JobStatus = "Running", CompletionPercentage = 40 }, { JobStatus = "Complete" } }
    local project = { GetCurrentTimeline = function() return timeline end, GetTranscribeAudioStatus = function() return { JobStatus = "Complete" } end, GetCreateSubtitlesFromAudioStatus = function() return not options.stuck and table.remove(steps, 1) or nil end, GetMediaPool = function() return { GetRootFolder = function() return folder end } end }
    _G.Resolve = function()
        return { GetProjectManager = function() return { GetCurrentProject = function() return project end } end,
            GetCurrentPage = function() return world.page end, OpenPage = function(_, page) world.turned = world.turned or page ~= world.page; world.page = page end,
            Fusion = function() return { FontManager = { GetFontList = function() return options.fonts or { ["Open Sans"] = {} } end } } end }
    end
    return world
end

local function run(job)
    local said = {}
    local read, output = io.read, print
    io.read = function() return job end
    _G.print = function(line) said[#said + 1] = line end
    local fine, problem = pcall(dofile, here .. "/plugin/engine.lua")
    io.read, _G.print = read, output
    assert(fine, problem)
    return said[#said], said
end

local function has(text, part) assert(text:find(part, 1, true), text .. "\nshould have\n" .. part) end

local WORDS = "words={{from=86400,first=0,last=0.5},{from=86420,first=0.5,last=1}}"
local function generate(more)
    return ([[{name="generate",timeline="t",track=1,height=0.36,across=0.5,%s captions={{from=86400,to=86450,text="one two",%s},{from=86450,to=86700,text="three",words={}}}}]]):format(more or "", WORDS)
end

-- Captions land on their frames, on the new track, and everything else is as it was.
local world = newWorld()
world.title(2, 86400, "old", true)
local answer, said = run(generate("color={1,0.5,0},"))
has(answer, '"made":2')
assert(#said == 3, "progress for each caption")
for i, frames in ipairs({ { 86400, 86450 }, { 86450, 86700 } }) do
    local it = world.items[i]
    assert(it.track == 3 and it.from == frames[1] and it.to == frames[2] and it.color == "Green")
end
assert(world.video[3].name == "QuickCaptions" and world.video[3].on and not world.video[2].on and world.video[1].on and not world.subtitleOn)
assert(world.page == "deliver", "went back to the page it started on")
assert(world.timecode == "01:00:00:10" and world.marks.video["in"] == 24 and world.marks.video.out == 200)
local first = world.items[1]
assert(first.text.tool.inputs.StyledText == "one two" and first.text.tool.inputs.Center[2] == 0.36)
assert(first.text.target.connected == first.Merge.Output)
assert(first.TextPlus.tool.inputs.Start.keys[20][1] == 0.5 and first.TextPlus.tool.inputs.End.keys[0][1] == 0.5)
assert(first.TextPlus.tool.inputs.UseFrameFormatSettings == 1, "the highlighted word is drawn at the timeline's size")
assert(first.TextPlus.tool.inputs.Red1 == 1 and first.TextPlus.tool.inputs.Enabled2 == 0)

-- A size animation is drawn as parts of the size the look has.
world = newWorld()
run((generate():gsub("words={}", "words={},motion={scale={{0,0.5},{4,1.1}}}")))
assert(world.items[2].text.tool.inputs.Size.keys[4][1] == 0.1 * 1.1)

-- Captions go in ten at a time. All of them get there, whatever the count, and a late failure takes them all away.
local function many(count)
    local list = {}
    for i = 0, count - 1 do list[#list + 1] = ("{from=%d,to=%d,text='%d',words={}}"):format(86400 + i * 20, 86420 + i * 20, i + 1) end
    return ([[{name="generate",timeline="t",track=1,height=0.36,across=0.5,captions={%s}}]]):format(table.concat(list, ","))
end
for _, count in ipairs({ 1, 10, 23 }) do
    world = newWorld()
    answer, said = run(many(count))
    has(answer, ('"made":%d'):format(count))
    assert(#world.placed == count and #said == count + 1)
    for i, it in ipairs(world.items) do assert(it.from == 86380 + i * 20 and it.to == it.from + 20 and it.text.tool.inputs.StyledText == tostring(i)) end
end
world = newWorld({ refuse = 13 })
has(run(many(23)), '"problem":"place"')
assert(world.deleted == 20 and #world.video == 2)

-- A failure halfway takes the new track away again and leaves the old one on.
world = newWorld({ refuse = 2 })
has(run(generate()), '"problem":"place"')
assert(#world.video == 2 and world.video[2].on and world.subtitleOn and world.deleted == 2 and world.marks.video.out == 200)

world = newWorld({ locked = true })
has(run(generate()), '"problem":"track"')
world = newWorld({ fonts = {} })
has(run(generate()), '"missingFont":"Open Sans"')
has(run((generate():gsub('"t"', '"other"'))), '"problem":"changed"')

-- Older captions are switched off, and a title of the user's own never is, whatever its track is called.
world = newWorld()
local old, own = world.title(2, 86400, "old", true), world.title(1, 86400, "SALE")
run(generate())
assert(not world.video[2].on and old.on and own.on and world.video[1].on)
assert(world.items[1].data.QuickCaptions, "marks what it makes")
world = newWorld()
old, own = world.title(2, 86400, "old", true), world.title(2, 86600, "SALE")
run(generate())
assert(world.video[2].on and not old.on and own.on, "its track also has a title that isn't ours")
world = newWorld()
own = world.title(2, 86600, "SALE")
run(generate())
assert(world.video[2].on and own.on)

-- A caption that was only reworded or only moved is still ours. A copy with a new place and new words is the user's.
world = newWorld()
local reworded, moved, copy = world.title(2, 86400, "teh", true), world.title(2, 86520, "moved", true), world.title(2, 86640, "copied", true)
reworded.text.StyledText = "the"
moved.from, moved.to = 86530, 86630
copy.from, copy.to, copy.text.StyledText = 86700, 86800, "SALE"
run(generate())
assert(world.video[2].on and not reworded.on and not moved.on and copy.on)
world = newWorld()
run(generate())
assert(world.video[2].on, "an empty track is left alone")

-- The height for a preset: the caption under the playhead, then other text there, then the first caption.
-- The stand-in zooms text to twice its size and moves it down 108 of 1080 pixels.
world = newWorld()
has(run('{name="height"}'), "{}")
own = world.title(1, 86400, "SALE")
own.text.tool.center = { 0.5, 0.6 }
has(run('{name="height"}'), '"height":0.6')
world.title(2, 86700, "later", true).text.tool.center = { 0.5, 0.65 }
has(run('{name="height"}'), '"height":0.6')
world.title(2, 86400, "here", true).text.tool.center = { 0.5, 0.7 }
has(run('{name="height"}'), '"height":0.8')
world.video[1].items = {}
world.playhead, world.timecode = nil, "01:00:20:00"
has(run('{name="height"}'), '"height":0.7')

-- With In and Out set, the older captions outside them stay.
world = newWorld()
old, own = world.title(2, 86400, "inside", true), world.title(2, 86700, "outside", true)
run(generate("range={from=86400,to=86700},"))
assert(world.video[2].on and not old.on and own.on)

-- Without subtitles it goes by its own captions that are showing, and by nothing else.
world = newWorld({ blank = true })
world.title(1, 86400, "SALE")
assert(not run('{name="read"}'):find("SALE"))
world.title(2, 86400, "mine", true)
world.title(2, 86520, "SALE")
world.title(2, 86640, "off", true).on = false
answer = run('{name="read"}')
has(answer, '"text":"mine"')
assert(not answer:find("SALE") and not answer:find("off"))
run((generate():gsub("track=1,", "")))
assert(world.subtitleOn, "no subtitle track to switch off")

-- A saved look keeps the size and place the text has on screen, with the clip's own zoom and position in it.
world = newWorld()
world.title(1, 86400, "styled")
bmd.writefile = function(_, settings) world.saved = settings.Tools.Look.Inputs return true end
has(run('{name="save",file="x"}'), '"saved":true')
local place = world.saved.Center.Value
assert(math.abs(place[1] - 0.4) < 1e-9 and math.abs(place[2] - 0) < 1e-9 and world.saved.Size.Value == 0.2)

-- Reading: text that JSON has to escape, and In and Out as timeline frames.
newWorld()
answer = run('{name="read"}')
has(answer, [["name":"A \"quoted\"\nname"]])
has(answer, [["text":"hé\tllo"]])
has(answer, '"from":86424')
has(answer, '"to":86601')

-- The same timeline always gives the same text, or the window thinks it changed.
newWorld()
answer = run('{name="read"}')
local last = 0
for _, key in ipairs({ "height", "id", "name", "rate", "templates", "tracks", "width" }) do
    local at = answer:find('"' .. key .. '":', last + 1, true)
    assert(at, key .. " is out of order in " .. answer)
    last = at
end

-- Resolve makes subtitles only where there are none.
world = newWorld({ blank = true })
answer, said = run('{name="subtitle",timeline="t"}')
has(answer, '"made":true')
has(said[1], '"progress":40')
assert(world.asked)
world = newWorld({ blank = true })
world.page = "edit"
has(run('{name="subtitle",timeline="t"}'), '"made":true')
assert(world.page == "edit")
world = newWorld()
has(run('{name="subtitle",timeline="t"}'), '"made":false')
assert(not world.asked, "left the subtitles alone")
world = newWorld({ blank = true, stuck = true })
has(run('{name="subtitle",timeline="t"}'), '"problem":"speech"')
assert(world.page == "deliver", "went back to the page it started on")
newWorld({ blank = true, silent = true })
has(run('{name="subtitle",timeline="t"}'), '"problem":"speech"')
has(run('{name="subtitle",timeline="other"}'), '"problem":"changed"')

-- Listening works from any page and goes back to it, also when it fails.
world = newWorld()
answer = run('{name="listen"}')
has(answer, '"text":"hi"')
assert(not answer:find("(...)", 1, true), "a pause isn't a word")
assert(world.page == "deliver", "went back to the page it started on")
world = newWorld({ silent = true })
has(run('{name="listen"}'), '"problem":"unheard"')
assert(world.page == "deliver", "went back after failing")

-- Drop-frame: the playhead goes back to the very same timecode.
for _, code in ipairs({ "01:00:00;00", "01:00:59;29", "01:01:00;02", "01:09:59;29", "01:10:00;00", "01:20:01;17" }) do
    world = newWorld({ rate = "29.97 DF" })
    world.timecode = code
    run(generate())
    assert(world.timecode == code, code .. " became " .. world.timecode)
end
-- Some of those timelines give only the number, and show it in their timecode.
world = newWorld({ rate = 29.97, starts = "01:00:00;00" })
world.timecode = "01:01:00;02"
run(generate())
assert(world.timecode == "01:01:00;02", "became " .. world.timecode)

Resolve = function() end
has(run('{name="read"}'), '"problem":"connect"')
print("engine: all fine")
