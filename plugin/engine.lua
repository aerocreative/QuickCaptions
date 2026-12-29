-- Does the work inside Resolve. main.js starts this in Resolve's own script host (fuscript), sends one
-- job on standard input and reads the answer from standard output, one "QC {json}" line at a time.
-- Frames are timeline frames, so they include the timeline's start timecode.

local TRACK_NAME = "QuickCaptions"
local TEMPLATE_BIN = "Snap Captions"
local CENTERED = 3 -- the "use the slider" setting of Text+'s justify buttons, with the slider at 0

---------------------------------------------------------------- answers

local ESCAPES = { ['"'] = '\\"', ["\\"] = "\\\\", ["\n"] = "\\n", ["\r"] = "\\r", ["\t"] = "\\t" }

local function json(value)
    if type(value) == "string" then
        return '"' .. value:gsub('[%c"\\]', function(char) return ESCAPES[char] or ("\\u%04x"):format(char:byte()) end) .. '"'
    elseif type(value) ~= "table" then
        return tostring(value)
    end
    local parts = {}
    if value.list then
        for i, item in ipairs(value.list) do parts[i] = json(item) end
        return "[" .. table.concat(parts, ",") .. "]"
    end
    for key, item in pairs(value) do parts[#parts + 1] = json(key) .. ":" .. json(item) end
    table.sort(parts) -- Lua's own order changes from run to run, and the window compares answers to see if the timeline changed
    return "{" .. table.concat(parts, ",") .. "}"
end

local function say(value)
    print("QC " .. json(value))
    io.stdout:flush()
end

-- Stops the job with a problem the window has a message for.
local function stop(problem) error({ problem = problem }, 0) end

---------------------------------------------------------------- time

-- Resolve gives most frame rates as a number, and drop-frame ones as text such as "29.97 DF".
local function clockOf(timeline)
    local setting = tostring(timeline:GetSetting("timelineFrameRate"))
    local rate = tonumber(setting:match("[%d.]+"))
    local whole = math.ceil(rate)
    -- Some drop-frame timelines say only "29.97", but their timecode always has a semicolon.
    local drops = setting:find("DF") or timeline:GetStartTimecode():find(";")
    return { rate = rate, whole = whole, dropped = drops and whole / 15 or 0 }
end

-- Drop-frame skips the first numbers of every minute except each tenth one.
local function toFrame(timecode, clock)
    local h, m, s, f = timecode:match("(%d+)%D(%d+)%D(%d+)%D(%d+)")
    local minutes = h * 60 + m
    return (minutes * 60 + s) * clock.whole + f - clock.dropped * (minutes - math.floor(minutes / 10))
end

local function toTimecode(frame, clock)
    if clock.dropped > 0 then
        local perMinute = clock.whole * 60 - clock.dropped
        local perTen = perMinute * 10 + clock.dropped
        local tens, rest = math.floor(frame / perTen), frame % perTen
        frame = frame + clock.dropped * 9 * tens
        if rest >= clock.whole * 60 then
            frame = frame + clock.dropped * (1 + math.floor((rest - clock.whole * 60) / perMinute))
        end
    end
    local seconds = math.floor(frame / clock.whole)
    return ("%02d:%02d:%02d%s%02d"):format(math.floor(seconds / 3600), math.floor(seconds / 60) % 60, seconds % 60,
        clock.dropped > 0 and ";" or ":", frame % clock.whole)
end

-- Right after titles go in, Resolve can say yes and leave the playhead where it was.
local function movePlayhead(timeline, frame, clock)
    for _ = 1, 10 do
        timeline:SetCurrentTimecode(toTimecode(frame, clock))
        if toFrame(timeline:GetCurrentTimecode(), clock) == frame then return true end
    end
    return false
end

---------------------------------------------------------------- reading the project

local function open()
    local resolve = Resolve and Resolve()
    if not resolve then stop("connect") end
    local project = resolve:GetProjectManager():GetCurrentProject()
    local timeline = project and project:GetCurrentTimeline()
    if not timeline then stop("timeline") end
    return resolve, project, timeline
end

local function findBin(folder, name)
    for _, child in ipairs(folder:GetSubFolderList() or {}) do
        local found = child:GetName() == name and child or findBin(child, name)
        if found then return found end
    end
end

local function templatesIn(project)
    local bin = findBin(project:GetMediaPool():GetRootFolder(), TEMPLATE_BIN)
    local templates = {}
    for _, clip in ipairs(bin and bin:GetClipList() or {}) do
        -- Titles are made by Resolve, so unlike sounds and footage they have no file.
        if clip:GetClipProperty("File Path") == "" and clip:GetClipProperty("Type"):find("Title") then
            templates[#templates + 1] = clip
        end
    end
    return templates
end

local function hasSubtitles(timeline)
    for index = 1, timeline:GetTrackCount("subtitle") do
        if #(timeline:GetItemListInTrack("subtitle", index) or {}) > 0 then return true end
    end
    return false
end

local function firstText(item)
    local comp = item:GetFusionCompCount() > 0 and item:GetFusionCompByIndex(1)
    return comp and comp:GetToolList(false, "TextPlus")[1], comp
end

-- Each caption carries a mark with where it was made and its words. A title without one is the user's own. So is a
-- copy they moved and gave other words, but not a caption they only moved or only reworded.
local function isOurs(item)
    local text, comp = firstText(item)
    local from, words = tostring(text and comp:GetData(TRACK_NAME)):match("^(%d+) (.*)$")
    return from and (tonumber(from) == item:GetStart() or words == text:GetInput("StyledText"))
end

-- The captions that are showing on tracks QuickCaptions made.
local function captionTracks(timeline)
    local found = {}
    for index = 1, timeline:GetTrackCount("video") do
        if timeline:GetTrackName("video", index) == TRACK_NAME and timeline:GetIsTrackEnabled("video", index) then
            local items, ours = timeline:GetItemListInTrack("video", index) or {}, {}
            for _, item in ipairs(items) do
                if item:GetClipEnabled() and isOurs(item) then ours[#ours + 1] = item end
            end
            found[#found + 1] = { index = index, count = #items, ours = ours }
        end
    end
    return found
end

local jobs = {}

function jobs.read()
    local _, project, timeline = open()
    local clock = clockOf(timeline)
    local tracks, templates = {}, {}
    for index = 1, timeline:GetTrackCount("subtitle") do
        local subtitles = {}
        for i, item in ipairs(timeline:GetItemListInTrack("subtitle", index) or {}) do
            subtitles[i] = { text = item:GetName(), from = item:GetStart(), to = item:GetEnd() }
        end
        tracks[index] = { name = timeline:GetTrackName("subtitle", index), on = timeline:GetIsTrackEnabled("subtitle", index), subtitles = { list = subtitles } }
    end
    if not hasSubtitles(timeline) then
        -- Captions that are here already can be made again without the subtitles they came from.
        local captions = {}
        for _, track in ipairs(captionTracks(timeline)) do
            for _, item in ipairs(track.ours) do
                captions[#captions + 1] = { text = firstText(item):GetInput("StyledText"), from = item:GetStart(), to = item:GetEnd() }
            end
        end
        if #captions > 0 then tracks = { { name = TRACK_NAME, on = true, made = true, subtitles = { list = captions } } } end
    end
    for i, clip in ipairs(templatesIn(project)) do templates[i] = clip:GetName() end

    -- In and Out count from the start of the timeline, and Out is the last frame inside.
    local marks = (timeline:GetMarkInOut() or {}).video or {}
    local range
    if marks["in"] and marks.out then
        range = { from = timeline:GetStartFrame() + marks["in"], to = timeline:GetStartFrame() + marks.out + 1 }
    end
    return {
        id = timeline:GetUniqueId(),
        name = timeline:GetName(),
        rate = clock.rate,
        width = tonumber(timeline:GetSetting("timelineResolutionWidth")),
        height = tonumber(timeline:GetSetting("timelineResolutionHeight")),
        tracks = { list = tracks },
        templates = { list = templates },
        range = range,
    }
end

---------------------------------------------------------------- making subtitles

-- Passes on how far Resolve is until it's done. False when it gave up.
local function finished(project, statusName)
    local shown
    local idle = 0
    while true do
        local status = project[statusName](project) or {}
        if status.Error or status.JobStatus == "Failed" or status.JobStatus == "Cancelled" then return false end
        if status.JobStatus == "Complete" then return true end
        -- Five seconds of nothing means it never started.
        idle = (status.JobStatus or "Inactive") == "Inactive" and idle + 1 or 0
        if idle == 10 then return false end
        local percent = status.CompletionPercentage
        if percent and percent ~= shown then say({ progress = percent }) end
        shown = percent
        bmd.wait(0.5)
    end
end

-- The same as Timeline > Create Subtitles from Audio. Only for a timeline that has none.
function jobs.subtitle(job)
    local resolve, project, timeline = open()
    if timeline:GetUniqueId() ~= job.timeline then stop("changed") end
    if hasSubtitles(timeline) then return { made = false } end
    -- Resolve refuses this on the Fusion and Deliver pages. After listening for words it also makes no subtitles
    -- until the page has changed once, so this always arrives at the Edit page from another one.
    local page = resolve:GetCurrentPage()
    resolve:OpenPage("media")
    resolve:OpenPage("edit")
    -- With a transcript on the timeline already, Resolve says it's done and makes no subtitles.
    timeline:GetMediaPoolItem():ClearTranscription(true)
    local fine = timeline:CreateSubtitlesFromAudio() and finished(project, "GetCreateSubtitlesFromAudioStatus")
    if page ~= "edit" then resolve:OpenPage(page) end
    if not fine or not hasSubtitles(timeline) then stop("speech") end
    return { made = true }
end

---------------------------------------------------------------- hearing words

function jobs.listen()
    local resolve, project, timeline = open()
    local clock = clockOf(timeline)
    local clip = timeline:GetMediaPoolItem()
    -- Resolve can't listen on the Color, Fusion and Deliver pages.
    local page = resolve:GetCurrentPage()
    if page ~= "edit" then resolve:OpenPage("edit") end
    -- A timeline keeps its old transcript after an edit until it is cleared.
    clip:ClearTranscription(true)
    local fine = clip:TranscribeAudio(false, true) and finished(project, "GetTranscribeAudioStatus")
    local transcript = fine and clip:GetTranscription(true) or {}
    if page ~= "edit" then resolve:OpenPage(page) end
    if not fine then stop("unheard") end

    local words = {}
    for _, segment in ipairs(transcript.segments or {}) do
        for _, word in ipairs(segment.words or {}) do
            local timed = (word.start or ""):find("%d") and (word["end"] or ""):find("%d")
            if timed and word.text ~= "(...)" then
                words[#words + 1] = { text = word.text, from = toFrame(word.start, clock), to = toFrame(word["end"], clock) }
            end
        end
    end
    return { words = { list = words } }
end

---------------------------------------------------------------- looks

-- What the window decides, so a look never brings its own.
local NOT_LOOK = {
    StyledText = true, Center = true, Start = true, End = true, Width = true, Height = true, Depth = true,
    UseFrameFormatSettings = true, GlobalIn = true, GlobalOut = true,
    VerticalTopCenterBottom = true, HorizontalLeftCenterRight = true, VerticalJustificationNew = true, HorizontalJustificationNew = true,
}

-- Keeps the plain values of the Text+ in some settings. Animated and connected ones belong to its old clip.
local function lookIn(settings)
    for _, tool in pairs(settings and settings.Tools or {}) do
        if type(tool) == "table" and tool.__ctor == "TextPlus" then
            local inputs = {}
            for name, input in pairs(tool.Inputs or {}) do
                if type(input) == "table" and input.Value ~= nil and not input.SourceOp and not input.Expression and not NOT_LOOK[name] then
                    inputs[name] = input
                end
            end
            return inputs
        end
    end
end

-- Templates can carry a banner in the Inspector: pictures in labels, buttons that open web pages, and the lines
-- between them. Everything else in there stays, because the template's other nodes read it.
local function isBanner(control)
    local words = tostring(control.LINKS_Name) .. tostring(control.BTNCS_Execute)
    local picture = control.INPID_InputControl == "LabelControl" and words:find("<img", 1, true)
    local link = control.INPID_InputControl == "ButtonControl" and (words:find("http", 1, true) or words:find("openurl", 1, true))
    return (picture or link) and true or false
end

local function dropBanner(text)
    local controls = text.UserControls
    local order, banner = {}, {}
    for name, control in pairs(controls or {}) do
        if type(control) == "table" then order[#order + 1] = name end
    end
    for i, name in ipairs(order) do
        local line = controls[name].INPID_InputControl == "SeparatorControl"
        local before, after = controls[order[i - 1]], controls[order[i + 1]]
        if isBanner(controls[name]) or line and (before and isBanner(before) or after and isBanner(after)) then banner[#banner + 1] = name end
    end
    if #banner == 0 then return text end

    -- The controls only go away with a refresh, which resets the shading and hands back a new node.
    local settings = text:SaveSettings()
    for _, tool in pairs(settings.Tools) do
        for name, input in pairs(type(tool) == "table" and tool.Inputs or {}) do
            -- Loading a connected input would cut its connection.
            if type(input) == "table" and input.SourceOp then tool.Inputs[name] = nil end
        end
        if type(tool) == "table" and tool.UserControls then
            for _, name in ipairs(banner) do tool.UserControls[name] = nil end
        end
    end
    for _, name in ipairs(banner) do controls[name] = nil end
    local ownSize = text:GetInput("UseFrameFormatSettings")
    text.UserControls = controls
    text = text:Refresh()
    text:LoadSettings(settings)
    text.UseFrameFormatSettings = ownSize
    return text
end

local function settingsFor(name, inputs)
    return { Tools = { [name] = { __ctor = "TextPlus", Inputs = inputs } } }
end

-- Loading settings makes the text node 320x240, so it goes back to the timeline's size afterwards.
local function wear(text, look)
    text:LoadSettings(settingsFor(text.Name, look))
    text.UseFrameFormatSettings = 1
end

-- The size and place of the text as you see it, with the clip's own zoom and position counted in.
-- shortcut: goes by the middle of the text, so text lined up by its top or side is a little off. Use its box if that comes up.
local function placeOf(item, text, timeline)
    local last = item:GetDuration() - 1 -- an animation has settled by then
    local center = text:GetInput("Center", last)
    local place = {}
    for i, axis in ipairs({ { "ZoomX", "Pan", "Width" }, { "ZoomY", "Tilt", "Height" } }) do
        local zoom, shift = item:GetProperty(axis[1]) or 1, item:GetProperty(axis[2]) or 0
        place[i] = 0.5 + (center[i] - 0.5) * zoom + shift / timeline:GetSetting("timelineResolution" .. axis[3])
    end
    return place, text:GetInput("Size", last) * (item:GetProperty("ZoomX") or 1)
end

-- How high the text on the timeline is, also after someone moved it by hand. The caption under the playhead comes
-- first, then any other Text+ there, then the first caption.
function jobs.height()
    local _, _, timeline = open()
    local at = toFrame(timeline:GetCurrentTimecode(), clockOf(timeline))
    local under, first
    for _, track in ipairs(captionTracks(timeline)) do
        for _, item in ipairs(track.ours) do
            first = first or item
            if item:GetStart() <= at and at < item:GetEnd() then under = item end
        end
    end
    local current = timeline:GetCurrentVideoItem()
    local item = under or (current and firstText(current) and current) or first
    return { height = item and placeOf(item, firstText(item), timeline)[2] }
end

function jobs.save(job)
    local _, _, timeline = open()
    local item = timeline:GetCurrentVideoItem()
    local text = item and firstText(item)
    if not text then stop("park") end
    local look = lookIn(text:SaveSettings())
    if look then
        local place, size = placeOf(item, text, timeline)
        look.Center, look.Size = { __ctor = "Input", Value = place }, { __ctor = "Input", Value = size }
    end
    if not look or not bmd.writefile(job.file, settingsFor("Look", look)) then stop("write") end
    return { saved = true }
end

---------------------------------------------------------------- captions

-- keys: { { frame, value }, ... } with frames counted from the start of the caption.
-- `kind` is "Linear", or "StepIn" to hold each value until the next key.
local function animate(comp, tool, input, keys, kind)
    local spline = comp:BezierSpline({})
    tool[input] = spline
    local table_of_keys = {}
    for _, key in ipairs(keys) do table_of_keys[key[1]] = { key[2], Flags = { [kind or "Linear"] = true } } end
    spline:SetKeyFrames(table_of_keys, true)
end

local function scaled(keys, factor)
    local result = {}
    for i, key in ipairs(keys) do result[i] = { key[1], key[2] * factor } end
    return result
end

local function valueAt(keys, frame)
    for i = 2, #keys do
        local from, to = keys[i - 1], keys[i]
        if frame < to[1] then return from[2] + (to[2] - from[2]) * (frame - from[1]) / (to[1] - from[1]) end
    end
    return keys[#keys][2]
end

-- Puts a node between the text and everything it goes to.
local function insertAfter(output, node, input)
    local targets = output:GetConnectedInputs()
    node[input] = output
    for _, target in pairs(targets) do target:ConnectTo(node.Output) end
end

-- The motion comes from animations.js, already as keyframes.
local function move(comp, text, motion, job)
    if motion.scale then
        if text.Size:GetConnectedOutput() or text.Size:GetExpression() then
            -- A template that already animates its size keeps doing so inside this.
            local transform = comp:AddTool("Transform", 3, 1)
            insertAfter(text.Output, transform, "Input")
            transform.Pivot = { job.across, job.height }
            animate(comp, transform, "Size", motion.scale)
        else
            animate(comp, text, "Size", scaled(motion.scale, text:GetInput("Size")))
        end
    end
    if motion.typed then animate(comp, text, "End", motion.typed) end
    if motion.color then
        text.Type1 = 0
        for part, input in ipairs({ "Red1", "Green1", "Blue1" }) do
            local keys = {}
            for i, key in ipairs(motion.color) do keys[i] = { key[1], key[2][part] } end
            animate(comp, text, input, keys)
        end
    end
    if motion.letters then
        local words = text:GetInput("StyledText")
        text.StyledText = comp:StyledTextFollower({})
        local follower = text.StyledText:GetConnectedOutput():GetTool()
        follower.Text = words
        follower.Order, follower.DelayType, follower.Delay = 0, 1, motion.letters.delay
        local path = comp:XYPath({})
        follower.CharacterOffset = path
        path = follower.CharacterOffset:GetConnectedOutput():GetTool()
        path.X = 0
        -- The path comes with its own spline, and putting another in its place loses the key at 0.
        for _, key in ipairs(motion.letters.rise) do path.Y[key[1]] = key[2] end
        for layer = 1, 8 do
            if text:GetInput("Enabled" .. layer) == 1 then
                animate(comp, follower, "Opacity" .. layer, scaled(motion.letters.opacity, text:GetInput("Opacity" .. layer)))
            end
        end
    end
end

-- A second Text+ on top that shows one word at a time in the highlight color. It follows the caption's
-- text, font, size and place, so editing or animating the caption keeps them together.
local FOLLOWED = { "Font", "Style" }
local FOLLOWED_NUMBERS = { "Size", "Center", "LineSpacing", "CharacterSpacing", "WordSpacing" }

local function highlight(comp, text, caption, motion, color)
    local lit = comp:AddTool("TextPlus", 1, 1)
    lit:SetAttrs({ TOOLS_Name = "Highlight" })
    wear(lit, lookIn(text:SaveSettings()))
    for _, input in ipairs(FOLLOWED) do lit[input]:SetExpression(("Text(%s.%s.Value)"):format(text.Name, input)) end
    for _, input in ipairs(FOLLOWED_NUMBERS) do lit[input]:SetExpression(("%s.%s"):format(text.Name, input)) end
    if motion.letters then
        -- The same modifier, so both layers of a letter move as one.
        lit.StyledText = text.StyledText:GetConnectedOutput()
    else
        lit.StyledText:SetExpression(("Text(%s.StyledText.Value)"):format(text.Name))
    end
    lit.VerticalJustificationNew, lit.HorizontalJustificationNew = CENTERED, CENTERED

    -- Only the fill. The caption underneath already has the outline, shadow or box.
    for layer = 2, 8 do lit["Enabled" .. layer] = 0 end
    lit.Enabled1, lit.Type1 = 1, 0
    lit.Red1, lit.Green1, lit.Blue1 = color[1], color[2], color[3]

    local first, last = { { 0, 0 } }, { { 0, 0 } }
    for i, word in ipairs(caption.words) do
        local frame = word.from - caption.from
        first[#first + 1], last[#last + 1] = { frame, word.first }, { frame, word.last }
        if motion.typed then
            -- Lights up only what has been typed so far.
            local next = caption.words[i + 1]
            for at = frame, (next and next.from or caption.to) - caption.from - 1 do
                last[#last + 1] = { at, math.max(word.first, math.min(word.last, valueAt(motion.typed, at))) }
            end
        end
    end
    animate(comp, lit, "Start", first, "StepIn")
    animate(comp, lit, "End", last, "StepIn")

    local merge = comp:AddTool("Merge", 2, 1)
    insertAfter(text.Output, merge, "Background")
    merge.Foreground = lit.Output
end

local function style(item, caption, job, look)
    local text, comp = firstText(item)
    if not text then stop("textless") end
    if job.preview then
        -- Remembers what the template looks like, for the window to draw. One caption is enough.
        bmd.writefile(job.preview, settingsFor("Look", lookIn(text:SaveSettings())))
        job.preview = nil
    end
    if job.template then text = dropBanner(text) end
    comp:Lock()
    if look then wear(text, look) end
    text.StyledText = caption.text
    text.Center = { job.across, job.height }
    text.VerticalJustificationNew, text.HorizontalJustificationNew = CENTERED, CENTERED
    text.VerticalTopCenterBottom, text.HorizontalLeftCenterRight = 0, 0
    local motion = caption.motion or {}
    move(comp, text, motion, job)
    if job.color then highlight(comp, text, caption, motion, job.color) end
    comp:SetData(TRACK_NAME, ("%d %s"):format(caption.from, caption.text))
    comp:Unlock()
    return text:GetInput("Font")
end

-- Titles can only be put in at the playhead, where they cut into the edit. So they go in after the end of the
-- timeline, one behind the other, and move into place from there.
local function placeTitles(timeline, captions, first, last, trackIndex, made)
    for i = first, last do
        made[i] = timeline:InsertFusionTitleIntoTimeline("Text+") or stop("title")
    end
    for i = first, last do
        local item, caption = made[i], captions[i]
        local length = caption.to - caption.from
        -- Shorter before moving and longer after, so it never runs over the title beside it.
        if length < item:GetDuration() then item:SetEnd(item:GetStart() + length) end
        item:SetPosition({ trackIndex = trackIndex, startFrame = caption.from })
        if item:GetEnd() ~= caption.to then item:SetEnd(caption.to) end
    end
end

local function placeTemplate(project, captions, first, last, trackIndex, template, made)
    for i = first, last do
        local caption = captions[i]
        local added = project:GetMediaPool():AppendToTimeline({ {
            mediaPoolItem = template, startFrame = 0, endFrame = caption.to - caption.from - 1,
            trackIndex = trackIndex, recordFrame = caption.from,
        } })
        made[i] = added and added[1] or stop("template")
        -- A template made at another frame rate comes out at another length.
        if made[i]:GetEnd() ~= caption.to then made[i]:SetEnd(caption.to) end
    end
end

local function hasFont(resolve, font)
    for family in pairs(resolve:Fusion().FontManager:GetFontList() or {}) do
        if family == font then return true end
    end
    return false
end

function jobs.generate(job)
    local resolve, project, timeline = open()
    if timeline:GetUniqueId() ~= job.timeline then stop("changed") end
    local look
    if job.look then
        look = lookIn(bmd.readstring(job.look)) or stop("look")
    end

    -- Titles only go in reliably on the Edit page. On the Deliver page the playhead can refuse to move.
    local page = resolve:GetCurrentPage()
    if page ~= "edit" then resolve:OpenPage("edit") end

    local clock = clockOf(timeline)
    local playhead = toFrame(timeline:GetCurrentTimecode(), clock)
    local marks = timeline:GetMarkInOut() or {}
    local older = captionTracks(timeline)
    local before = timeline:GetTrackCount("video")
    local made = {}

    local function putBack()
        timeline:ClearMarkInOut("all")
        for kind, mark in pairs(marks) do
            if mark["in"] or mark.out then timeline:SetMarkInOut(mark["in"], mark.out, kind) end
        end
        movePlayhead(timeline, playhead, clock)
        if page ~= "edit" then resolve:OpenPage(page) end
    end

    timeline:AddTrack("video")
    local trackIndex = before + 1
    if timeline:GetTrackCount("video") ~= trackIndex then
        putBack()
        stop("track")
    end

    local font
    local fine, problem = pcall(function()
        timeline:SetTrackName("video", trackIndex, TRACK_NAME)
        -- With In and Out set, a new title is squeezed in between them.
        timeline:ClearMarkInOut("all")
        local template
        if job.template then
            for _, clip in ipairs(templatesIn(project)) do template = template or (clip:GetName() == job.template and clip) end
            if not template then stop("template") end
        -- One frame past the end, because sound can end partway through a frame and would be cut there.
        elseif not movePlayhead(timeline, timeline:GetEndFrame() + 1, clock) then
            stop("title")
        end
        -- Resolve freezes for seconds when many titles go in at once, and one at a time is a lot slower.
        for first = 1, #job.captions, 10 do
            local last = math.min(first + 9, #job.captions)
            if template then
                placeTemplate(project, job.captions, first, last, trackIndex, template, made)
            else
                placeTitles(timeline, job.captions, first, last, trackIndex, made)
            end
            for i = first, last do
                local item, caption = made[i], job.captions[i]
                if item:GetStart() ~= caption.from or item:GetEnd() ~= caption.to then stop("place") end
                font = style(item, caption, job, look)
                item:SetClipColor("Green")
                say({ progress = i })
            end
        end
    end)
    if not fine then
        if #made > 0 then timeline:DeleteClips(made, false) end
        timeline:DeleteTrack("video", trackIndex)
        putBack()
        error(problem, 0)
    end

    -- The new captions replace the ones that were showing. Those are only switched off, never changed or deleted.
    if job.track then timeline:SetTrackEnable("subtitle", job.track, false) end
    for _, track in ipairs(older) do
        local replaced = {}
        for _, item in ipairs(track.ours) do
            if not job.range or item:GetStart() < job.range.to and item:GetEnd() > job.range.from then replaced[#replaced + 1] = item end
        end
        if #replaced > 0 and #replaced == track.count then
            timeline:SetTrackEnable("video", track.index, false)
        else
            -- Something of the user's own is on that track too, or captions outside In and Out, so it stays on.
            for _, item in ipairs(replaced) do item:SetClipEnabled(false) end
        end
    end
    putBack()
    return { made = #made, missingFont = not hasFont(resolve, font) and font or nil }
end

---------------------------------------------------------------- run

local function main()
    local job = loadstring("return " .. io.read("*a"))()
    local fine, answer = pcall(jobs[job.name], job)
    if fine then return say(answer) end
    if type(answer) == "table" and answer.problem then return say(answer) end
    -- Leaves out where the script is on this PC.
    say({ problem = "error", detail = tostring(answer):gsub("^.*%.lua\"?%]?:%d+: ", "") .. "" })
end

main()
