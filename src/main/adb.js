'use strict';
const { spawn } = require('child_process');
const P = require('./parsers');

class Adb {
  constructor(getAdbPath) {
    this.getAdbPath = getAdbPath;
  }

  get path() {
    return this.getAdbPath();
  }

  // Runs adb and resolves with { code, stdout, stderr }. Never rejects for a non-zero exit code.
  // signal (AbortSignal, optional) stops adb; the result then has aborted: true.
  run(args, { serial, timeout = 20000, binary = false, signal = null } = {}) {
    const adb = this.path;
    if (!adb) return Promise.reject(new Error('adb not found'));
    const full = serial ? ['-s', serial, ...args] : args;
    return new Promise((resolve, reject) => {
      let child;
      try {
        child = spawn(adb, full, { windowsHide: true });
      } catch (e) {
        reject(e);
        return;
      }
      const out = [];
      const err = [];
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          child.kill();
          done = true;
          resolve({ code: -1, stdout: binary ? Buffer.concat(out) : Buffer.concat(out).toString('utf8'), stderr: 'timeout', timedOut: true });
        }
      }, timeout);
      if (signal) {
        const onAbort = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          child.kill();
          resolve({ code: -2, stdout: binary ? Buffer.concat(out) : Buffer.concat(out).toString('utf8'), stderr: 'aborted', aborted: true });
        };
        if (signal.aborted) onAbort();
        else signal.addEventListener('abort', onAbort, { once: true });
      }
      child.stdout.on('data', (d) => out.push(d));
      child.stderr.on('data', (d) => err.push(d));
      child.on('error', (e) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(e);
      });
      child.on('close', (code) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        const stdout = Buffer.concat(out);
        resolve({ code, stdout: binary ? stdout : stdout.toString('utf8'), stderr: Buffer.concat(err).toString('utf8') });
      });
    });
  }

  async shell(serial, cmd, opts = {}) {
    const r = await this.run(['shell', cmd], { serial, ...opts });
    return r.stdout;
  }

  async startServer() {
    return this.run(['start-server'], { timeout: 15000 });
  }

  async devices() {
    const r = await this.run(['devices', '-l'], { timeout: 8000 });
    return P.parseDevices(r.stdout);
  }

  async info(serial) {
    const out = await this.shell(serial, P.deviceInfoCommand());
    return P.parseDeviceInfo(out);
  }

  async battery(serial) {
    return P.parseBattery(await this.shell(serial, 'dumpsys battery', { timeout: 8000 }));
  }

  async notifications(serial) {
    const out = await this.shell(serial, 'dumpsys notification --noredact', { timeout: 15000 });
    return P.parseNotifications(out);
  }

  // TT Desk Gaming: chip, GPU, Vulkan, RAM, ABI, ARMv8.1, free storage and installed packages
  async caps(serial) {
    const out = await this.shell(serial, P.deviceCapsCommand(), { timeout: 20000 });
    return P.parseDeviceCaps(out);
  }

  // TT Desk Gaming T06: heat, battery, CPU, memory and GPU readings in one command (src/main/perf.js parses them)
  async perfRaw(serial) {
    return this.shell(serial, require('./perf').perfCommand(), { timeout: 12000 });
  }

  // TT Desk Gaming: may a virtual game controller (UHID) be created on this device?
  async uhidCheck(serial) {
    const out = await this.shell(serial, P.uhidCheckCommand(), { timeout: 10000 });
    return P.parseUhidCheck(out);
  }

  async media(serial) {
    return P.parseMediaSessions(await this.shell(serial, 'dumpsys media_session', { timeout: 8000 }));
  }

  async foreground(serial) {
    const out = await this.shell(serial, "dumpsys window 2>/dev/null | grep -E 'mCurrentFocus|mFocusedApp'", { timeout: 8000 });
    const m = out.match(/\su0\s([A-Za-z][\w.]*)\//) || out.match(/\s([A-Za-z][\w]*(?:\.[\w]+)+)\/[\w.$]+/);
    return m ? m[1] : null;
  }

  async keyevent(serial, code) {
    return this.shell(serial, `input keyevent ${parseInt(code, 10)}`, { timeout: 8000 });
  }

  async forceStop(serial, pkg) {
    return this.shell(serial, `am force-stop ${safePkg(pkg)}`);
  }

  async uninstall(serial, pkg) {
    const r = await this.run(['uninstall', safePkg(pkg)], { serial, timeout: 60000 });
    return { ok: /Success/.test(r.stdout), output: (r.stdout + r.stderr).trim() };
  }

  async launchOnMain(serial, pkg) {
    // Works on every Android version (used for TV boxes without virtual displays)
    return this.shell(serial, `monkey -p ${safePkg(pkg)} -c android.intent.category.LAUNCHER 1 || monkey -p ${safePkg(pkg)} -c android.intent.category.LEANBACK_LAUNCHER 1`);
  }

  async openUrlOnDisplay(serial, displayId, url) {
    const quoted = `'${String(url).replace(/'/g, "'\\''")}'`;
    const disp = Number.isInteger(displayId) ? `--display ${displayId} ` : '';
    return this.shell(serial, `am start ${disp}-a android.intent.action.VIEW -d ${quoted}`);
  }

  async push(serial, local, remote, timeout = 600000) {
    const r = await this.run(['push', local, remote], { serial, timeout });
    return { ok: r.code === 0, output: (r.stdout + r.stderr).trim() };
  }

  async install(serial, apk) {
    const r = await this.run(['install', '-r', apk], { serial, timeout: 600000 });
    return { ok: /Success/.test(r.stdout), output: (r.stdout + r.stderr).trim() };
  }

  async enableTcpip(serial) {
    const ipOut = await this.shell(serial, 'ip -f inet addr show wlan0 2>/dev/null; ip route 2>/dev/null');
    const ip = P.parseWlanIp(ipOut);
    if (!ip) throw new Error('no-wifi-ip');
    await this.run(['tcpip', '5555'], { serial, timeout: 10000 });
    await new Promise((r) => setTimeout(r, 1500));
    let last = '';
    for (let i = 0; i < 5; i++) {
      const r = await this.run(['connect', `${ip}:5555`], { timeout: 10000 });
      last = r.stdout + r.stderr;
      if (/connected to/.test(last)) return { serial: `${ip}:5555`, ip };
      await new Promise((res) => setTimeout(res, 1000));
    }
    throw new Error(last.trim() || 'connect-failed');
  }

  async connect(hostPort) {
    const r = await this.run(['connect', String(hostPort)], { timeout: 15000 });
    const out = (r.stdout + r.stderr).trim();
    return { ok: /connected to/.test(out) && !/failed|unable/i.test(out), output: out };
  }

  async disconnect(serial) {
    return this.run(['disconnect', serial], { timeout: 8000 });
  }

  async pair(hostPort, code) {
    const r = await this.run(['pair', String(hostPort), String(code)], { timeout: 30000 });
    const out = (r.stdout + r.stderr).trim();
    const ok = /Successfully paired/i.test(out);
    let connected = null;
    if (ok) {
      // Try to auto-connect using mDNS discovery of the "connect" service
      const host = String(hostPort).split(':')[0];
      for (let i = 0; i < 4 && !connected; i++) {
        await new Promise((res) => setTimeout(res, 1200));
        const m = await this.run(['mdns', 'services'], { timeout: 8000 }).catch(() => null);
        const services = m ? P.parseMdnsServices(m.stdout) : [];
        const svc = services.find((s) => s.type.startsWith('_adb-tls-connect') && s.host === host);
        if (svc) {
          const c = await this.connect(`${svc.host}:${svc.port}`);
          if (c.ok) connected = `${svc.host}:${svc.port}`;
        }
      }
    }
    return { ok, output: out, connected };
  }

  async listPackagesFallback(serial) {
    const a = await this.shell(serial, 'cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER 2>/dev/null');
    const b = await this.shell(serial, 'cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LEANBACK_LAUNCHER 2>/dev/null');
    let pkgs = P.parsePackageList(a + '\n' + b);
    if (!pkgs.length) pkgs = P.parsePackageList(await this.shell(serial, 'pm list packages'));
    const system = new Set(P.parsePackageList(await this.shell(serial, 'pm list packages -s')));
    return pkgs.map((pkg) => ({ pkg, name: P.prettyNameFromPackage(pkg), system: system.has(pkg) }));
  }
}

function safePkg(pkg) {
  if (!/^[A-Za-z][\w]*(\.[\w]+)+$/.test(String(pkg))) throw new Error('invalid package name');
  return pkg;
}

module.exports = { Adb, safePkg };
