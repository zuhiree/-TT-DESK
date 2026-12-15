// TT Desk Gaming T16a — one answer to "how does this run, and what can I press?"
// Every Gaming Center page asks this module; none decides on its own, so two pages can never disagree and no
// start button can appear without a verified way to start the game.
// Pure functions only (no DOM, no IPC), so they can be unit-tested with node:test.

import { METHOD, STATUS, STATUS_SOURCE, LAUNCH } from './library.js';

// What TT Desk can do with each execution method today (TT_DESK_GAMING_TECHNICAL_RESEARCH.md §0).
//   available: TT Desk starts it itself · partial: depends on the emulator apps on the device
//   official:  only through the maker's own app or web page (TT Desk opens it) · not-yet: no way in TT Desk yet
export const METHOD_STATE = Object.freeze({
  [METHOD.ANDROID_NATIVE.id]: 'available',
  [METHOD.EMULATION.id]: 'partial',
  [METHOD.REMOTE_PLAY.id]: 'official',
  [METHOD.CLOUD.id]: 'official',
  [METHOD.NATIVE_PC.id]: 'not-yet',
  [METHOD.COMPAT_LAYER.id]: 'not-yet',
  [METHOD.PC_TO_PHONE.id]: 'not-yet',
});

export function methodState(methodId) {
  return METHOD_STATE[methodId] || 'not-yet';
}

// The one action a game gets. SHOW: it is running, bring its window forward. PLAY: a verified way to start it.
// TRY: a real way to start it that nobody has confirmed (or that you marked as not working). NONE: no button.
export const ACTION = Object.freeze({ SHOW: 'show', PLAY: 'play', TRY: 'try', NONE: 'none' });

// Why a game has no action. The UI turns these into sentences.
export const WHY = Object.freeze({
  NOT_YET: 'method-not-yet', // the method has no implementation in TT Desk yet (PC, compatibility layer, PC-to-phone)
  NO_DEVICE: 'no-device', // no Android device connected
  OTHER_DEVICE: 'other-device', // the game is on another device than the connected one
  NO_EMULATOR: 'no-emulator', // console game, but no emulator TT Desk can hand games to is installed
  NO_FOLDERS: 'emulator-no-folders', // an emulator is installed, but it cannot be given a game folder
  NO_LAUNCH: 'no-launch', // anything else: TT Desk knows no way to start it
});

const LABEL = { [ACTION.SHOW]: 'gShowWindow', [ACTION.PLAY]: 'gPlay', [ACTION.TRY]: 'gTry' };

function methodOf(id) {
  return Object.values(METHOD).find((m) => m.id === id) || null;
}

// The route of one library entry (library.js). ctx.connectedSerial: the device TT Desk is connected to, or null.
// Returns { method, methodState, runsOn, encodedOn, display, engine, status, verified, tested, action, label, why, next }
export function gameRoute(entry, { connectedSerial = null } = {}) {
  if (!entry) return null;
  const m = methodOf(entry.method);
  const base = {
    id: entry.id,
    method: entry.method,
    methodState: methodState(entry.method),
    runsOn: entry.runsOn ?? (m ? m.runsOn : null),
    encodedOn: entry.encodedOn ?? (m ? m.encodedOn : null),
    display: entry.display || null,
    engine: entry.emulator ? entry.emulator.name : null,
    status: entry.status,
    verified: entry.status === STATUS.SUPPORTED || entry.status === STATUS.PARTIAL,
    tested: entry.statusSource === STATUS_SOURCE.TESTED_BY_YOU || entry.statusSource === STATUS_SOURCE.INSTALLED_NATIVE,
    next: null,
  };
  const none = (why, extra = {}) => ({ ...base, action: ACTION.NONE, label: null, why, ...extra });
  const act = (action) => ({ ...base, action, label: LABEL[action], why: null });
  if (base.methodState === 'not-yet') return none(WHY.NOT_YET);
  if (!entry.launch) {
    if (entry.method === METHOD.EMULATION.id) {
      // the console page is where an emulator can be installed or chosen
      if (entry.emulatorNoFolders) return none(WHY.NO_FOLDERS, { engine: entry.emulatorNoFolders.name, next: 'console-page' });
      return none(WHY.NO_EMULATOR, { next: 'console-page' });
    }
    return none(WHY.NO_LAUNCH);
  }
  if (entry.launch.kind !== LAUNCH.ANDROID_APP && entry.launch.kind !== LAUNCH.EMULATOR) return none(WHY.NO_LAUNCH);
  if (!connectedSerial) return none(WHY.NO_DEVICE);
  if (entry.launch.serial !== connectedSerial) return none(WHY.OTHER_DEVICE);
  if (entry.running) return act(ACTION.SHOW);
  if (base.verified) return act(ACTION.PLAY);
  // only a console game in an installed emulator can be tried; an Android app is always installed (supported)
  if (entry.launch.kind === LAUNCH.EMULATOR && (entry.status === STATUS.NOT_TESTED || entry.status === STATUS.UNSUPPORTED)) return act(ACTION.TRY);
  return none(WHY.NO_LAUNCH);
}

// A route that starts something (Play, Try or Show)
export function canStart(route) {
  return !!route && route.action !== ACTION.NONE;
}

// ------------------------------------------------------------------ console pages

// What a row on a console page can do. Each item is one real button:
//   open: open an installed app in a TT Desk window (game: a game window, ready for TT Live Studio)
//   open-page: open a web page on the device in a game window · install: its Google Play page on the device
//   website: the project's page in the computer's browser
export const OPTION = Object.freeze({ OPEN: 'open', OPEN_PAGE: 'open-page', INSTALL: 'install', WEBSITE: 'website' });

// An emulator row (consoles.js evaluateEmulator result). Not installed and below the published minimum: no button.
export function emulatorActions(e) {
  if (!e || !e.emulator) return [];
  const em = e.emulator;
  if (e.installed) return [{ kind: OPTION.OPEN, pkg: e.installed.pkg, name: em.name, game: true, primary: true, label: 'gOpenEmu', method: METHOD.EMULATION.id }];
  if (!em.get || e.verdict === 'below') return [];
  const out = [];
  if (em.get.play) out.push({ kind: OPTION.INSTALL, pkg: em.get.play, label: 'gGetPlay' });
  if (em.get.url) out.push({ kind: OPTION.WEBSITE, url: em.get.url, label: 'gGetWeb' });
  return out;
}

// An official app or page for a console that cannot run on Android (consoles.js remoteOptions item)
export function remoteActions(o) {
  if (!o) return [];
  const playing = o.method !== 'companion';
  if (o.kind === 'web') {
    if (!/^https:\/\//.test(o.url || '')) return [];
    return [{ kind: OPTION.OPEN_PAGE, url: o.url, name: o.name, game: true, primary: true, label: 'gRmOpenPhone', method: o.method }];
  }
  if (o.installed) return [{ kind: OPTION.OPEN, pkg: o.pkg, name: o.name, game: playing, primary: playing, label: 'gRmOpen', method: playing ? o.method : null }];
  return [{ kind: OPTION.INSTALL, pkg: o.pkg, label: 'gGetPlay' }];
}
