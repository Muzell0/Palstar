-- Palstar Bridge: tells the Palstar overlay where you are.
--
-- A few times a second it reads the local player's position and facing,
-- plus the map's location points (fast travel, your custom markers...),
-- and writes them as JSON to:
--   %LOCALAPPDATA%\Palstar\live.json            (normally)
--   <Palworld>\Mods\PalstarBridge.live.json     (if LOCALAPPDATA can't be read)
--
-- It only reads. It never changes the game, the save or other players.
--
-- Safety pattern (from PalNav by jacob-sabella, MIT): no game object is kept
-- past the tick that found it; only numbers and strings are stored. Every
-- engine call goes through pcall, and errors are logged at most once a minute.

local VERSION = "1.0.0"
local TICK_MS = 250          -- position updates
local POINTS_EVERY = 3.0     -- seconds between location-point sweeps
local MAX_POINTS = 300

local function log(msg) pcall(print, "[PalstarBridge] " .. tostring(msg) .. "\n") end

local seen = {}
local function report(label, err)
    local now = os.clock()
    local s = seen[label]
    if s and now - s < 60 then return end
    seen[label] = now
    log("error in " .. label .. " (handled): " .. tostring(err))
end

local function get(fn, ...)
    local ok, v = pcall(fn, ...)
    if ok then return v end
    return nil
end

local function alive(o)
    if o == nil then return false end
    local ok, v = pcall(function() return o:IsValid() end)
    return ok and v == true
end

-- ------------------------------------------------------------------
-- where to write
-- ------------------------------------------------------------------
local function dirExists(p)
    local f = io.open(p .. "\\.palstar-probe", "w")
    if f then f:close(); os.remove(p .. "\\.palstar-probe"); return true end
    return false
end

local OUT
do
    local la = get(os.getenv, "LOCALAPPDATA")
    if type(la) == "string" and la ~= "" then
        local dir = la .. "\\Palstar"
        if not dirExists(dir) then pcall(os.execute, 'mkdir "' .. dir .. '" >nul 2>nul') end
        if dirExists(dir) then OUT = dir .. "\\live.json" end
    end
    -- the game runs from Pal\Binaries\Win64
    OUT = OUT or "..\\..\\..\\Mods\\PalstarBridge.live.json"
    log("v" .. VERSION .. " writing to " .. OUT)
end

-- ------------------------------------------------------------------
-- tiny JSON writer (numbers, strings, booleans, arrays, objects)
-- ------------------------------------------------------------------
local function esc(s)
    return (s:gsub('[%c"\\]', function(c)
        if c == '"' then return '\\"' elseif c == "\\" then return "\\\\" end
        return string.format("\\u%04x", c:byte())
    end))
end

local function num(n)
    if type(n) ~= "number" or n ~= n or n == math.huge or n == -math.huge then return "0" end
    return string.format("%.1f", n)
end

-- ------------------------------------------------------------------
-- reading the game
-- ------------------------------------------------------------------
local function rIsLocal(pc) return pc:IsLocalPlayerController() end
local function rPawn(pc) return pc.Pawn end
local function rK2Pawn(pc) return pc:K2_GetPawn() end
local function rLoc(a) local v = a:K2_GetActorLocation(); return { v.X, v.Y, v.Z } end
local function rCtrlYaw(pc) return pc:GetControlRotation().Yaw end
local function rActorYaw(a) return a:K2_GetActorRotation().Yaw end
local function rCursor(pc) return pc.bShowMouseCursor end
local function rName(o) return o:GetFName():ToString() end

local function controller()
    local list = get(FindAllOf, "PlayerController")
    if type(list) ~= "table" then return nil end
    local fallback
    for _, c in ipairs(list) do
        if alive(c) then
            local n = get(rName, c)
            if n == nil or n:sub(1, 9) ~= "Default__" then
                if get(rIsLocal, c) == true then return c end
                fallback = fallback or c
            end
        end
    end
    return fallback
end

local function readPlayer()
    local pc = controller()
    if pc == nil then return nil end
    local p = get(rPawn, pc)
    if not alive(p) then p = get(rK2Pawn, pc) end
    if not alive(p) then return nil end
    local loc = get(rLoc, p)
    if type(loc) ~= "table" or type(loc[1]) ~= "number" then return nil end
    local yaw = get(rCtrlYaw, pc)
    if type(yaw) ~= "number" then yaw = get(rActorYaw, p) end
    return { x = loc[1], y = loc[2], z = loc[3] or 0, yaw = yaw or 0, inMenu = get(rCursor, pc) == true }
end

-- EPalLocationType value -> name, read once from the engine
local typeNames
local function loadTypeNames()
    if typeNames ~= nil then return typeNames end
    typeNames = false
    local e = get(StaticFindObject, "/Script/Pal.EPalLocationType")
    if alive(e) then
        local t, n = {}, 0
        pcall(function()
            e:ForEachName(function(name, value)
                local s = type(name) == "string" and name or name:ToString()
                t[tonumber(value) or -1] = s:match("::(.+)$") or s
                n = n + 1
            end)
        end)
        if n > 0 then typeNames = t end
    end
    return typeNames
end

local function rPtLoc(o) local v = o:GetLocation(); return { v.X, v.Y } end
local function rPtType(o) return o:GetType() end

local points, pointsAt = {}, -1e9
local function sweepPoints()
    local out = {}
    local list = get(FindAllOf, "PalLocationPoint")
    if type(list) ~= "table" then return out end
    local names = loadTypeNames()
    for _, o in ipairs(list) do
        if #out >= MAX_POINTS then break end
        if alive(o) then
            local loc = get(rPtLoc, o)
            if type(loc) == "table" and type(loc[1]) == "number" and not (loc[1] == 0 and loc[2] == 0) then
                local t = get(rPtType, o)
                local kind = (names and t and names[tonumber(t)]) or "Point"
                out[#out + 1] = { x = loc[1], y = loc[2], kind = kind }
            end
        end
    end
    return out
end

-- ------------------------------------------------------------------
-- writing
-- ------------------------------------------------------------------
local function write(text)
    local tmp = OUT .. ".tmp"
    local f = io.open(tmp, "w")
    if not f then return false end
    f:write(text)
    f:close()
    -- Windows rename won't replace a file, so remove it first. Palstar
    -- skips a tick if it looks in between.
    os.remove(OUT)
    if not os.rename(tmp, OUT) then
        local g = io.open(OUT, "w")
        if g then g:write(text); g:close() end
    end
    return true
end

local function tick()
    local p = readPlayer()
    if p == nil then return end -- menus, loading screens: Palstar marks the file stale
    local now = os.clock()
    if now - pointsAt >= POINTS_EVERY then
        local ok, list = pcall(sweepPoints)
        if ok then points = list else report("points", list) end
        pointsAt = now
    end
    local parts = {}
    for i, m in ipairs(points) do
        parts[i] = '{"x":' .. num(m.x) .. ',"y":' .. num(m.y) .. ',"kind":"' .. esc(m.kind) .. '"}'
    end
    local text = '{"v":1,"t":' .. os.time() .. ',"bridge":"' .. VERSION .. '"'
        .. ',"player":{"x":' .. num(p.x) .. ',"y":' .. num(p.y) .. ',"z":' .. num(p.z) .. ',"yaw":' .. num(p.yaw) .. '}'
        .. ',"inMenu":' .. tostring(p.inMenu)
        .. ',"markers":[' .. table.concat(parts, ",") .. ']}'
    write(text)
end

local function safeTick()
    local ok, err = pcall(tick)
    if not ok then report("tick", err) end
    return false -- keep looping
end

if LoopInGameThreadWithDelay then
    LoopInGameThreadWithDelay(TICK_MS, safeTick)
else
    local pending = false
    local function run() safeTick(); pending = false end
    LoopAsync(TICK_MS, function()
        if not pending then
            pending = true
            if not pcall(ExecuteInGameThread, run) then pending = false end
        end
        return false
    end)
end
