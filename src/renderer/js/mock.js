// Demo device used when TT Desk runs without a phone (demo mode / browser preview).
export function createMock() {
  const listeners = new Map();
  const emit = (ch, p) => (listeners.get(ch) || []).forEach((cb) => cb(p));
  let settings = {
    lang: '', wallpaper: 'petals', uiScale: 1, startFullscreen: false, windowPreset: 'phone', flexDisplay: true,
    imePolicy: 'hide', keepAppsOnClose: false, videoCodec: 'h264', bitRateMbps: 8, maxFps: 60, mirrorMaxSize: 1600,
    audioOnConnect: false, audioDup: false, stayAwake: true, keepActive: true, screenOffOnConnect: false, fetchIcons: true,
    pinnedTaskbar: ['com.android.chrome', 'com.spotify.music', 'com.whatsapp'], pinnedDesktop: ['__mirror__', 'com.android.settings', 'com.google.android.youtube', 'com.pubg.imobile'],
    widgets: { search: true, clock: true, media: true }, gameHints: true, openMode: 'window', desktopLayout: {}, widgetLayout: {},
  };
  let profiles = {};
  const demoKeys = []; // T07b demo stream keys (memory only)
  const demoSessions = new Set(); // T08a: open demo windows (for the live check)
  const demoPerf = { n: 0 };
  const demoLive = { check: null, state: null, timer: 0 };
  const now = Date.now();
  const apps = [
    ['Camera', 'com.sec.android.app.camera', true], ['Settings', 'com.android.settings', true], ['Clock', 'com.sec.android.app.clockpackage', true],
    ['Calculator', 'com.sec.android.app.popupcalculator', true], ['Calendar', 'com.samsung.android.calendar', true], ['Contacts', 'com.samsung.android.app.contacts', true],
    ['Phone', 'com.samsung.android.dialer', true], ['Messages', 'com.samsung.android.messaging', true], ['Gallery', 'com.sec.android.gallery3d', true],
    ['My Files', 'com.sec.android.app.myfiles', true], ['Play Store', 'com.android.vending', true], ['Chrome', 'com.android.chrome', true],
    ['YouTube', 'com.google.android.youtube', true], ['Gmail', 'com.google.android.gm', true], ['Maps', 'com.google.android.apps.maps', true],
    ['Spotify', 'com.spotify.music', false], ['WhatsApp', 'com.whatsapp', false], ['Netflix', 'com.netflix.mediaclient', false],
    ['Instagram', 'com.instagram.android', false], ['PUBG MOBILE', 'com.pubg.imobile', false], ['Call of Duty', 'com.activision.callofduty.shooter', false],
    ['Kodi', 'org.xbmc.kodi', false], ['ChatGPT', 'com.openai.chatgpt', false], ['CapCut', 'com.lemon.lvoverseas', false],
    ['Notes', 'com.samsung.android.app.notes', true], ['Weather', 'com.sec.android.daemonapp', true],
  ].map(([name, pkg, system]) => ({ name, pkg, system, icon: null }));

  const handlers = {
    'tools:detect': () => ({ adb: '/demo/adb', adbVersion: '1.0.41', server: '/demo/scrcpy-server', serverStatus: 'ok', serverVersion: '5.0.1', scrcpy: null, scrcpyVersion: null, platform: 'demo' }),
    'tools:download': () => ({ errors: [] }),
    'tools:choose': () => handlers['tools:detect'](),
    'devices:list': () => ({ adb: true, devices: [
      { serial: 'DEMO-S24', state: 'device', model: 'Galaxy S24', product: 'demo', transport: 'usb' },
      { serial: '192.168.1.30:5555', state: 'device', model: 'HK1 X3', product: 'demo', transport: 'wifi' },
    ] }),
    'device:info': (serial) => (serial.includes('192.168')
      ? { manufacturer: 'Amlogic', model: 'HK1 X3', android: '9', sdk: 28, width: 1920, height: 1080, density: 240, isTv: true, canWindows: false, canAudio: false }
      : { manufacturer: 'samsung', model: 'Galaxy S24', android: '15', sdk: 35, width: 1080, height: 2340, density: 450, isTv: false, canWindows: true, canAudio: true }),
    'device:battery': () => ({ level: 72, charging: true, full: false, plugged: true, present: true }),
    // TT Desk Gaming demo capabilities (a Snapdragon phone and a 32-bit TV box)
    'device:caps': (serial) => (serial.includes('192.168')
      ? { manufacturer: 'Amlogic', model: 'HK1 X3', soc: { manufacturer: null, model: null, platform: 'sm1', hardware: 'amlogic' }, abis: ['armeabi-v7a', 'armeabi'], arm64: false, sdk: 28, release: '9', ramMB: 3794, gpu: { vendor: 'mali', renderer: 'ARM, Mali-G31', modelNumber: 31 }, vulkan: { supported: false, version: null, level: null }, armv81: null, storage: { totalMB: 25600, freeMB: 22323 }, packages: [] }
      : { manufacturer: 'samsung', model: 'Galaxy S24', soc: { manufacturer: 'QTI', model: 'SM8650', platform: 'pineapple', hardware: 'qcom' }, abis: ['arm64-v8a'], arm64: true, sdk: 35, release: '15', ramMB: 7476, gpu: { vendor: 'adreno', renderer: 'Qualcomm, Adreno (TM) 750', modelNumber: 750 }, vulkan: { supported: true, version: { major: 1, minor: 3, patch: 0 }, level: 1 }, armv81: true, storage: { totalMB: 230000, freeMB: 120000 }, packages: ['come.nanodata.armsx2', 'aenu.ax360e.free', 'aenu.aps3e', 'com.playstation.remoteplay'] }),
    // TT Desk Gaming demo game scan: invented titles and file names (no real games), one demo BIOS file
    'games:scan': (serial) => (serial.includes('192.168')
      ? { consoles: { ps2: [], ps3: [], xbox: [], x360: [] }, bios: { ps2: [] }, firmware: { ps3: [] }, skipped: { ps1: 0, ps3: 0, other: 0, unreadable: 0, limit: 0 }, scannedAt: new Date().toISOString() }
      : { scannedAt: new Date().toISOString(), skipped: { ps1: 1, ps3: 0, other: 2, unreadable: 0, limit: 0 },
        bios: { ps2: [{ path: '/sdcard/PS2/bios/demo-bios.bin', size: 4194304, name: 'demo-bios.bin' }] },
        firmware: { ps3: [{ path: '/sdcard/PS3/UPDATE/PS3UPDAT.PUP', size: 209715200, name: 'PS3UPDAT.PUP', version: '4.93' }] },
        consoles: {
          ps2: [
            { path: '/sdcard/PS2/Demo Racer (Demo).iso', size: 2147483648, title: 'Demo Racer (Demo)', fileTitle: 'Demo Racer (Demo)', serial: 'SLUS-99901', volumeId: 'DEMO_RACER', identifiedBy: 'disc' },
            { path: '/sdcard/Download/Sky Quest.iso', size: 734003200, title: 'Sky Quest', fileTitle: 'Sky Quest', serial: 'SLES-99902', volumeId: 'SKY_QUEST', identifiedBy: 'disc' },
            { path: '/storage/1A2B-3C4D/ROMs/ps2/Castle Tale.chd', size: 1395864371, title: 'Castle Tale', fileTitle: 'Castle Tale', serial: null, volumeId: null, identifiedBy: 'folder' },
          ],
          xbox: [
            { path: '/sdcard/Xbox/demo_halo_like.xiso', size: 3221225472, title: 'Star Patrol', fileTitle: 'demo halo like', serial: 'ZZ-001', volumeId: null, identifiedBy: 'disc' },
          ],
          ps3: [
            { path: '/sdcard/PS3/Space Racer (Demo).iso', size: 9663676416, title: 'Space Racer', fileTitle: 'Space Racer (Demo)', serial: 'ZZZZ99901', volumeId: null, identifiedBy: 'disc' },
            { path: '/sdcard/PS3/Moon Walker', isFolder: true, size: null, title: 'Moon Walker', fileTitle: 'Moon Walker', serial: 'ZZZZ99902', volumeId: null, identifiedBy: 'ps3-folder' },
          ],
          x360: [
            { path: '/sdcard/X360/Road Kings.iso', size: 7838695424, title: 'Road Kings', fileTitle: 'Road Kings', serial: '5A5A0001', volumeId: null, identifiedBy: 'disc' },
            { path: '/sdcard/X360/Moon Base/default.xex', size: 9437184, title: 'Moon Base', fileTitle: 'Moon Base', serial: '5A5A0002', volumeId: null, identifiedBy: 'xex-folder' },
          ],
        } }),
    // TT Desk Gaming A6a demo drives: one connected (invented games), one remembered but unplugged
    'drives:list': () => ({
      connected: [{ id: '/Volumes/GAMES SSD', path: '/Volumes/GAMES SSD', name: 'GAMES SSD', totalBytes: 1000204886016, freeBytes: 402653184000, key: 'GAMES SSD|1000204886016', connected: true, remembered: null }],
      missing: (window.__ttForgot || []).includes('OLD USB|64023257088') ? [] : [{ key: 'OLD USB|64023257088', name: 'OLD USB', totalBytes: 64023257088, scannedAt: '2026-12-01T18:20:00.000Z', counts: { ps2: 4, xbox: 1 }, games: [] }],
    }),
    'drives:scan': (id) => new Promise((res, rej) => setTimeout(() => (id !== '/Volumes/GAMES SSD' ? rej(new Error('drive-not-connected')) : res({
      drive: { id, path: id, name: 'GAMES SSD', key: 'GAMES SSD|1000204886016' }, truncated: false, scannedAt: new Date().toISOString(),
      skipped: { ps1: 0, ps3: 0, other: 1, unreadable: 0, limit: 0 },
      bios: { ps2: [{ path: `${id}/PS2/bios/demo-bios.bin`, size: 4194304, name: 'demo-bios.bin' }] },
      firmware: { ps3: [{ path: `${id}/PS3/UPDATE/PS3UPDAT.PUP`, size: 209715200, name: 'PS3UPDAT.PUP', version: '4.93' }] },
      consoles: {
        ps2: [{ path: `${id}/PS2/River Run.iso`, size: 1503238553, title: 'River Run', fileTitle: 'River Run', serial: 'SLUS-99911', identifiedBy: 'disc' }],
        ps3: [{ path: `${id}/PS3/Star Dock`, isFolder: true, size: null, title: 'Star Dock', fileTitle: 'Star Dock', serial: 'ZZZZ99911', identifiedBy: 'ps3-folder' }],
        xbox: [],
        x360: [{ path: `${id}/X360/Cloud Rally.iso`, size: 7838695424, title: 'Cloud Rally', fileTitle: 'Cloud Rally', serial: '5A5A0011', identifiedBy: 'disc' }],
      },
    })), 400)),
    // TT Desk Gaming A6b demo copy: progress, check, done; "Cloud Rally" fails as if the drive was unplugged
    'transfer:start': (serial, req) => {
      const name = req.path.split('/').pop();
      const dir = { ps2: 'PS2', ps3: 'PS3', xbox: 'Xbox', x360: 'Xbox360' }[req.console];
      const dest = `/sdcard/Games/${dir}/${name}`;
      const job = { id: `copy-${Date.now()}`, serial, console: req.console, title: req.title || name, source: req.path, isFolder: !!req.isFolder, dest, part: `${dest}.ttpart`,
        totalBytes: req.isFolder ? 12884901888 : 1503238553, copiedBytes: 0, bytesPerSec: 0, phase: 'checking', status: 'running', error: null, verify: null, partLeft: false, fileCount: req.isFolder ? 1834 : 1, startedAt: Date.now() };
      const fails = /Cloud Rally/.test(req.path);
      const step = (patch, ms) => new Promise((res) => setTimeout(() => {
        if (job.status !== 'running' && !patch.force) return res(false);
        Object.assign(job, patch);
        delete job.force;
        emit('transfer:event', { ...job });
        res(true);
      }, ms));
      (async () => {
        await step({}, 50);
        for (let i = 1; i <= 5; i++) {
          if (!(await step({ phase: 'copying', partLeft: true, copiedBytes: Math.round((job.totalBytes * i) / 5), bytesPerSec: 41943040 }, 120))) return;
          if (fails && i === 3) return step({ status: 'failed', error: 'drive-unplugged' }, 50);
        }
        if (!(await step({ phase: 'verifying' }, 150))) return;
        step({ phase: 'done', status: 'done', partLeft: false, verify: { method: 'sha256', ok: true, files: job.fileCount } }, 200);
      })();
      window.__ttJob = job;
      return { ...job };
    },
    'transfer:cancel': () => {
      const job = window.__ttJob;
      if (!job || job.status !== 'running') return false;
      job.status = 'cancelled';
      emit('transfer:event', { ...job });
      return true;
    },
    'transfer:cleanup': () => {
      const job = window.__ttJob;
      if (!job || !job.partLeft) return false;
      job.partLeft = false;
      emit('transfer:event', { ...job });
      return true;
    },
    'transfer:list': () => (window.__ttJob ? [{ ...window.__ttJob }] : []),
    // T07b: stream keys in the demo stay in memory and, like the real app, are never returned to the page.
    // ?keys=insecure shows the "no secure storage" case.
    'keys:status': () => (new URLSearchParams(location.search).get('keys') === 'insecure' ? { secure: false, reason: 'no-keyring', store: 'basic_text' } : { secure: true, reason: null, store: 'demo' }),
    'keys:list': () => demoKeys.map(({ secret, ...pub }) => ({ ...pub })),
    'keys:save': (e = {}) => {
      if (new URLSearchParams(location.search).get('keys') === 'insecure') throw new Error('not-secure:no-keyring');
      if (!['youtube', 'twitch', 'kick', 'facebook', 'custom'].includes(e.platform)) throw new Error('bad-platform');
      if ((e.label || '').length > 60) throw new Error('bad-label');
      const old = e.id ? demoKeys.find((k) => k.id === e.id) : null;
      if (e.id && !old) throw new Error('not-found');
      const server = e.server || (old && old.secret.server) || '';
      const key = e.key || (old && old.secret.key) || '';
      const m = /^rtmps?:\/\/([^/:\s@]+)/i.exec(server);
      if (!m || /\s/.test(server)) throw new Error('bad-server');
      if (!key || /\s/.test(key)) throw new Error('bad-key');
      if (!old && demoKeys.length >= 20) throw new Error('too-many');
      const now = new Date().toISOString();
      const entry = { id: old ? old.id : `demo-key-${demoKeys.length + 1}-${Date.now()}`, platform: e.platform, label: e.label || null, host: m[1].toLowerCase(), savedAt: old ? old.savedAt : now, updatedAt: now, secret: { server, key } };
      if (old) demoKeys.splice(demoKeys.indexOf(old), 1, entry);
      else demoKeys.push(entry);
      (window.__ttKeySaves = window.__ttKeySaves || []).push(e.id ? 'replace' : 'add');
      const { secret, ...pub } = entry;
      return pub;
    },
    // T06: Performance Center readings in the demo (?perf=hot: a hot phone; ?perf=bare: a phone that reports little)
    'perf:read': () => {
      const mode = new URLSearchParams(location.search).get('perf');
      demoPerf.n++;
      const hot = mode === 'hot';
      const wave = Math.sin(demoPerf.n / 3);
      const cores = [0, 1, 2, 3, 4, 5, 6, 7].map((id) => {
        const max = id < 4 ? 2000 : id < 7 ? 3000 : 3250;
        const cap = hot && id >= 4 ? Math.round(max * 0.7) : max;
        return { id, online: !(id === 7 && !hot), curMHz: Math.round(cap * (0.55 + 0.3 * Math.abs(wave))), capMHz: cap, maxMHz: max, loadPct: demoPerf.n > 1 ? Math.round(30 + 25 * Math.abs(wave) + id * 3) : null };
      });
      const temps = mode === 'bare' ? [] : [
        { name: 'cpu-big', type: 'cpu', valueC: (hot ? 58 : 46) + Math.round(wave * 20) / 10, status: hot ? 3 : 0 },
        { name: 'gpu', type: 'gpu', valueC: (hot ? 55 : 44) + Math.round(wave * 15) / 10, status: 0 },
        { name: 'skin', type: 'skin', valueC: hot ? 44.5 : 37.2, status: hot ? 2 : 0 },
        { name: 'battery', type: 'battery', valueC: hot ? 46.1 : 35.4, status: 0 },
      ];
      const thermal = mode === 'bare' ? { status: null, statusName: null, temps } : { status: hot ? 3 : 0, statusName: hot ? 'severe' : 'none', temps };
      const p = {
        at: Date.now(),
        battery: { level: 72, charging: true, full: false, plugged: true, present: true, tempC: hot ? 46.1 : 35.4, voltageMV: 4210 },
        thermal,
        cpu: { loadPct: mode === 'bare' ? null : demoPerf.n > 1 ? Math.round(35 + 25 * Math.abs(wave)) : null, cores: mode === 'bare' ? [] : cores, capped: hot ? cores.filter((c) => c.id >= 4 && c.online).map((c) => ({ id: c.id, capMHz: c.capMHz, maxMHz: c.maxMHz })) : [], readable: mode !== 'bare' },
        memory: { totalMB: 11523, availableMB: hot ? 700 : 4200 },
        gpu: null,
      };
      p.warnings = hot ? [{ level: 'bad', id: 'thermal-severe', value: 'severe' }, { level: 'bad', id: 'battery-hot', value: 46.1 }, { level: 'warn', id: 'cpu-capped', value: 70 }, { level: 'warn', id: 'memory-low', value: 700 }] : [];
      return p;
    },
    // T08a: going live in the demo is simulated (nothing is sent anywhere)
    'live:tool': () => (new URLSearchParams(location.search).get('ffmpeg') === 'none' ? null : { path: '/usr/local/bin/ffmpeg', version: '7.1', rtmp: true, rtmps: true, flv: true, aac: true, ok: true }),
    'live:check': (sessionId, keyId, opts) => {
      const k = demoKeys.find((x) => x.id === keyId);
      const q = new URLSearchParams(location.search);
      // T09a: the overlay picture the page sent (kept for the screen tests); ?encoder=none: no working encoder
      const ov = opts && opts.overlay;
      if (ov) (window.__ttOverlays ||= []).push({ at: 'check', bytes: ov.png.length, png: ov.png[0] === 0x89 && ov.png[1] === 0x50, position: ov.position });
      const ovItem = ov ? { id: 'overlay', ok: true, info: q.get('encoder') === 'none' ? { use: false, why: 'overlay-no-encoder' } : { use: true, encoder: 'h264_videotoolbox', kbps: 6000, position: ov.position } } : null;
      const noTool = new URLSearchParams(location.search).get('ffmpeg') === 'none';
      const items = [
        k ? { id: 'destination', ok: true, info: { platform: k.platform, host: k.host } } : { id: 'destination', ok: false, reason: 'key-missing' },
        demoSessions.has(sessionId) ? { id: 'window', ok: true, info: { keyframeInterval: 2, bitRate: 8000000 } } : { id: 'window', ok: false, reason: 'window-missing' },
        { id: 'sound', ok: true, info: new URLSearchParams(location.search).get('sound') === 'none' ? { source: 'silent', why: 'sound-old-android' } : { source: 'phone', shared: false } },
        noTool ? { id: 'tool', ok: false, reason: 'tool-missing' } : { id: 'tool', ok: true, info: { version: '7.1' } },
        ...(ovItem ? [ovItem] : []),
        k ? { id: 'server', ok: true, info: { host: k.host, port: 443 } } : { id: 'server', ok: false, reason: 'key-missing' },
      ];
      demoLive.check = { sessionId, keyId, ok: items.every((i) => i.ok), overlay: ovItem && ovItem.info };
      return { ok: demoLive.check.ok, items, checkedAt: Date.now() };
    },
    'live:start': (sessionId, keyId, opts) => {
      const c = demoLive.check;
      const ov = opts && opts.overlay;
      if (ov) (window.__ttOverlays ||= []).push({ at: 'start', bytes: ov.png.length, png: ov.png[0] === 0x89 && ov.png[1] === 0x50, position: ov.position });
      if (!c || !c.ok || c.sessionId !== sessionId || c.keyId !== keyId) throw new Error('check-needed');
      const k = demoKeys.find((x) => x.id === keyId);
      demoLive.check = null;
      demoLive.dropped = 0;
      const silent = new URLSearchParams(location.search).get('sound') === 'none';
      demoLive.state = { id: `live-${Date.now()}`, sessionId, keyId, platform: k.platform, host: k.host, status: 'connecting', startedAt: Date.now(), liveAt: null, endedAt: null, frames: 0, droppedFrames: 0, bitrateKbps: 0, sentBytes: 0, reason: null, detail: null,
        sound: { source: 'silent', why: silent ? 'sound-unavailable' : 'sound-starting', levelDb: null, silentMs: 0 },
        overlay: !ov ? null : c.overlay && c.overlay.use ? { active: true, encoder: c.overlay.encoder, kbps: c.overlay.kbps, position: ov.position, off: null, lagMs: 0 } : { active: false, off: c.overlay ? c.overlay.why : 'check-needed', lagMs: 0 } };
      const tick = () => {
        const s = demoLive.state;
        if (!s || !['connecting', 'live', 'reconnecting'].includes(s.status)) return;
        if (s.status === 'connecting') Object.assign(s, { status: 'live', liveAt: Date.now(), reconnect: null, reconnects: 0, offlineMs: 0 });
        // ?slow=1 (T09a): the computer cannot keep up with the overlay; it is turned off after 3 s and the stream carries on
        if (new URLSearchParams(location.search).get('slow') === '1' && s.overlay && s.overlay.active && s.status === 'live' && Date.now() - s.liveAt > 3000) {
          s.overlay = { ...s.overlay, active: false, off: 'overlay-too-slow', lagMs: 0 };
          Object.assign(s, { reconnects: (s.reconnects || 0) + 1, offlineMs: (s.offlineMs || 0) + 800 });
        }
        // ?drop=1: the connection drops after 3 s and comes back 3 s later (T08c)
        const drop = new URLSearchParams(location.search).get('drop') === '1';
        if (drop && s.status === 'live' && !s.reconnects && !demoLive.dropped && Date.now() - s.liveAt > 3000) {
          demoLive.dropped = Date.now();
          Object.assign(s, { status: 'reconnecting', bitrateKbps: 0, sound: { ...s.sound, levelDb: null }, reconnect: { attempt: 1, of: 6, since: Date.now(), reason: 'connection-lost', nextAt: Date.now() + 1000 } });
          emit('live:event', { ...s });
          demoLive.timer = setTimeout(tick, 1000);
          return;
        }
        if (s.status === 'reconnecting') {
          if (Date.now() - demoLive.dropped < 3000) {
            s.reconnect = { ...s.reconnect, attempt: Math.min(6, s.reconnect.attempt + 1), nextAt: Date.now() + 1000 };
            emit('live:event', { ...s });
            demoLive.timer = setTimeout(tick, 1000);
            return;
          }
          Object.assign(s, { status: 'live', reconnects: 1, offlineMs: Date.now() - s.reconnect.since, reconnect: null });
        }
        s.frames += 30;
        s.bitrateKbps = 5800 + Math.round(Math.random() * 300);
        if (s.sound.why !== 'sound-unavailable') s.sound = { source: 'phone', why: null, levelDb: -18 - Math.round(Math.random() * 12), silentMs: 0 };
        else s.sound = { ...s.sound, levelDb: -100 };
        s.sentBytes += 730000;
        emit('live:event', { ...s });
        demoLive.timer = setTimeout(tick, 1000);
      };
      emit('live:event', { ...demoLive.state });
      demoLive.timer = setTimeout(tick, 600);
      return { ...demoLive.state };
    },
    'live:stop': () => {
      const s = demoLive.state;
      if (!s || !['connecting', 'live', 'reconnecting'].includes(s.status)) return false;
      clearTimeout(demoLive.timer);
      Object.assign(s, { status: 'ended', endedAt: Date.now() });
      emit('live:event', { ...s });
      return true;
    },
    'live:status': () => (demoLive.state ? { ...demoLive.state } : null),
    'live:log': () => [],
    'keys:remove': (id) => {
      const i = demoKeys.findIndex((k) => k.id === id);
      if (i < 0) return false;
      demoKeys.splice(i, 1);
      return true;
    },
    'drives:forget': (key) => {
      (window.__ttForgot ||= []).push(key);
      return true;
    },
    // demo: the TV box does not allow virtual controllers, the phone does
    'device:uhid': (serial) => ({ supported: !serial.includes('192.168') }),
    // demo: remember what would be started (lets the launch recipes be checked without a device)
    'emu:launch': (serial, spec) => {
      (window.__ttLaunches ||= []).push(spec);
      return { ok: true, component: spec.components[0], output: 'Starting: Intent' };
    },
    'device:notifications': () => [
      { key: 'n1', pkg: 'com.whatsapp', title: 'Ahmed', text: 'Salam! Are you coming tonight? 🙂', when: now - 60000 },
      { key: 'n2', pkg: 'com.google.android.gm', title: 'YouTube Studio', text: 'Your video passed 10K views', when: now - 900000 },
      { key: 'n3', pkg: 'com.spotify.music', title: 'Blinding Lights', text: 'The Weeknd', when: now - 1800000, ongoing: true },
    ],
    'device:media': () => ({ current: { pkg: 'com.spotify.music', title: 'Blinding Lights', artist: 'The Weeknd', playing: true } }),
    'device:key': () => true,
    'device:foreground': () => 'com.pubg.imobile',
    'device:tcpip': () => ({ serial: '192.168.1.44:5555', ip: '192.168.1.44' }),
    'device:connect': (hp) => ({ ok: true, output: `connected to ${hp}` }),
    'device:pair': () => ({ ok: true, output: 'Successfully paired', connected: null }),
    'device:disconnect': () => true,
    'device:open-url': (serial, displayId, url) => { (window.__ttOpenUrls ||= []).push(url); return true; },
    'apps:list': () => apps,
    'apps:force-stop': () => true,
    'apps:uninstall': () => ({ ok: true }),
    'apps:launch-main': () => true,
    'apps:set-icon': () => null,
    'files:push': (s, paths) => paths.map((p) => ({ name: p, ok: true, kind: 'push' })),
    'session:start': (id, serial, opts) => {
      demoSessions.add(id);
      (window.__ttSessionOpts ||= []).push(opts);
      setTimeout(() => emit('session:event', { id, type: 'demo-start', opts }), 50);
      return { deviceName: 'Demo device', displayId: 9 };
    },
    'session:stop': (id) => {
      demoSessions.delete(id);
      if (demoLive.state && demoLive.state.sessionId === id && ['connecting', 'live'].includes(demoLive.state.status)) {
        clearTimeout(demoLive.timer);
        Object.assign(demoLive.state, { status: 'ended', reason: 'window-closed', endedAt: Date.now() });
        setTimeout(() => emit('live:event', { ...demoLive.state }), 0);
      }
      emit('session:event', { id, type: 'closed', reason: 'user' });
      return true;
    },
    'native:open': () => {
      throw new Error('scrcpy-not-found');
    },
    'settings:get': () => settings,
    // the demo keeps every change it is asked to save, so the UI tests can check them against the real rules (T07)
    'settings:set': (patch) => {
      (window.__ttSettingsPatches = window.__ttSettingsPatches || []).push(JSON.parse(JSON.stringify(patch)));
      const fixed = { ...patch };
      if ('bitRateMbps' in fixed) fixed.bitRateMbps = Math.min(50, Math.max(1, Math.round(Number(fixed.bitRateMbps)) || 8)); // as the main process does
      return (settings = { ...settings, ...fixed });
    },
    'profiles:get': () => profiles,
    'profiles:set': (k, p) => {
      if (p) profiles[k] = p;
      else delete profiles[k];
      return profiles;
    },
    'wallpaper:choose': () => null,
    'clipboard:read': () => '',
    'clipboard:write': () => true,
    'window:fullscreen': () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => {});
      return true;
    },
    'shell:external': (url) => window.open(url, '_blank'),
    'app:info': () => ({ version: '1.0.0', platform: 'demo', electron: '-', locale: navigator.language }),
  };

  return {
    async invoke(channel, ...args) {
      const h = handlers[channel];
      if (!h) throw new Error('demo: ' + channel);
      return h(...args);
    },
    control() {},
    on(channel, cb) {
      if (!listeners.has(channel)) listeners.set(channel, []);
      listeners.get(channel).push(cb);
      return () => listeners.set(channel, listeners.get(channel).filter((f) => f !== cb));
    },
  };
}
