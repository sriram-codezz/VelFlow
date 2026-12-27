-- VelFlow Control Panel — VLC 3.0.x Lua Extension
-- Adds "VelFlow" directly inside VLC's menu (View -> VelFlow; macOS: VLC -> Extensions -> VelFlow).
-- SPDX-License-Identifier: LGPL-2.1-or-later

local dlg = nil
local w = {}

local SEP = package.config:sub(1, 1)

local MOTION_ITEMS = {
    { id = "motion", label = "Film & Video (motion)" },
    { id = "anime",  label = "Anime & Cartoons (anime)" },
    { id = "off",    label = "Off (HDR/color only)" },
}

local FPS_ITEMS = {
    { id = "0",   label = "Match screen (0)" },
    { id = "60",  label = "60 fps" },
    { id = "90",  label = "90 fps" },
    { id = "120", label = "120 fps" },
    { id = "144", label = "144 fps" },
    { id = "165", label = "165 fps" },
    { id = "240", label = "240 fps" },
}

local BACKEND_ITEMS = {
    { id = "auto",    label = "Auto (NvOFFRUC / VK_NV_OFA / VelFlow)" },
    { id = "vendor",  label = "Vendor HW (auto fallback)" },
    { id = "nvfruc",  label = "NVIDIA NvOFFRUC SDK (optional)" },
    { id = "velflow", label = "VelFlow v2.3 compute shaders" },
}

local UPSCALE_ITEMS = {
    { id = "auto", label = "Auto (RCAS 0.22)" },
    { id = "rcas", label = "RCAS Strong (0.35)" },
    { id = "off",  label = "Off" },
}

local HEIGHT_ITEMS = {
    { id = "1080", label = "1080p" },
    { id = "1440", label = "1440p" },
    { id = "2160", label = "2160p (4K)" },
}

local DEFAULTS = {
    ["smooth-enable"]     = true,
    ["smooth-motion"]     = "motion",
    ["smooth-fps"]        = "0",
    ["smooth-backend"]    = "auto",
    ["smooth-upscale"]    = "auto",
    ["smooth-sharpness"]  = "0.0",
    ["smooth-strength"]   = "1.0",
    ["smooth-max-height"] = "1440",
    ["smooth-hdr"]        = true,
    ["smooth-hdr-white"]  = "203",
    ["smooth-exposure"]   = "1.0",
    ["smooth-look"]       = "0.0",
    ["smooth-contrast"]   = "1.0",
    ["smooth-saturation"] = "1.0",
    ["smooth-shadows"]    = "0.0",
    ["smooth-nvfruc-dir"] = "",
}

local dd_maps = {
    motion  = {},
    fps     = {},
    backend = {},
    upscale = {},
    height  = {},
}

function descriptor()
    return {
        title = "VelFlow",
        version = "2.3.0",
        author = "VelFlow",
        url = "https://github.com/sriram-codezz/VelFlow",
        shortdesc = "VelFlow — Smooth Motion & HDR Panel",
        description = "In-app VLC control panel for VelFlow motion interpolation, " ..
                      "GPU frame-gen backend selection, RCAS adaptive sharpening, " ..
                      "and HDR/picture presets.",
        capabilities = { "input-listener" },
    }
end

local function trim(s)
    if s == nil then return "" end
    return (tostring(s):gsub("^%s+", ""):gsub("%s+$", ""))
end

local function clamp(n, lo, hi, fallback)
    local v = tonumber(n)
    if v == nil or v ~= v then return fallback end
    if v < lo then return lo end
    if v > hi then return hi end
    return v
end

local function fmt_num(n, decimals)
    if decimals == 0 then
        return string.format("%d", math.floor(n + 0.5))
    end
    return string.format("%." .. decimals .. "f", n)
end

local function escape_html(s)
    s = tostring(s or "")
    s = s:gsub("&", "&amp;")
    s = s:gsub("<", "&lt;")
    s = s:gsub(">", "&gt;")
    return s
end

local function cfg_get(key, fallback)
    local ok, val = pcall(vlc.config.get, key)
    if ok and val ~= nil then
        return val
    end
    return fallback
end

local function cfg_set(key, val)
    return pcall(vlc.config.set, key, val)
end

