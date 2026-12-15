'use strict';
// TT Desk Gaming — finds console games and BIOS files on the Android device and launches games in emulators.
// Reads only the few sectors needed to identify a disc (adb exec-out dd), never the whole file.
// PS2 (A2), Xbox and Xbox 360 (A4), PS3 (A5) in one search.
const D = require('./discs');

const MAX_DISC_PROBES = 150;
const MAX_BIOS_PROBES = 20;
const MAX_ROOT_SECTORS = 8;

class GameScanner {
  constructor(adb) {
    this.adb = adb;
  }

  // src: a device serial (reads over adb) or a reader object { read(path, sectorSize, skip, count) } for files on
  // this computer (external drives, A6a). Every probe below takes src the same way.
  async read(serial, path, sectorSize, skip, count) {
    if (serial && typeof serial.read === 'function') return serial.read(path, sectorSize, skip, count);
    const r = await this.adb.run(['exec-out', D.ddCommand(path, sectorSize, skip, count)], { serial, binary: true, timeout: 20000 });
    return Buffer.isBuffer(r.stdout) ? r.stdout : Buffer.from(r.stdout || '');
  }

  // → { kind: 'ps2' | 'ps1' | 'ps3' | 'xbox' | 'x360' | 'other' | 'unreadable', serial, volumeId, discTitle }
  async probeDisc(serial, path, size = 0) {
    const iso = await this.probeIso9660(serial, path);
    if (iso.kind === 'ps2' || iso.kind === 'ps1' || iso.kind === 'ps3') return iso;
    // Not a PlayStation disc: an Xbox / Xbox 360 disc has its own file system (a full Xbox 360 ISO also starts
    // with a small ISO 9660 video partition, so this is checked after ISO 9660 too)
    const x = await this.probeXdvdfs(serial, path, size).catch(() => null);
    return x || iso;
  }

  async probeIso9660(serial, path) {
    let raw = await this.read(serial, path, D.SECTOR, 16, 1);
    let layout = D.detectLayout(raw, D.SECTOR);
    if (!layout) {
      raw = await this.read(serial, path, D.RAW_SECTOR, 16, 1);
      layout = D.detectLayout(raw, D.RAW_SECTOR);
    }
    if (!layout) return { kind: 'unreadable', serial: null, volumeId: null };
    const pvd = D.parsePvd(D.userData(raw, layout).subarray(0, D.SECTOR));
    if (!pvd || pvd.blockSize !== D.SECTOR) return { kind: 'other', serial: null, volumeId: pvd ? pvd.volumeId : null };
    const count = Math.max(1, Math.min(MAX_ROOT_SECTORS, Math.ceil(pvd.rootSize / D.SECTOR)));
    const root = D.parseDirectory(D.userData(await this.read(serial, path, layout.sectorSize, pvd.rootLba, count), layout));
    const rootKind = D.classifyRoot(root);
    if (rootKind === 'ps3') return this.probePs3Disc(serial, path, layout, root, pvd);
    if (rootKind !== 'system-cnf') return { kind: 'other', serial: null, volumeId: pvd.volumeId };
    const cnf = root.find((e) => e.name === 'SYSTEM.CNF');
    const data = D.userData(await this.read(serial, path, layout.sectorSize, cnf.lba, 1), layout);
    const parsed = D.parseSystemCnf(data.toString('latin1', 0, Math.min(cnf.size, data.length)));
    return { kind: parsed.kind === 'unknown' ? 'other' : parsed.kind, serial: parsed.serial, volumeId: pvd.volumeId };
  }

