-- fake UE4SS world for PalstarBridge
local OUTDIR = "C:\\Users\\x\\AppData\\Local"
FS = {}
io = io or {}
io.open = function(p, mode)
  if p:find("Palstar\\") == nil and p:find("Mods") == nil then return nil end
  local buf = {}
  return { write = function(self, s) buf[#buf + 1] = s end, close = function() FS[p] = table.concat(buf) end }
end
os.remove = function(p) FS[p] = nil; return true end
os.rename = function(a, b) if FS[a] == nil then return nil end; FS[b] = FS[a]; FS[a] = nil; return true end
os.getenv = function(k) if k == "LOCALAPPDATA" then return OUTDIR end end
os.execute = function() return true end
local function obj(t) t.IsValid = function() return true end; return t end
local function vec(x, y, z) return { X = x, Y = y, Z = z } end
local pawn = obj({ K2_GetActorLocation = function() return vec(-167230, 96430, 500) end,
  K2_GetActorRotation = function() return { Yaw = 10 } end })
local pc = obj({ Pawn = pawn, bShowMouseCursor = false,
  IsLocalPlayerController = function() return true end,
  GetControlRotation = function() return { Yaw = 42.5 } end,
  GetFName = function() return { ToString = function() return "PalPlayerController_0" end } end })
local enum = obj({ ForEachName = function(self, cb) cb("EPalLocationType::FastTravel", 1); cb("EPalLocationType::CustomMarker", 2) end })
local points = {
  obj({ GetLocation = function() return vec(1000, 2000) end, GetType = function() return 1 end }),
  obj({ GetLocation = function() return vec(0, 0) end, GetType = function() return 2 end }),
  obj({ GetLocation = function() return vec(-5, 7) end, GetType = function() return 2 end }),
  obj({ GetLocation = function() error("boom") end, GetType = function() return 2 end }),
}
function FindAllOf(n) if n == "PlayerController" then return { pc } elseif n == "PalLocationPoint" then return points end end
function StaticFindObject() return enum end
local loop
function LoopInGameThreadWithDelay(ms, fn) loop = fn end
dofile(MOD)
for i = 1, 3 do loop() end
RESULT = FS