local function split_filters(str)
    local out = {}
    for tok in string.gmatch(str or "", "[^:]+") do
        local t = trim(tok)
        if t ~= "" then
            table.insert(out, t)
        end
    end
    return out
end

local function has_postproc(str)
    for _, t in ipairs(split_filters(str)) do
        if t == "postproc" then return true end
    end
    return false
end

local function filter_list_with(str, enabled)
    local out = {}
    local seen = false
    for _, t in ipairs(split_filters(str)) do
        if t == "postproc" then
            if enabled and not seen then
                table.insert(out, "postproc")
                seen = true
            end
        else
            table.insert(out, t)
        end
    end
    if enabled and not seen then
        table.insert(out, "postproc")
    end
    return table.concat(out, ":")
end

local function vlcrc_path()
    local ok, dir = pcall(vlc.config.configdir)
    if not ok or not dir or dir == "" then return nil end
    return dir .. SEP .. "vlcrc"
end

local function status_path()
    local ok, dir = pcall(vlc.config.cachedir)
    if not ok or not dir or dir == "" then return nil end
    return dir .. SEP .. "velflow.status"
end

local function read_status_text()
    local path = status_path()
    if not path then
        return "Status unavailable (VLC cache dir not found)."
    end
    local fp = io.open(path, "rb")
    if not fp then
        return "Waiting for video playback to detect GPU and active backend."
    end
    local txt = fp:read("*a") or ""
    fp:close()
    txt = trim(txt)
    if txt == "" then
        return "Waiting for video playback to detect GPU and active backend."
    end
    return txt
end

local function persist_vlcrc(updates)
    local path = vlcrc_path()
    if not path then return false end

    local lines = {}
    local fp = io.open(path, "rb")
    if fp then
        for line in fp:lines() do
            line = line:gsub("\r$", "")
            table.insert(lines, line)
        end
        fp:close()
    end

    local remaining = {}
    for k, v in pairs(updates) do
        remaining[k] = v
    end

    local active_idx = {}
    local comment_idx = {}
    for i, line in ipairs(lines) do
        local ak = line:match("^%s*([%w%-]+)%s*=")
        if ak and remaining[ak] ~= nil then
            active_idx[ak] = i
        else
            local ck = line:match("^%s*#%s*([%w%-]+)%s*=")
            if ck and remaining[ck] ~= nil then
                comment_idx[ck] = i
            end
        end
    end

    local replaced = {}
    for k, v in pairs(remaining) do
        local entry = k .. "=" .. tostring(v)
        if active_idx[k] then
            lines[active_idx[k]] = entry
            replaced[k] = true
        elseif comment_idx[k] then
            lines[comment_idx[k]] = entry
            replaced[k] = true
        end
    end

    local sorted_missing = {}
    for k in pairs(remaining) do
        if not replaced[k] then
            table.insert(sorted_missing, k)
        end
    end
    table.sort(sorted_missing)
    for _, k in ipairs(sorted_missing) do
        table.insert(lines, k .. "=" .. tostring(remaining[k]))
    end

    local out = io.open(path, "wb")
    if not out then return false end
    out:write(table.concat(lines, "\n") .. "\n")
    out:close()
    return true
end

local function read_current_state()
    local vf = tostring(cfg_get("video-filter", ""))
    local smooth_en = cfg_get("smooth-enable", true)
    local is_on = (smooth_en ~= false and smooth_en ~= 0 and smooth_en ~= "0")
                  and has_postproc(vf)

    return {
        enabled    = is_on,
        motion     = tostring(cfg_get("smooth-motion", DEFAULTS["smooth-motion"])),
        fps        = tostring(cfg_get("smooth-fps", DEFAULTS["smooth-fps"])),
        backend    = tostring(cfg_get("smooth-backend", DEFAULTS["smooth-backend"])),
        upscale    = tostring(cfg_get("smooth-upscale", DEFAULTS["smooth-upscale"])),
        sharpness  = fmt_num(clamp(cfg_get("smooth-sharpness", 0.0), 0.0, 1.0, 0.0), 2),
        strength   = fmt_num(clamp(cfg_get("smooth-strength", 1.0), 0.0, 1.0, 1.0), 2),
        max_height = tostring(cfg_get("smooth-max-height", DEFAULTS["smooth-max-height"])),
        hdr        = cfg_get("smooth-hdr", true) ~= false
                     and cfg_get("smooth-hdr", true) ~= 0,
        hdr_white  = fmt_num(clamp(cfg_get("smooth-hdr-white", 203), 80, 1000, 203), 0),
        exposure   = fmt_num(clamp(cfg_get("smooth-exposure", 1.0), 0.25, 4.0, 1.0), 2),
        look       = fmt_num(clamp(cfg_get("smooth-look", 0.0), 0.0, 1.0, 0.0), 2),
        contrast   = fmt_num(clamp(cfg_get("smooth-contrast", 1.0), 0.5, 1.5, 1.0), 2),
        saturation = fmt_num(clamp(cfg_get("smooth-saturation", 1.0), 0.0, 2.0, 1.0), 2),
        shadows    = fmt_num(clamp(cfg_get("smooth-shadows", 0.0), 0.0, 1.0, 0.0), 2),
        nvfruc_dir = tostring(cfg_get("smooth-nvfruc-dir", "")),
    }
