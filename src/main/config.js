'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  lang: '', // '' = follow system language
  wallpaper: 'petals', // petals | aurora | dusk | ocean | custom | skin
  customWallpaper: '',
  uiScale: 1,
  startFullscreen: false,
  windowPreset: 'phone', // phone | tablet | desktop
  flexDisplay: true,
  imePolicy: 'hide', // hide | local | fallback
  keepAppsOnClose: false,
  videoCodec: 'h264', // h264 | h265
  bitRateMbps: 8,
  maxFps: 60,
  mirrorMaxSize: 1600,
  appMaxSize: 1920,
  audioOnConnect: false,
  audioDup: false,
  stayAwake: true,
  keepActive: true,
  screenOffOnConnect: false,
  fetchIcons: true,
  adbPath: '',
  serverPath: '',
  scrcpyPath: '',
  pinnedTaskbar: [],
  pinnedDesktop: ['__mirror__'],
  desktopLayout: {}, // pkg -> { x, y } as fractions of the desktop
  widgetLayout: {}, // widget -> { x, y }
  lastSerial: '',
  widgets: { search: true, clock: true, media: true },
  gameHints: true,
  openMode: 'window', // window | native
  skin: '', // active skin id ('' = TT Desk default look)
  skinWallpaper: null, // { id, file, dark } when wallpaper === 'skin'
  skinSources: [], // community catalogs added by the user: [{ url, addedAt }]
  taskbarPos: 'auto', // auto (the skin's choice, else bottom) | bottom | top | left | right
  taskbarItems: null, // null = default; { start: [ids], center: [ids], end: [ids], hidden: [ids] }
  widgetScale: {}, // widget -> size factor (0.6 to 1.8)
  clock: { format: 'auto', seconds: false, date: true, widget: 'auto' }, // format auto|12|24, widget auto|analog|digital
  drawerPinned: [], // packages pinned to the top of the app list, in order
  drawerOrder: [], // packages in the order the user dragged them to
  gaming: null, // { serial, timeoutMs, pkgs: [] } while gaming mode is on (to undo it afterwards)
  skinMode: 'auto', // auto (follow the computer) | light | dark, for skins that have both looks
  glassLevel: 50, // 0 = clearest glass, 50 = as the skin was designed, 100 = solid
};

class JsonStore {
  constructor(file, defaults) {
    this.file = file;
    this.defaults = defaults;
    this.data = null;
  }

  load() {
    if (this.data) return this.data;
    try {
      this.data = { ...this.defaults, ...JSON.parse(fs.readFileSync(this.file, 'utf8')) };
    } catch {
      this.data = { ...this.defaults };
    }
    return this.data;
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }

  get() {
    return this.load();
  }

  set(patch) {
    this.load();
    Object.assign(this.data, patch);
    this.save();
    return this.data;
  }
}

function createStores(userDataDir) {
  return {
    settings: new JsonStore(path.join(userDataDir, 'settings.json'), DEFAULTS),
    profiles: new JsonStore(path.join(userDataDir, 'game-profiles.json'), {}),
  };
}

module.exports = { createStores, DEFAULTS, JsonStore };