  // PS3 disc image: PS3_GAME/PARAM.SFO gives the title and title ID
  async probePs3Disc(serial, path, layout, root, pvd) {
    const out = { kind: 'ps3', serial: null, volumeId: pvd.volumeId, discTitle: null };
    const dir = root.find((e) => e.dir && e.name === 'PS3_GAME');
    if (!dir) return out;
    const count = Math.max(1, Math.min(MAX_ROOT_SECTORS, Math.ceil(dir.size / D.SECTOR)));
    const entries = D.parseDirectory(D.userData(await this.read(serial, path, layout.sectorSize, dir.lba, count), layout));
    const sfoEntry = entries.find((e) => e.name === 'PARAM.SFO');
    if (!sfoEntry) return out;
    const sectors = Math.max(1, Math.min(8, Math.ceil(sfoEntry.size / D.SECTOR)));
    const sfo = D.parseSfo(D.userData(await this.read(serial, path, layout.sectorSize, sfoEntry.lba, sectors), layout).subarray(0, sfoEntry.size));
    if (sfo) {
      out.serial = sfo.TITLE_ID || null;
      out.discTitle = sfo.TITLE || null;
    }
    return out;
  }

  // PARAM.SFO file in a game folder on the device
  async probeSfoFile(serial, path, size) {
    const buf = await this.read(serial, path, D.SECTOR, 0, Math.max(1, Math.min(8, Math.ceil((size || 2048) / D.SECTOR))));
    return D.parseSfo(buf.subarray(0, size || buf.length));
  }

  // PS3UPDAT.PUP: header, then the version text (entry 0x100)
  async probePup(serial, path) {
    const head = D.parsePupHeader(await this.read(serial, path, D.SECTOR, 0, 2));
    if (!head) return null;
    const v = head.entries.find((e) => e.id === 0x100);
    if (!v || v.length <= 0 || v.length > 256) return { version: null };
    const first = Math.floor(v.offset / D.SECTOR);
    const last = Math.floor((v.offset + v.length - 1) / D.SECTOR);
    const data = await this.read(serial, path, D.SECTOR, first, last - first + 1);
    const start = v.offset - first * D.SECTOR;
    return { version: D.pupVersionText(data.toString('latin1', start, start + v.length)) };
  }

  // Xbox / Xbox 360: find the game partition, read its root directory, then the game's executable header
  async probeXdvdfs(serial, path, size) {
    for (const base of D.XDVDFS_OFFSETS) {
      if (size && base + 0x10800 > size) continue;
      const baseSector = base / D.SECTOR;
      const vol = D.parseXdvdfsVolume(await this.read(serial, path, D.SECTOR, baseSector + 32, 1));
      if (!vol) continue;
      const count = Math.max(1, Math.min(16, Math.ceil(vol.rootSize / D.SECTOR)));
      const root = D.parseXdvdfsDirectory(await this.read(serial, path, D.SECTOR, baseSector + vol.rootSector, count));
      const { kind, exe } = D.classifyXdvdfsRoot(root);
      if (kind === 'other') return { kind: 'other', serial: null, volumeId: null };
      const exeSectors = Math.max(1, Math.min(16, Math.ceil(exe.size / D.SECTOR)));
      const head = await this.read(serial, path, D.SECTOR, baseSector + exe.sector, exeSectors);
      const info = kind === 'xbox' ? D.parseXbe(head) : D.parseXex(head);
      return { kind, serial: info ? info.titleId : null, volumeId: null, discTitle: info && info.title ? info.title : null, partition: base };
    }
    return null;
  }

  // Xbox 360 game extracted to a folder: read default.xex itself
  async probeXex(serial, path) {
    const info = D.parseXex(await this.read(serial, path, D.SECTOR, 0, 16));
    return info ? { titleId: info.titleId } : null;
  }

  async probeBios(serial, path) {
    const head = await this.read(serial, path, 16384, 0, 1);
    return D.looksLikePs2Bios(head);
  }

  // Console games and PS2 BIOS files on the device, in one search.
  // → { consoles: { ps2, xbox, x360, ps3: [game] }, bios: { ps2: [file] }, firmware: { ps3: [file] }, skipped, scannedAt }
  async scanAll(serial) {
    const out = await this.adb.shell(serial, D.scanCommand(), { timeout: 180000 });
    return this.scanFiles(serial, D.parseFindStat(out));
  }

