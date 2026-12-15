'use strict';
// TT Desk Gaming T08a — finds the user's own ffmpeg (TT Desk does not ship or download it) and checks that it can do
// what TT Live Studio needs: the rtmp / rtmps protocols, the flv format and the aac encoder.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const EXE = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';

function run(file, args, timeout = 8000) {
  return new Promise((resolve) => {
    execFile(file, args, { timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ ok: !err, out: `${stdout || ''}${stderr || ''}` });
    });
  });
}

// "-protocols" lists Input: and Output: sections; we need the protocol as an output
function parseProtocols(text) {
  const i = text.indexOf('Output:');
  const out = i >= 0 ? text.slice(i + 7) : '';
  return new Set(out.split(/\s+/).filter(Boolean));
}

function parseVersion(text) {
  const m = /ffmpeg version\s+(\S+)/i.exec(text);
  return m ? m[1] : null;
}

// Look at one ffmpeg file: { path, version, rtmp, rtmps, flv, aac, ok } or null if it is not a working ffmpeg
async function inspect(file) {
  if (!file || typeof file !== 'string') return null;
  try {
    if (!fs.statSync(file).isFile()) return null;
  } catch {
    return null;
  }
  const v = await run(file, ['-hide_banner', '-version']);
  const version = parseVersion(v.out);
  if (!v.ok || !version) return null;
  const [protocols, encoders, muxers] = await Promise.all([
    run(file, ['-hide_banner', '-protocols']),
    run(file, ['-hide_banner', '-encoders']),
    run(file, ['-hide_banner', '-muxers']),
  ]);
  const out = parseProtocols(protocols.out);
  const info = {
    path: file,
    version,
    rtmp: out.has('rtmp'),
    rtmps: out.has('rtmps'),
    flv: /^\s*E\S*\s+flv\s/m.test(muxers.out),
    aac: /^\s*A\S*\s+aac\s/m.test(encoders.out),
  };
  info.ok = info.rtmp && info.flv && info.aac;
  return info;
}

function candidates(chosen, env = process.env, platform = process.platform) {
  const list = [];
  if (chosen) list.push(chosen);
  for (const dir of String(env.PATH || env.Path || '').split(path.delimiter)) if (dir) list.push(path.join(dir, EXE));
  if (platform === 'darwin') list.push('/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/opt/local/bin/ffmpeg');
  else if (platform === 'win32') {
    for (const base of [env.ProgramFiles, env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs'), 'C:\\']) {
      if (base) list.push(path.join(base, 'ffmpeg', 'bin', EXE));
    }
    if (env.LOCALAPPDATA) list.push(path.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', EXE));
  } else list.push('/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/snap/bin/ffmpeg');
  return [...new Set(list)];
}

// The first working ffmpeg: the one chosen in TT Desk, then PATH, then the usual install folders
async function findFfmpeg(chosen) {
  let partial = null;
  for (const file of candidates(chosen)) {
    const info = await inspect(file);
    if (info && info.ok) return info;
    if (info && !partial) partial = info; // found, but missing something: report it
  }
  return partial;
}

module.exports = { findFfmpeg, inspect, candidates, parseProtocols, parseVersion };