end

-- VLC 3.0 dropdowns have no set_value(), so place the active choice first.
local function populate_dropdown(dd, map_name, items, current_id)
    dd:clear()
    local map = {}
    local idx = 1
    local matched = false
    for _, item in ipairs(items) do
        if item.id == current_id then
            dd:add_value(item.label, idx)
            map[idx] = item.id
            idx = idx + 1
            matched = true
            break
        end
    end
    if not matched and current_id and current_id ~= "" then
        dd:add_value(current_id .. " (custom)", idx)
        map[idx] = current_id
        idx = idx + 1
    end
    for _, item in ipairs(items) do
        if item.id ~= current_id then
            dd:add_value(item.label, idx)
            map[idx] = item.id
            idx = idx + 1
        end
    end
    dd_maps[map_name] = map
end

local function dropdown_id(dd, map_name, fallback)
    local ok, val = pcall(function() return dd:get_value() end)
    if ok and val and dd_maps[map_name][val] then
        return dd_maps[map_name][val]
    end
    return fallback
end

local function status_html(enabled, note)
    local badge_color = enabled and "#22c55e" or "#ef4444"
    local badge_text  = enabled and "ON" or "OFF"
    local raw = read_status_text():gsub("\r", "")
    local line_html = escape_html(raw):gsub("\n", "<br/>")
    local extra = ""
    if note and note ~= "" then
        extra = "<br/><span style='color:#93c5fd;'>" .. escape_html(note) .. "</span>"
    end
    return "<b>VelFlow</b> &nbsp;<span style='color:" .. badge_color .. ";'><b>[" ..
           badge_text .. "]</b></span><br/><small>" .. line_html .. "</small>" .. extra
end

local function refresh_status(note, enabled_override)
    if not dlg or not w.status then return end
    local enabled = enabled_override
    if enabled == nil then
        enabled = read_current_state().enabled
    end
    w.status:set_text(status_html(enabled, note))
    if w.toggle_btn then
        w.toggle_btn:set_text(enabled and "Turn OFF" or "Turn ON")
    end
    pcall(function() dlg:update() end)
end

local function reload_live_vout(enabled)
    local ok_v, vout = pcall(vlc.object.vout)
    if not ok_v or not vout then
        return false
    end
    local cur_vf = tostring(cfg_get("video-filter", ""))
    local without = filter_list_with(cur_vf, false)
    local target  = filter_list_with(cur_vf, enabled)

    local ok = true
    if enabled then
        -- Briefly detach postproc so VLC 3.0 re-opens smooth.c with new smooth-* config.
        local ok1 = pcall(vlc.var.set, vout, "video-filter", without)
        local ok2 = pcall(vlc.var.set, vout, "video-filter", target)
        ok = ok1 and ok2
    else
        ok = pcall(vlc.var.set, vout, "video-filter", without)
    end
    return ok
end

