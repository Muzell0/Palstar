// The bridge between the windows and the main process. Windows get
// window.palstar and nothing else from Node.
const { contextBridge, ipcRenderer } = require('electron');

const on = (ch) => (fn) => {
  const h = (_e, ...a) => fn(...a);
  ipcRenderer.on(ch, h);
  return () => ipcRenderer.removeListener(ch, h);
};

contextBridge.exposeInMainWorld('palstar', {
  settings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  findWorlds: () => ipcRenderer.invoke('world:find'),
  loadWorld: (folder) => ipcRenderer.invoke('world:load', folder),
  pickWorld: () => ipcRenderer.invoke('world:pick'),
  world: () => ipcRenderer.invoke('world:get'),
  live: () => ipcRenderer.invoke('live:get'),
  modStatus: () => ipcRenderer.invoke('mod:status'),
  installMod: () => ipcRenderer.invoke('mod:install'),
  pickMapImage: () => ipcRenderer.invoke('map:pickImage'),
  mapImage: () => ipcRenderer.invoke('map:image'),
  info: () => ipcRenderer.invoke('app:info'),
  checkUpdates: () => ipcRenderer.invoke('app:checkUpdates'),
  closeSearch: () => ipcRenderer.send('search:close'),
  openHub: (module, preset) => ipcRenderer.send('hub:open', module, preset),
  openExternal: (url) => ipcRenderer.send('open:external', url),
  planChanged: () => ipcRenderer.send('plan:changed'),
  onSearchOpen: on('search:open'),
  onWidgetToggle: on('widget:toggle'),
  onGoto: on('hub:goto'),
  onWorldLoading: on('world:loading'),
  onWorld: on('world:loaded'),
  onWorldError: on('world:error'),
  onLive: on('live:state'),
  onPlanChanged: on('plan:changed'),
  onHotkeysFailed: on('hotkeys:failed'),
});
