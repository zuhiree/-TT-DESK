// KeyboardEvent.code -> Android KeyEvent keycode
export const KEYCODE = {
  HOME: 3, BACK: 4, CALL: 5, ENDCALL: 6,
  DPAD_UP: 19, DPAD_DOWN: 20, DPAD_LEFT: 21, DPAD_RIGHT: 22, DPAD_CENTER: 23,
  VOLUME_UP: 24, VOLUME_DOWN: 25, POWER: 26, CAMERA: 27,
  ENTER: 66, DEL: 67, TAB: 61, SPACE: 62, MENU: 82, SEARCH: 84,
  MEDIA_PLAY_PAUSE: 85, MEDIA_STOP: 86, MEDIA_NEXT: 87, MEDIA_PREVIOUS: 88,
  PAGE_UP: 92, PAGE_DOWN: 93, ESCAPE: 111, FORWARD_DEL: 112,
  CTRL_LEFT: 113, CTRL_RIGHT: 114, CAPS_LOCK: 115,
  MOVE_HOME: 122, MOVE_END: 123, INSERT: 124,
  APP_SWITCH: 187, NOTIFICATION: 83, VOLUME_MUTE: 164, SLEEP: 223, WAKEUP: 224,
};

const map = {
  Enter: 66, NumpadEnter: 66, Backspace: 67, Delete: 112, Tab: 61, Space: 62, Escape: 111,
  ArrowUp: 19, ArrowDown: 20, ArrowLeft: 21, ArrowRight: 22,
  Home: 122, End: 123, PageUp: 92, PageDown: 93, Insert: 124,
  ShiftLeft: 59, ShiftRight: 60, ControlLeft: 113, ControlRight: 114,
  AltLeft: 57, AltRight: 58, MetaLeft: 117, MetaRight: 118, CapsLock: 115,
  Minus: 69, Equal: 70, BracketLeft: 71, BracketRight: 72, Backslash: 73,
  Semicolon: 74, Quote: 75, Slash: 76, Comma: 55, Period: 56, Backquote: 68,
  ContextMenu: 82,
};
for (let i = 0; i < 26; i++) map['Key' + String.fromCharCode(65 + i)] = 29 + i;
for (let i = 0; i < 10; i++) {
  map['Digit' + i] = 7 + i;
  map['Numpad' + i] = 144 + i;
}
for (let i = 1; i <= 12; i++) map['F' + i] = 130 + i;
map.NumpadAdd = 157; map.NumpadSubtract = 156; map.NumpadMultiply = 155; map.NumpadDivide = 154; map.NumpadDecimal = 158;

export function androidKeycode(code) {
  return map[code] ?? 0;
}

// Short label for a key binding, shown on game-control overlays
export function keyLabel(code) {
  if (!code) return '?';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'N' + code.slice(6);
  const names = {
    Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'RShift', ControlLeft: 'Ctrl', ControlRight: 'RCtrl',
    AltLeft: 'Alt', AltRight: 'RAlt', Tab: 'Tab', CapsLock: 'Caps', Enter: 'Enter', Backquote: '`',
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc',
    Mouse0: 'LMB', Mouse1: 'MMB', Mouse2: 'RMB', Mouse3: 'M4', Mouse4: 'M5',
    WheelUp: 'Wheel↑', WheelDown: 'Wheel↓', Minus: '-', Equal: '=', Comma: ',', Period: '.', Slash: '/',
    Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  };
  return names[code] ?? code;
}
