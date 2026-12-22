// Remote keyboard: turns browser key events into what the RustDesk host expects.

// KeyboardEvent.code -> RustDesk key names (see KEY_MAP in gen_js_from_hbb.ts).
const CODE_MAP = {
  Enter: 'VK_RETURN', NumpadEnter: 'VK_RETURN', Backspace: 'VK_BACK', Tab: 'VK_TAB',
  Escape: 'VK_ESCAPE', Space: 'VK_SPACE', Delete: 'VK_DELETE', Insert: 'VK_INSERT',
  Home: 'VK_HOME', End: 'VK_END', PageUp: 'VK_PRIOR', PageDown: 'VK_NEXT',
  ArrowLeft: 'VK_LEFT', ArrowRight: 'VK_RIGHT', ArrowUp: 'VK_UP', ArrowDown: 'VK_DOWN',
  ShiftLeft: 'VK_SHIFT', ShiftRight: 'RShift', ControlLeft: 'VK_CONTROL', ControlRight: 'RControl',
  AltLeft: 'VK_MENU', AltRight: 'RAlt', MetaLeft: 'Meta', MetaRight: 'RWin', ContextMenu: 'Apps',
  CapsLock: 'VK_CAPITAL', Pause: 'VK_PAUSE', PrintScreen: 'VK_SNAPSHOT',
  Comma: 'VK_COMMA', Slash: 'VK_SLASH', Semicolon: 'VK_SEMICOLON', Quote: 'VK_QUOTE',
  BracketLeft: 'VK_LBRACKET', BracketRight: 'VK_RBRACKET', Backslash: 'VK_BACKSLASH',
  Minus: 'VK_MINUS', Equal: 'VK_PLUS', NumpadDivide: 'VK_DIVIDE', NumpadMultiply: 'VK_MULTIPLY',
  NumpadSubtract: 'VK_SUBTRACT', NumpadAdd: 'VK_ADD', NumpadDecimal: 'VK_DECIMAL',
};

export function keyName(code) {
  if (CODE_MAP[code]) return CODE_MAP[code];
  let m = /^Key([A-Z])$/.exec(code);
  if (m) return 'VK_' + m[1];
  m = /^Digit(\d)$/.exec(code);
  if (m) return 'VK_' + m[1];
  m = /^Numpad(\d)$/.exec(code);
  if (m) return 'VK_NUMPAD' + m[1];
  if (/^F([1-9]|1[0-2])$/.test(code)) return 'VK_' + code;
  return null;
}

// True when the key types a character. The browser has already applied Shift, Caps Lock, AltGr
// and the keyboard layout, so event.key is the exact character ("A", "!", "@"). A RustDesk 1.4
// host types a character exactly as sent and ignores Shift, so these go as text. Shortcuts with
// Ctrl, Alt or Meta (Ctrl+C) still go as key presses. Space stays a key press so it can be held.
export function typesCharacter(event) {
  if (event.key.length !== 1 || event.code === 'Space') return false;
  if (event.getModifierState?.('AltGraph')) return true;
  return !event.ctrlKey && !event.altKey && !event.metaKey;
}

// Sends key events through connection(). Keys sent as presses are remembered, so only their
// releases are sent, and so they can all be released when this window loses focus (for example
// Alt+Tab on this computer would otherwise leave Alt held down on the host).
export function createRemoteKeyboard(connection) {
  const keysHeldOnHost = new Map(); // event.code -> RustDesk key name

  function onKey(event, down) {
    const conn = connection();
    if (down && typesCharacter(event)) {
      conn.inputString(event.key);
      return;
    }
    const name = down ? keyName(event.code) : keysHeldOnHost.get(event.code);
    if (name) {
      conn.inputKey(name, down, false, event.altKey, event.ctrlKey, event.shiftKey, event.metaKey);
      if (down) keysHeldOnHost.set(event.code, name);
      else keysHeldOnHost.delete(event.code);
    } else if (down && event.key.length === 1) {
      conn.inputString(event.key);
    }
  }

  function releaseHeldKeys() {
    const conn = connection();
    if (conn) {
      for (const name of keysHeldOnHost.values()) {
        conn.inputKey(name, false, false, false, false, false, false);
      }
    }
    keysHeldOnHost.clear();
  }

  return { onKey, releaseHeldKeys };
}
