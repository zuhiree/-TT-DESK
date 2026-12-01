'use strict';
// Optional: opens an app or the phone screen in a separate native scrcpy window
// (useful when the user prefers scrcpy's own window, or for drag & drop of files).
const { spawn } = require('child_process');
const path = require('path');

class NativeScrcpy {
  constructor(getTools, getAdbPath) {
    this.getTools = getTools;
    this.getAdbPath = getAdbPath;
    this.procs = new Set();
  }

  async open(serial, { pkg, title, mode, settings, audio }) {
    const t = await this.getTools();
    if (!t.scrcpy) throw new Error('scrcpy-not-found');
    const major = parseInt((t.scrcpyVersion || '0').split('.')[0], 10);
    const args = ['-s', serial, `--window-title=${title || 'TT Desk'}`, `--video-bit-rate=${settings.bitRateMbps || 8}M`, `--max-fps=${settings.maxFps || 60}`];
    if (!audio) args.push('--no-audio');
    if (mode === 'app' && pkg) {
      if (major < 3) throw new Error('scrcpy-too-old');
      const size = settings.windowPreset === 'desktop' ? '1600x900/200' : settings.windowPreset === 'tablet' ? '1280x800/200' : '720x1440/280';
      args.push(`--new-display=${size}`, `--start-app=${pkg}`);
      if (major >= 4 && settings.flexDisplay) args.push('--flex-display');
    } else {
      args.push(`--max-size=${settings.mirrorMaxSize || 1600}`);
      if (settings.stayAwake) args.push('--stay-awake');
    }
    const env = { ...process.env };
    const adb = this.getAdbPath();
    if (adb) env.ADB = adb;
    const child = spawn(t.scrcpy, args, { env, windowsHide: false, cwd: path.dirname(t.scrcpy) });
    this.procs.add(child);
    child.on('close', () => this.procs.delete(child));
    child.on('error', () => this.procs.delete(child));
    return { pid: child.pid };
  }

  killAll() {
    for (const p of this.procs) {
      try {
        p.kill();
      } catch {
        /* ignore */
      }
    }
    this.procs.clear();
  }
}

module.exports = { NativeScrcpy };