  // Identifies the candidate files ([{ size, path }]) read through src (serial or local reader)
  async scanFiles(serial, files) {
    const consoles = { ps2: [], xbox: [], x360: [], ps3: [] };
    const bios = { ps2: [] };
    const firmware = { ps3: [] };
    const ps3Folders = new Set();
    const skipped = { ps1: 0, ps3: 0, other: 0, unreadable: 0, limit: 0 };
    let discProbes = 0;
    let biosProbes = 0;
    for (const f of files) {
      const cls = D.classifyFile(f);
      if (cls === 'bios') {
        if (biosProbes++ >= MAX_BIOS_PROBES) continue;
        const ok = await this.probeBios(serial, f.path).catch(() => false);
        if (ok) bios.ps2.push({ path: f.path, size: f.size, name: f.path.split('/').pop() });
      } else if (cls === 'disc') {
        if (discProbes++ >= MAX_DISC_PROBES) {
          skipped.limit++;
          continue;
        }
        const r = await this.probeDisc(serial, f.path, f.size).catch(() => ({ kind: 'unreadable' }));
        if (consoles[r.kind]) {
          consoles[r.kind].push({ path: f.path, size: f.size, title: r.discTitle || D.titleFromPath(f.path), fileTitle: D.titleFromPath(f.path), serial: r.serial || null, volumeId: r.volumeId || null, identifiedBy: 'disc' });
        } else {
          skipped[r.kind in skipped ? r.kind : 'other']++;
        }
      } else if (cls === 'xex') {
        if (discProbes++ >= MAX_DISC_PROBES) {
          skipped.limit++;
          continue;
        }
        const r = await this.probeXex(serial, f.path).catch(() => null);
        if (!r) {
          skipped.unreadable++;
          continue;
        }
        const folder = f.path.split('/').slice(-2, -1)[0] || 'default';
        consoles.x360.push({ path: f.path, size: f.size, title: D.titleFromPath(`${folder}.x`), fileTitle: folder, serial: r.titleId, volumeId: null, identifiedBy: 'xex-folder' });
      } else if (cls === 'sfo') {
        const folder = D.ps3GameFolder(f.path);
        if (ps3Folders.has(folder) || ps3Folders.size >= MAX_DISC_PROBES) continue;
        const sfo = await this.probeSfoFile(serial, f.path, f.size).catch(() => null);
        if (!D.isPs3Sfo(sfo)) continue; // another console's PARAM.SFO, or unreadable
        ps3Folders.add(folder);
        const name = folder.split('/').pop() || folder;
        consoles.ps3.push({ path: folder, isFolder: true, size: null, title: sfo.TITLE || name, fileTitle: name, serial: sfo.TITLE_ID, volumeId: null, identifiedBy: 'ps3-folder' });
      } else if (cls === 'pup') {
        const r = await this.probePup(serial, f.path).catch(() => null);
        if (r) firmware.ps3.push({ path: f.path, size: f.size, name: f.path.split('/').pop(), version: r.version });
      } else if (cls === 'folder') {
        consoles.ps2.push({ path: f.path, size: f.size, title: D.titleFromPath(f.path), fileTitle: D.titleFromPath(f.path), serial: null, volumeId: null, identifiedBy: 'folder' });
      }
    }
    for (const list of Object.values(consoles)) list.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
    return { consoles, bios, firmware, skipped, scannedAt: new Date().toISOString() };
  }

  // Starts a game in an emulator. spec: { components: [...], action, mode, path, displayId, clearTask }
  async launch(serial, spec) {
    const components = Array.isArray(spec.components) ? spec.components.slice(0, 4) : [];
    if (!components.length) throw new Error('no-component');
    let last = '';
    for (const component of components) {
      const cmd = D.buildLaunchCommand({ ...spec, component });
      const out = await this.adb.shell(serial, cmd, { timeout: 20000 });
      if (!D.launchFailed(out)) return { ok: true, component, output: out.trim() };
      last = out.trim();
      if (!/does not exist|Unable to resolve/i.test(out)) break;
    }
    throw new Error(last || 'launch-failed');
  }
}

module.exports = { GameScanner, MAX_DISC_PROBES };