local function apply_state(st, note_prefix)
    local vf_next = filter_list_with(tostring(cfg_get("video-filter", "")), st.enabled)

    local numeric_fps = math.floor(clamp(st.fps, 0, 240, 0) + 0.5)
    local numeric_mh  = math.floor(clamp(st.max_height, 64, 4320, 1440) + 0.5)
    local numeric_hw  = math.floor(clamp(st.hdr_white, 80, 1000, 203) + 0.5)
    local f_strength  = clamp(st.strength, 0.0, 1.0, 1.0)
    local f_sharp     = clamp(st.sharpness, 0.0, 1.0, 0.0)
    local f_exp       = clamp(st.exposure, 0.25, 4.0, 1.0)
    local f_look      = clamp(st.look, 0.0, 1.0, 0.0)
    local f_con       = clamp(st.contrast, 0.5, 1.5, 1.0)
    local f_sat       = clamp(st.saturation, 0.0, 2.0, 1.0)
    local f_shd       = clamp(st.shadows, 0.0, 1.0, 0.0)
    local nvfruc_dir  = trim(st.nvfruc_dir)

    cfg_set("video-filter",      vf_next)
    cfg_set("smooth-enable",     st.enabled)
    cfg_set("smooth-motion",     st.motion)
    cfg_set("smooth-fps",        numeric_fps)
    cfg_set("smooth-backend",    st.backend)
    cfg_set("smooth-upscale",    st.upscale)
    cfg_set("smooth-sharpness",  f_sharp)
    cfg_set("smooth-strength",   f_strength)
    cfg_set("smooth-max-height", numeric_mh)
    cfg_set("smooth-hdr",        st.hdr)
    cfg_set("smooth-hdr-white",  numeric_hw)
    cfg_set("smooth-exposure",   f_exp)
    cfg_set("smooth-look",       f_look)
    cfg_set("smooth-contrast",   f_con)
    cfg_set("smooth-saturation", f_sat)
    cfg_set("smooth-shadows",    f_shd)
    cfg_set("smooth-nvfruc-dir", nvfruc_dir)

    local saved = persist_vlcrc({
        ["video-filter"]      = vf_next,
        ["smooth-enable"]     = st.enabled and "1" or "0",
        ["smooth-motion"]     = st.motion,
        ["smooth-fps"]        = tostring(numeric_fps),
        ["smooth-backend"]    = st.backend,
        ["smooth-upscale"]    = st.upscale,
        ["smooth-sharpness"]  = fmt_num(f_sharp, 2),
        ["smooth-strength"]   = fmt_num(f_strength, 2),
        ["smooth-max-height"] = tostring(numeric_mh),
        ["smooth-hdr"]        = st.hdr and "1" or "0",
        ["smooth-hdr-white"]  = tostring(numeric_hw),
        ["smooth-exposure"]   = fmt_num(f_exp, 2),
        ["smooth-look"]       = fmt_num(f_look, 2),
        ["smooth-contrast"]   = fmt_num(f_con, 2),
        ["smooth-saturation"] = fmt_num(f_sat, 2),
        ["smooth-shadows"]    = fmt_num(f_shd, 2),
        ["smooth-nvfruc-dir"] = nvfruc_dir,
    })

    local reloaded = reload_live_vout(st.enabled)
    local msg = note_prefix or "Applied"
    if reloaded then
        msg = msg .. " — live filter updated."
    elseif saved then
        msg = msg .. " — saved to vlcrc (applies on next video)."
    else
        msg = msg .. " — updated in session (could not write vlcrc)."
    end

    if w.enabled then w.enabled:set_checked(st.enabled) end
    if w.hdr then w.hdr:set_checked(st.hdr) end
    if w.strength then w.strength:set_text(fmt_num(f_strength, 2)) end
    if w.sharpness then w.sharpness:set_text(fmt_num(f_sharp, 2)) end
    if w.look then w.look:set_text(fmt_num(f_look, 2)) end
    if w.exposure then w.exposure:set_text(fmt_num(f_exp, 2)) end
    if w.contrast then w.contrast:set_text(fmt_num(f_con, 2)) end
    if w.saturation then w.saturation:set_text(fmt_num(f_sat, 2)) end
    if w.shadows then w.shadows:set_text(fmt_num(f_shd, 2)) end
    if w.hdr_white then w.hdr_white:set_text(tostring(numeric_hw)) end
    if w.nvfruc_dir then w.nvfruc_dir:set_text(nvfruc_dir) end

    populate_dropdown(w.motion,  "motion",  MOTION_ITEMS,  st.motion)
    populate_dropdown(w.fps,     "fps",     FPS_ITEMS,     tostring(numeric_fps))
    populate_dropdown(w.backend, "backend", BACKEND_ITEMS, st.backend)
    populate_dropdown(w.upscale, "upscale", UPSCALE_ITEMS, st.upscale)
    populate_dropdown(w.height,  "height",  HEIGHT_ITEMS,  tostring(numeric_mh))

    refresh_status(msg, st.enabled)
