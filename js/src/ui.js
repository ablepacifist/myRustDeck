import "./style.css";
import "./connection";
import * as globals from "./globals";
import { createRemoteKeyboard } from "./keyboard";

const app = document.querySelector('#app');

if (app) {
  app.innerHTML = `
  <div id="connect" style="text-align: center"><table style="display: inline-block">
    <tr><td><span>Host: </span></td><td><input id="host" /></td></tr>
    <tr><td><span>Key: </span></td><td><input id="key" /></td></tr>
    <tr><td><span>Id: </span></td><td><input id="id" /></td></tr>
    <tr><td></td><td><button onclick="connect();">Connect</button></td></tr>
  </table></div>
  <div id="password" style="display: none;">
    <input type="password" id="password" />
    <button id="confirm" onclick="confirm()">Confirm</button>
    <button id="cancel" onclick="cancel();">Cancel</button>
  </div>
  <div id="status" style="display: none;">
    <div id="text" style="line-height: 2em"></div>
    <button id="cancel" onclick="cancel();">Cancel</button>
  </div>
  <div id="canvas" style="display: none;">
    <button id="cancel" onclick="cancel();">Cancel</button>
    <span id="displays"></span>
    <canvas id="player"></canvas>
    <canvas id="test-yuv-decoder-canvas"></canvas>
  </div>
`;

  let player;
  let resolutionRequested = false;
  let resizeTimer;
  window.init();

  // Space available for the remote screen (leaves room for the Cancel and display buttons).
  function availableSize() {
    return { w: window.innerWidth, h: Math.max(100, window.innerHeight - 40) };
  }

  // Scale the canvas (aspect preserved) to fill the window; mouse mapping uses its bounding rect.
  function fitCanvas() {
    const c = document.getElementById('player');
    if (!c || !c.width || !c.height) return;
    const a = availableSize();
    const s = Math.min(a.w / c.width, a.h / c.height);
    c.style.width = Math.floor(c.width * s) + 'px';
    c.style.height = Math.floor(c.height * s) + 'px';
  }

  // Ask the host to switch to a resolution matching this window.
  function requestResolution() {
    const conn = globals.getConn();
    if (!conn || document.querySelector('div#canvas').style.display !== 'block') return;
    const a = availableSize();
    const w = Math.max(640, Math.floor(a.w / 2) * 2);
    const h = Math.max(480, Math.floor(a.h / 2) * 2);
    conn.changeResolution(w, h);
  }

  window.addEventListener('resize', () => {
    fitCanvas();
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(requestResolution, 500);
  });

  document.body.onload = () => {
    const host = document.querySelector('#host');
    host.value = localStorage.getItem('custom-rendezvous-server') || import.meta.env.VITE_RD_HOST || '';
    const id = document.querySelector('#id');
    id.value = localStorage.getItem('id');
    const key = document.querySelector('#key');
    key.value = localStorage.getItem('key') || import.meta.env.VITE_RD_KEY || '';
    player = YUVCanvas.attach(document.getElementById('player'));
    // globals.sendOffCanvas(document.getElementById('player'));
  };

  window.connect = () => {
    const host = document.querySelector('#host');
    localStorage.setItem('custom-rendezvous-server', host.value);
    const id = document.querySelector('#id');
    localStorage.setItem('id', id.value);
    const key = document.querySelector('#key');
    localStorage.setItem('key', key.value);
    const func = async () => {
      const conn = globals.newConn();
      conn.setMsgbox(msgbox);
      conn.setDraw((f) => {
        /*
        if (!(document.getElementById('player').width > 0)) {
          document.getElementById('player').width = f.format.displayWidth;
          document.getElementById('player').height = f.format.displayHeight;
        }
        */
        globals.draw(f);
        player.drawFrame(f);
        fitCanvas();
        if (!resolutionRequested) {
          resolutionRequested = true;
          requestResolution();
        }
      });
      document.querySelector('div#status').style.display = 'block';
      document.querySelector('div#connect').style.display = 'none';
      document.querySelector('div#text').innerHTML = 'Connecting ...';
      await conn.start(id.value);
    };
    func();
  }

  function msgbox(type, title, text) {
    if (!globals.getConn()) return;
    if (type == 'input-password') {
      document.querySelector('div#status').style.display = 'none';
      document.querySelector('div#password').style.display = 'block';
    } else if (!type) {
      document.querySelector('div#canvas').style.display = 'block';
      document.querySelector('div#password').style.display = 'none';
      document.querySelector('div#status').style.display = 'none';
    } else if (type == 'error') {
      document.querySelector('div#status').style.display = 'block';
      document.querySelector('div#canvas').style.display = 'none';
      document.querySelector('div#text').innerHTML = '<div style="color: red; font-weight: bold;">' + text + '</div>';
    } else {
      document.querySelector('div#password').style.display = 'none';
      document.querySelector('div#status').style.display = 'block';
      document.querySelector('div#text').innerHTML = '<div style="font-weight: bold;">' + text + '</div>';
    }
  }

  window.cancel = () => {
    resolutionRequested = false;
    keyboard.releaseHeldKeys();
    globals.close();
    showDisplayButtons();
    document.querySelector('div#connect').style.display = 'block';
    document.querySelector('div#password').style.display = 'none';
    document.querySelector('div#status').style.display = 'none';
    document.querySelector('div#canvas').style.display = 'none';
  }

  window.confirm = () => {
    const password = document.querySelector('input#password').value;
    if (password) {
      document.querySelector('div#password').style.display = 'none';
      globals.getConn().login(password);
    }
  }

  function remoteActive() {
    return globals.getConn() && document.querySelector('div#canvas').style.display === 'block';
  }

  const keyboard = createRemoteKeyboard(globals.getConn);
  document.addEventListener('keydown', (e) => {
    if (!remoteActive()) return;
    e.preventDefault();
    keyboard.onKey(e, true);
  });
  document.addEventListener('keyup', (e) => {
    if (!remoteActive()) return;
    e.preventDefault();
    keyboard.onKey(e, false);
  });
  window.addEventListener('blur', () => keyboard.releaseHeldKeys());

  // One button per host display, shown when the host has more than one. The current one is
  // disabled.
  function showDisplayButtons() {
    const area = document.getElementById('displays');
    area.innerHTML = '';
    const conn = globals.getConn();
    const count = conn ? conn.getDisplayCount() : 0;
    if (count < 2) return;
    for (let index = 0; index < count; index++) {
      const button = document.createElement('button');
      button.textContent = 'Display ' + (index + 1);
      button.disabled = index === conn.getCurrentDisplay();
      button.onclick = () => globals.getConn()?.switchDisplay(index);
      area.appendChild(button);
    }
  }

  // Events from the connection. The host answers a display switch with switch_display; the new
  // display then gets a resolution matching this window, like the first one did.
  window.onGlobalEvent = (json) => {
    const name = JSON.parse(json).name;
    if (name === 'peer_info') {
      showDisplayButtons();
    } else if (name === 'switch_display') {
      resolutionRequested = false;
      showDisplayButtons();
    }
  };

  function sendMouse(e, type, button) {
    const canvas = document.getElementById('player');
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const origin = globals.getConn().getDisplayOrigin();
    const x = origin.x + Math.round((e.clientX - rect.left) * canvas.width / rect.width);
    const y = origin.y + Math.round((e.clientY - rect.top) * canvas.height / rect.height);
    // mask: low 3 bits = 0 move, 1 down, 2 up, 3 wheel; button bits << 3 = left 1, right 2, middle 4
    const buttons = [1, 4, 2][button] || 0; // DOM: 0 left, 1 middle, 2 right
    const mask = type | (buttons << 3);
    globals.getConn().inputMouse(mask, x, y, e.altKey, e.ctrlKey, e.shiftKey, e.metaKey);
  }

  const playerEl = document.getElementById('player');
  playerEl.addEventListener('mousemove', (e) => remoteActive() && sendMouse(e, 0, -1));
  playerEl.addEventListener('mousedown', (e) => { if (remoteActive()) { e.preventDefault(); sendMouse(e, 1, e.button); } });
  playerEl.addEventListener('mouseup', (e) => { if (remoteActive()) { e.preventDefault(); sendMouse(e, 2, e.button); } });
  playerEl.addEventListener('contextmenu', (e) => e.preventDefault());
  playerEl.addEventListener('wheel', (e) => {
    if (!remoteActive()) return;
    e.preventDefault();
    globals.getConn().inputMouse(3, 0, e.deltaY > 0 ? -1 : 1, e.altKey, e.ctrlKey, e.shiftKey, e.metaKey);
  }, { passive: false });
}