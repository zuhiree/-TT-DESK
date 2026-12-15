'use strict';
// T06: Performance Center — parsing what the phone reports (recorded/representative outputs)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const P = require('../src/main/perf');

const sample = fs.readFileSync(path.join(__dirname, 'fixtures', 'perf-sample.txt'), 'utf8');

test('one command reads battery, thermal service, CPU time, memory, frequencies and GPU', () => {
  const cmd = P.perfCommand();
  for (const part of ['dumpsys battery', 'dumpsys thermalservice', '/proc/stat', '/proc/meminfo', 'scaling_cur_freq', 'scaling_max_freq', 'cpuinfo_max_freq', 'gpu_busy_percentage', `${P.SEP}end`]) assert.ok(cmd.includes(part), part);
  assert.ok(!/\brm\b|\bsetprop\b|\becho\s+\d+\s*>/.test(cmd), 'only reads, never writes');
});

test('thermal: status by Android\'s scale, HAL temperatures by type, non-temperatures and invalid values left out', () => {
  const t = P.parseThermal(sample.split(`${P.SEP}thermal`)[1]);
  assert.deepStrictEqual([t.status, t.statusName], [2, 'moderate']);
  assert.deepStrictEqual(t.temps.map((x) => [x.name, x.type, x.valueC]), [['cpu-big', 'cpu', 52.3], ['cpu-little', 'cpu', 47.9], ['gpu', 'gpu', 48], ['battery', 'battery', 36.8], ['skin', 'skin', 41.2]]);
  assert.deepStrictEqual(P.THERMAL_STATUS, ['none', 'light', 'moderate', 'severe', 'critical', 'emergency', 'shutdown']);
  // no HAL section: the cached readings are used; no thermal service at all: nothing invented
  assert.deepStrictEqual(P.parseThermal('Thermal Status: 0\nCached temperatures:\n\tTemperature{mValue=33.0, mType=3, mName=skin, mStatus=0}\nHAL Ready: false\n').temps.map((x) => x.name), ['skin']);
  assert.deepStrictEqual(P.parseThermal(''), { status: null, statusName: null, temps: [] });
  assert.strictEqual(P.parseThermal('Thermal Status: 9').status, null);
});

test('a full reading, then CPU load between two readings; capped cores and offline cores', () => {
  const first = P.parsePerf(sample, null, 1000);
  assert.deepStrictEqual(first.battery, { level: 78, charging: true, full: false, plugged: true, present: true, tempC: 36.8, voltageMV: 4231 });
  assert.deepStrictEqual(first.memory, { totalMB: 11523, availableMB: 3906 });
  assert.strictEqual(first.cpu.loadPct, null, 'one reading cannot give a load');
  assert.strictEqual(first.gpu, null, 'GPU load not readable: not shown');
  assert.deepStrictEqual(first.cpu.cores.map((c) => [c.id, c.online, c.curMHz, c.capMHz, c.maxMHz]), [[0, true, 1800, 2000, 2000], [1, true, 1800, 2000, 2000], [2, true, 2400, 2400, 3250], [3, false, null, null, null]]);
  assert.deepStrictEqual(first.cpu.capped, [{ id: 2, capMHz: 2400, maxMHz: 3250 }]);
  const second = P.parsePerf(sample.replace('cpu  1000 10 500 8000', 'cpu  1600 10 800 8300'), first, 3000);
  assert.strictEqual(second.cpu.loadPct, 75, '900 busy of 1200 ticks');
  assert.throws(() => P.parsePerf('@@TTPERF@@bat\nlevel: 5\n'), /perf-incomplete/);
});

test('GPU load only from a file whose format is known (Adreno "NN %")', () => {
  assert.deepStrictEqual(P.parseGpu('/sys/class/kgsl/kgsl-3d0/gpu_busy_percentage 37 %'), { loadPct: 37, source: 'adreno' });
  assert.strictEqual(P.parseGpu('/sys/class/kgsl/kgsl-3d0/gpu_busy_percentage 137 %'), null);
  assert.strictEqual(P.parseGpu('/some/other/file 12'), null);
});

test('warnings: the phone\'s own thermal status first, then battery heat, capped CPU, low memory, low battery', () => {
  const base = P.parsePerf(sample);
  assert.deepStrictEqual(P.warnings(base).map((w) => [w.level, w.id]), [['warn', 'thermal-throttling'], ['warn', 'cpu-capped']]);
  const hot = { ...base, thermal: { ...base.thermal, status: 3, statusName: 'severe' }, battery: { ...base.battery, tempC: 46, level: 10, charging: false }, memory: { totalMB: 8000, availableMB: 300 } };
  assert.deepStrictEqual(P.warnings(hot).map((w) => [w.level, w.id]), [['bad', 'thermal-severe'], ['bad', 'battery-hot'], ['warn', 'cpu-capped'], ['warn', 'memory-low'], ['warn', 'battery-low']]);
  const cool = { ...base, thermal: { status: 0, statusName: 'none', temps: [] }, cpu: { ...base.cpu, capped: [] } };
  assert.deepStrictEqual(P.warnings(cool), []);
  assert.strictEqual(P.warnings({ ...cool, battery: { ...cool.battery, tempC: 41 } })[0].id, 'battery-warm');
});

// The real command in a real POSIX shell: Linux has the same /proc formats as Android (no dumpsys here)
const onLinux = process.platform === 'linux' && fs.existsSync('/proc/stat');
(onLinux ? test : test.skip)('the command runs in a real shell and its /proc readings parse (Linux test machine)', async () => {
  const { execFileSync } = require('child_process');
  const run = () => execFileSync('/bin/sh', ['-c', P.perfCommand()], { encoding: 'utf8' });
  const first = P.parsePerf(run());
  await new Promise((r) => setTimeout(r, 300));
  const second = P.parsePerf(run(), first);
  assert.ok(first.memory && first.memory.totalMB > 100, JSON.stringify(first.memory));
  assert.strictEqual(first.cpu.readable, true);
  assert.ok(second.cpu.loadPct !== null && second.cpu.loadPct >= 0 && second.cpu.loadPct <= 100);
  assert.deepStrictEqual(first.thermal, { status: null, statusName: null, temps: [] }, 'no thermal service here: nothing invented');
  assert.strictEqual(first.battery.level, null);
});