end

local function state_from_widgets()
    return {
        enabled    = w.enabled:get_checked(),
        motion     = dropdown_id(w.motion,  "motion",  DEFAULTS["smooth-motion"]),
        fps        = dropdown_id(w.fps,     "fps",     DEFAULTS["smooth-fps"]),
        backend    = dropdown_id(w.backend, "backend", DEFAULTS["smooth-backend"]),
        upscale    = dropdown_id(w.upscale, "upscale", DEFAULTS["smooth-upscale"]),
        max_height = dropdown_id(w.height,  "height",  DEFAULTS["smooth-max-height"]),
        strength   = w.strength:get_text(),
        sharpness  = w.sharpness:get_text(),
        hdr        = w.hdr:get_checked(),
        hdr_white  = w.hdr_white:get_text(),
        exposure   = w.exposure:get_text(),
        look       = w.look:get_text(),
        contrast   = w.contrast:get_text(),
        saturation = w.saturation:get_text(),
        shadows    = w.shadows:get_text(),
        nvfruc_dir = w.nvfruc_dir:get_text(),
    }
end

local function on_toggle()
    local st = state_from_widgets()
    st.enabled = not st.enabled
    apply_state(st, st.enabled and "VelFlow enabled" or "VelFlow disabled")
end

local function on_apply()
    apply_state(state_from_widgets(), "Settings applied")
end

local function on_preset_film()
    local st = state_from_widgets()
    st.enabled = true
    st.motion = "motion"
    st.strength = "1.00"
    st.upscale = "auto"
    st.sharpness = "0.00"
    st.look = "0.00"
    st.contrast = "1.00"
    st.saturation = "1.00"
    st.shadows = "0.00"
    apply_state(st, "Preset: Smooth Film")
end

local function on_preset_anime()
    local st = state_from_widgets()
    st.enabled = true
    st.motion = "anime"
    st.strength = "1.00"
    st.upscale = "auto"
    st.sharpness = "0.00"
    st.look = "0.15"
    st.contrast = "1.05"
    st.saturation = "1.12"
    st.shadows = "0.05"
    apply_state(st, "Preset: Anime Clean")
end

local function on_preset_hdr()
    local st = state_from_widgets()
    st.enabled = true
    st.look = "0.55"
    st.contrast = "1.12"
    st.saturation = "1.20"
    st.shadows = "0.15"
    st.upscale = "rcas"
    st.sharpness = "0.00"
    apply_state(st, "Preset: HDR Glow")
end

local function on_reset()
    local st = {
        enabled    = true,
        motion     = "motion",
        fps        = "0",
        backend    = "auto",
        upscale    = "auto",
        sharpness  = "0.00",
        strength   = "1.00",
        max_height = "1440",
        hdr        = true,
        hdr_white  = "203",
        exposure   = "1.00",
        look       = "0.00",
        contrast   = "1.00",
        saturation = "1.00",
        shadows    = "0.00",
        nvfruc_dir = "",
    }
    apply_state(st, "Defaults restored")
end

local function on_refresh()
    refresh_status("Status refreshed.")
end

local function on_close()
    if dlg then
        pcall(function() dlg:hide() end)
    end
    vlc.deactivate()
end

