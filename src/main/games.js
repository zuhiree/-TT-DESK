'use strict';
// TT Desk Gaming — finds console games and BIOS files on the Android device and launches games in emulators.
// Reads only the few sectors needed to identify a disc (adb exec-out dd), never the whole file.
const D = require('./discs');

const MAX_DISC_PROBES = 150;
const MAX_BIOS_PROBES = 20;
const MAX_ROOT_SECTORS = 8;

class GameScanner {
  constructor(adb) {
    this.adb = adb;
  }

  async read(serial, path, sectorSize, skip, count) {
    const r = await this.adb.run(['exec-out', D.ddCommand(path, sectorSize, skip, count)], { serial, binary: true, timeout: 20000 });
    return Buffer.isBuffer(r.stdout) ? r.stdout : Buffer.from(r.stdout || '');
  }

  // → { kind: 'ps2' | 'ps1' | 'ps3' | 'other' | 'unreadable', serial, volumeId }
  async probeDisc(serial, path) {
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
    if (rootKind === 'ps3') return { kind: 'ps3', serial: null, volumeId: pvd.volumeId };
    if (rootKind !== 'system-cnf') return { kind: 'other', serial: null, volumeId: pvd.volumeId };
    const cnf = root.find((e) => e.name === 'SYSTEM.CNF');
    const data = D.userData(await this.read(serial, path, layout.sectorSize, cnf.lba, 1), layout);
    const parsed = D.parseSystemCnf(data.toString('latin1', 0, Math.min(cnf.size, data.length)));
    return { kind: parsed.kind === 'unknown' ? 'other' : parsed.kind, serial: parsed.serial, volumeId: pvd.volumeId };
  }

  async probeBios(serial, path) {
    const head = await this.read(serial, path, 16384, 0, 1);
    return D.looksLikePs2Bios(head);
  }

  // PS2 games and BIOS files on the device.
  async scanPs2(serial) {
    const out = await this.adb.shell(serial, D.scanCommand(), { timeout: 180000 });
    const files = D.parseFindStat(out);
    const games = [];
    const bios = [];
    const skipped = { ps1: 0, ps3: 0, other: 0, unreadable: 0, limit: 0 };
    let discProbes = 0;
    let biosProbes = 0;
    for (const f of files) {
      const cls = D.classifyFile(f);
      if (cls === 'bios') {
        if (biosProbes++ >= MAX_BIOS_PROBES) continue;
        const ok = await this.probeBios(serial, f.path).catch(() => false);
        if (ok) bios.push({ path: f.path, size: f.size, name: f.path.split('/').pop() });
      } else if (cls === 'disc') {
        if (discProbes++ >= MAX_DISC_PROBES) {
          skipped.limit++;
          continue;
        }
        const r = await this.probeDisc(serial, f.path).catch(() => ({ kind: 'unreadable' }));
        if (r.kind === 'ps2') games.push({ path: f.path, size: f.size, title: D.titleFromPath(f.path), serial: r.serial, volumeId: r.volumeId || null, identifiedBy: 'disc' });
        else skipped[r.kind in skipped ? r.kind : 'other']++;
      } else if (cls === 'folder') {
        games.push({ path: f.path, size: f.size, title: D.titleFromPath(f.path), serial: null, volumeId: null, identifiedBy: 'folder' });
      }
    }
    games.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
    return { console: 'ps2', games, bios, skipped, scannedAt: new Date().toISOString() };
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