local function build_dialog()
    local st = read_current_state()
    dlg = vlc.dialog("VelFlow")

    -- Row 1: status banner
    w.status = dlg:add_html(status_html(st.enabled, nil), 1, 1, 4, 1)

    -- Row 2: master enable + quick toggle + refresh
    w.enabled = dlg:add_check_box("Enable VelFlow (Motion & HDR)", st.enabled, 1, 2, 2, 1)
    w.toggle_btn = dlg:add_button(st.enabled and "Turn OFF" or "Turn ON", on_toggle, 3, 2, 1, 1)
    dlg:add_button("Refresh", on_refresh, 4, 2, 1, 1)

    -- Row 3: one-click presets
    dlg:add_button("Smooth Film", on_preset_film,  1, 3, 1, 1)
    dlg:add_button("Anime Clean", on_preset_anime, 2, 3, 1, 1)
    dlg:add_button("HDR Glow",    on_preset_hdr,   3, 3, 1, 1)
    dlg:add_button("Reset",       on_reset,        4, 3, 1, 1)

    -- Row 4: motion & target FPS
    dlg:add_label("Motion Mode", 1, 4, 1, 1)
    w.motion = dlg:add_dropdown(2, 4, 1, 1)
    populate_dropdown(w.motion, "motion", MOTION_ITEMS, st.motion)
    dlg:add_label("Target FPS", 3, 4, 1, 1)
    w.fps = dlg:add_dropdown(4, 4, 1, 1)
    populate_dropdown(w.fps, "fps", FPS_ITEMS, st.fps)

    -- Row 5: GPU backend & sharpening preset
    dlg:add_label("GPU Backend", 1, 5, 1, 1)
    w.backend = dlg:add_dropdown(2, 5, 1, 1)
    populate_dropdown(w.backend, "backend", BACKEND_ITEMS, st.backend)
    dlg:add_label("Sharpening", 3, 5, 1, 1)
    w.upscale = dlg:add_dropdown(4, 5, 1, 1)
    populate_dropdown(w.upscale, "upscale", UPSCALE_ITEMS, st.upscale)

    -- Row 6: strength & sharpness
    dlg:add_label("Strength (0–1)", 1, 6, 1, 1)
    w.strength = dlg:add_text_input(st.strength, 2, 6, 1, 1)
    dlg:add_label("Sharpness (0–1)", 3, 6, 1, 1)
    w.sharpness = dlg:add_text_input(st.sharpness, 4, 6, 1, 1)

    -- Row 7: max height & HDR->SDR toggle
    dlg:add_label("Max Height", 1, 7, 1, 1)
    w.height = dlg:add_dropdown(2, 7, 1, 1)
    populate_dropdown(w.height, "height", HEIGHT_ITEMS, st.max_height)
    w.hdr = dlg:add_check_box("Convert HDR to SDR", st.hdr, 3, 7, 2, 1)

    -- Row 8: HDR look & exposure
    dlg:add_label("HDR Look (0–1)", 1, 8, 1, 1)
    w.look = dlg:add_text_input(st.look, 2, 8, 1, 1)
    dlg:add_label("Exposure (0.25–4)", 3, 8, 1, 1)
    w.exposure = dlg:add_text_input(st.exposure, 4, 8, 1, 1)

    -- Row 9: contrast & saturation
    dlg:add_label("Contrast (0.5–1.5)", 1, 9, 1, 1)
    w.contrast = dlg:add_text_input(st.contrast, 2, 9, 1, 1)
    dlg:add_label("Saturation (0–2)", 3, 9, 1, 1)
    w.saturation = dlg:add_text_input(st.saturation, 4, 9, 1, 1)

    -- Row 10: shadow lift & SDR white
    dlg:add_label("Shadow Lift (0–1)", 1, 10, 1, 1)
    w.shadows = dlg:add_text_input(st.shadows, 2, 10, 1, 1)
    dlg:add_label("SDR White (nits)", 3, 10, 1, 1)
    w.hdr_white = dlg:add_text_input(st.hdr_white, 4, 10, 1, 1)

    -- Row 11: optional NvOFFRUC folder
    dlg:add_label("NvOFFRUC Dir", 1, 11, 1, 1)
    w.nvfruc_dir = dlg:add_text_input(st.nvfruc_dir, 2, 11, 3, 1)

    -- Row 12: actions
    dlg:add_button("Apply & Save", on_apply, 1, 12, 2, 1)
    dlg:add_button("Close",        on_close, 3, 12, 2, 1)

    -- Row 13: note
    dlg:add_label(
        "Tip: Sharpness 0 uses the Sharpening preset default (auto 0.22 / RCAS 0.35). " ..
        "NvOFFRUC uses 8-bit SDR only.",
        1, 13, 4, 1
    )

    dlg:show()
end

function activate()
    build_dialog()
end

function input_changed()
    refresh_status(nil)
end

function close()
    dlg = nil
    w = {}
    vlc.deactivate()
end

function deactivate()
    if dlg then
        pcall(function() dlg:delete() end)
        dlg = nil
    end
    w = {}
end
