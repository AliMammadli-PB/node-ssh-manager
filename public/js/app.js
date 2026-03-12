const API = '/api';
const PANELS = [1, 2];
const wsByPanel = { 1: null, 2: null };
const connectionIdByPanel = { 1: null, 2: null };

const SHORTCUTS = [
  { keys: 'Ctrl+C', descKey: 'shortcut_CtrlC' },
  { keys: 'Ctrl+V', descKey: 'shortcut_CtrlV' },
  { keys: 'Ctrl+L', descKey: 'shortcut_CtrlL' },
  { keys: 'Ctrl+A', descKey: 'shortcut_CtrlA' },
  { keys: 'Ctrl+U', descKey: 'shortcut_CtrlU' },
  { keys: 'Ctrl+K', descKey: 'shortcut_CtrlK' },
  { keys: 'Escape', descKey: 'shortcut_Escape' },
];

const $ = (id) => document.getElementById(id);
const $connectionList = $('connection-list');
const $favoriteList = $('favorite-list');
const $modalOverlay = $('modal-overlay');
const $modalConnection = $('modal-connection');
const $modalFavorite = $('modal-favorite');
const $formConnection = $('form-connection');
const $formFavorite = $('form-favorite');

function panelEl(panelId) {
  return document.querySelector('.terminal-panel[data-panel="' + panelId + '"]');
}
function panelQuery(panelId, selector) {
  const el = panelEl(panelId);
  return el ? el.querySelector(selector) : null;
}

function api(path, options = {}) {
  const url = path.startsWith('http') ? path : `${API}${path}`;
  const opts = {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  };
  if (options.body && typeof options.body === 'object' && !(options.body instanceof FormData)) {
    opts.body = JSON.stringify(options.body);
  }
  return fetch(url, opts).then(async (r) => {
    const data = r.ok ? (await r.json().catch(() => ({}))) : { error: (await r.json().catch(() => ({}))).error || r.statusText };
    if (!r.ok) throw new Error(data.error || 'İstek başarısız');
    return data;
  });
}

function escapeHtmlForTerminal(s) {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

function ansiToHtml(raw) {
  const ESC = '\x1b';
  let html = '';
  let i = 0;
  while (i < raw.length) {
    if (raw[i] === ESC && raw[i + 1] === '[') {
      let j = i + 2;
      while (j < raw.length && raw[j] !== 'm' && raw[j] !== 'h' && raw[j] !== 'l' && raw[j] !== 'H' && raw[j] !== 'J') j++;
      const letter = raw[j] || '';
      const code = raw.slice(i + 2, j);
      if (letter === 'm') {
        const parts = code.split(';').map((p) => parseInt(p, 10));
        const has = (x) => parts.includes(x);
        if (has(0)) html += '</span>';
        else if (has(31)) html += '<span class="term-red">';
        else if (has(32)) html += '<span class="term-green">';
        else if (has(33)) html += '<span class="term-yellow">';
        else if (has(34)) html += '<span class="term-blue">';
        else if (has(35)) html += '<span class="term-magenta">';
        else if (has(36)) html += '<span class="term-cyan">';
        else if (has(90)) html += '<span class="term-dim">';
        else if (has(1)) html += '<span class="term-bold">';
        else if (has(22) || has(39)) html += '</span>';
      }
      i = j + 1;
      continue;
    }
    if (raw[i] === ESC && raw[i + 1] === ']') {
      let j = i + 2;
      while (j < raw.length && raw[j] !== '\x07' && raw[j] !== ESC) j++;
      i = j + (raw[j] === '\x07' ? 1 : 0);
      continue;
    }
    if (raw[i] === ESC) {
      let j = i + 1;
      while (j < raw.length && j < i + 20 && /[a-zA-Z]/.test(raw[j]) === false) j++;
      i = j + 1;
      continue;
    }
    html += escapeHtmlForTerminal(raw[i]);
    i++;
  }
  return html;
}

function appendTerminal(text, panelId) {
  const out = panelQuery(panelId, '.terminal-output');
  if (!out) return;
  out.innerHTML += ansiToHtml(text);
  out.scrollTop = out.scrollHeight;
}

function setConnected(connected, kind, panelId) {
  const btnConnect = panelQuery(panelId, '.btn-connect');
  const btnDisconnect = panelQuery(panelId, '.btn-disconnect');
  const status = panelQuery(panelId, '.connection-status');
  const prompt = panelQuery(panelId, '.terminal-prompt');
  if (btnConnect) btnConnect.classList.toggle('hidden', connected);
  if (btnDisconnect) btnDisconnect.classList.toggle('hidden', !connected);
  if (status) {
    status.textContent = connected ? `Bağlı (${kind})` : '';
    status.classList.toggle('connected', connected);
  }
  if (prompt) prompt.textContent = kind === 'mysql' ? 'mysql>' : '$';
  if (!connected) connectionIdByPanel[panelId] = null;
}

function connectWebSocket(connectionId, panelId) {
  if (wsByPanel[panelId] && wsByPanel[panelId].readyState === 1) wsByPanel[panelId].close();
  const base = location.origin.replace(/^http/, 'ws');
  const ws = new WebSocket(`${base}/ws`);
  wsByPanel[panelId] = ws;
  ws.onopen = () => {
    ws.send(JSON.stringify({ type: 'connect', connectionId }));
  };
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === 'output') appendTerminal(msg.text, panelId);
    if (msg.type === 'connected') {
      connectionIdByPanel[panelId] = connectionId;
      setConnected(true, msg.kind, panelId);
    }
    if (msg.type === 'error') appendTerminal('\r\n[Hata] ' + msg.text + '\r\n', panelId);
  };
  ws.onclose = () => setConnected(false, null, panelId);
  ws.onerror = () => appendTerminal('\r\nWebSocket bağlantı hatası.\r\n', panelId);
}

function getFirstFreePanel() {
  if (!connectionIdByPanel[1]) return 1;
  if (!connectionIdByPanel[2]) return 2;
  return null;
}

function loadConnections() {
  api('/connections').then((list) => {
    $connectionList.innerHTML = '';
    PANELS.forEach((p) => {
      const sel = panelQuery(p, '.connection-select');
      if (sel) sel.innerHTML = '<option value="">' + (window.I18N ? window.I18N.t('selectConnection') : 'Bağlantı seçin') + '</option>';
    });
    list.forEach((c) => {
      const li = document.createElement('li');
      li.innerHTML = `
        <button type="button" data-id="${c.id}" data-type="${c.type}" class="conn-item">
          <span class="conn-type">${c.type}</span>
          <span>${escapeHtml(c.name)}</span>
          <span class="conn-actions">
            <button type="button" class="btn btn-ghost btn-sm btn-edit-conn" data-id="${c.id}" title="Düzenle">✎</button>
            <button type="button" class="btn btn-ghost btn-sm btn-add-fav" data-id="${c.id}" title="Favori ekle">+</button>
            <button type="button" class="btn btn-ghost btn-sm btn-delete-conn" data-id="${c.id}" title="Sil">×</button>
          </span>
        </button>`;
      $connectionList.appendChild(li);
      PANELS.forEach((p) => {
        const opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = `${c.name} (${c.type})`;
        const sel = panelQuery(p, '.connection-select');
        if (sel) sel.appendChild(opt);
      });
    });
    bindConnectionList();
  }).catch((err) => alert(err.message));
}

function bindConnectionList() {
  $connectionList.querySelectorAll('.conn-item').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      if (e.target.closest('.conn-actions')) return;
      const id = parseInt(btn.dataset.id);
      const free = getFirstFreePanel();
      if (free !== null) {
        const sel = panelQuery(free, '.connection-select');
        if (sel) sel.value = String(id);
        panelQuery(free, '.terminal-output').textContent = '';
        appendTerminal('Bağlanıyor...\r\n', free);
        connectWebSocket(id, free);
      } else {
        if (!confirm('İki panel de dolu. 1. paneli kapatıp burada bağlan?')) return;
        if (wsByPanel[1] && wsByPanel[1].readyState === 1) {
          wsByPanel[1].send(JSON.stringify({ type: 'disconnect' }));
          wsByPanel[1].close();
        }
        const sel = panelQuery(1, '.connection-select');
        if (sel) sel.value = String(id);
        panelQuery(1, '.terminal-output').textContent = '';
        appendTerminal('Bağlanıyor...\r\n', 1);
        connectWebSocket(id, 1);
      }
    });
  });
  $connectionList.querySelectorAll('.btn-edit-conn').forEach((b) => {
    b.addEventListener('click', (e) => { e.stopPropagation(); openConnectionModal(parseInt(b.dataset.id)); });
  });
  $connectionList.querySelectorAll('.btn-add-fav').forEach((b) => {
    b.addEventListener('click', (e) => { e.stopPropagation(); openFavoriteModal(parseInt(b.dataset.id)); });
  });
  $connectionList.querySelectorAll('.btn-delete-conn').forEach((b) => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!confirm('Bu bağlantıyı silmek istediğinize emin misiniz?')) return;
      api(`/connections/${b.dataset.id}`, { method: 'DELETE' }).then(() => loadConnections()).catch((err) => alert(err.message));
    });
  });
}

function loadFavorites() {
  api('/favorites').then((list) => {
    $favoriteList.innerHTML = '';
    list.forEach((f) => {
      const li = document.createElement('li');
      li.innerHTML = `
        <button type="button" class="fav-item" data-conn-id="${f.connection_id}" data-cmd="${escapeHtml(f.command)}" title="${escapeHtml(f.command)}">
          <span class="fav-label">${escapeHtml(f.label)}</span>
          <span class="conn-type">${f.connection_type}</span>
        </button>`;
      $favoriteList.appendChild(li);
    });
    $favoriteList.querySelectorAll('.fav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const connId = parseInt(btn.dataset.connId);
        const cmd = btn.dataset.cmd;
        let panelId = null;
        if (connectionIdByPanel[1] === connId) panelId = 1;
        else if (connectionIdByPanel[2] === connId) panelId = 2;
        if (panelId !== null) {
          const ws = wsByPanel[panelId];
          if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'input', text: cmd + '\n' }));
          return;
        }
        panelId = getFirstFreePanel();
        if (panelId !== null) {
          const sel = panelQuery(panelId, '.connection-select');
          if (sel) sel.value = String(connId);
          panelQuery(panelId, '.terminal-output').textContent = '';
          appendTerminal('Favori komut için bağlanıyor...\r\n', panelId);
          connectWebSocket(connId, panelId);
          const check = setInterval(() => {
            if (connectionIdByPanel[panelId] === connId && wsByPanel[panelId] && wsByPanel[panelId].readyState === 1) {
              clearInterval(check);
              setTimeout(() => {
                wsByPanel[panelId].send(JSON.stringify({ type: 'input', text: cmd + '\n' }));
              }, 600);
            }
          }, 150);
          setTimeout(() => clearInterval(check), 15000);
        } else {
          appendTerminal('İki panel de dolu. Bir paneli kapatıp tekrar deneyin.\r\n', 1);
        }
      });
    });
  }).catch(() => {});
}

function escapeHtml(s) {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

function openConnectionModal(id) {
  $modalConnection.classList.remove('hidden');
  $modalOverlay.classList.remove('hidden');
  $('modal-connection-title').textContent = window.I18N ? window.I18N.t(id ? 'editConnectionTitle' : 'newConnectionTitle') : (id ? 'Bağlantıyı düzenle' : 'Yeni bağlantı');
  $('conn-id').value = id || '';
  if (id) {
    api(`/connections/${id}`).then((c) => {
      $('conn-name').value = c.name;
      $('conn-type').value = c.type;
      $('conn-host').value = c.host;
      $('conn-port').value = c.port || '';
      $('conn-username').value = c.username;
      $('conn-password').value = c.password || '';
      $('conn-extra').value = c.extra || '';
    });
  } else {
    $formConnection.reset();
    $('conn-id').value = '';
  }
}

function openFavoriteModal(connectionId) {
  $('fav-conn-id').value = connectionId;
  $formFavorite.reset();
  $modalFavorite.classList.remove('hidden');
  $modalOverlay.classList.remove('hidden');
}

function closeModals() {
  $modalOverlay.classList.add('hidden');
  $modalConnection.classList.add('hidden');
  $modalFavorite.classList.add('hidden');
}

PANELS.forEach((panelId) => {
  const btnConnect = panelQuery(panelId, '.btn-connect');
  const btnDisconnect = panelQuery(panelId, '.btn-disconnect');
  const input = panelQuery(panelId, '.terminal-input');
  const btnInterrupt = panelQuery(panelId, '.btn-terminal-interrupt');

  if (btnConnect) {
    btnConnect.addEventListener('click', () => {
      const sel = panelQuery(panelId, '.connection-select');
      const id = sel ? sel.value : '';
      if (!id) { alert('Önce bir bağlantı seçin'); return; }
      const out = panelQuery(panelId, '.terminal-output');
      if (out) out.textContent = '';
      appendTerminal('Bağlanıyor...\r\n', panelId);
      connectWebSocket(parseInt(id), panelId);
    });
  }
  if (btnDisconnect) {
    btnDisconnect.addEventListener('click', () => {
      if (wsByPanel[panelId] && wsByPanel[panelId].readyState === 1) {
        wsByPanel[panelId].send(JSON.stringify({ type: 'disconnect' }));
        wsByPanel[panelId].close();
      }
      setConnected(false, null, panelId);
    });
  }
  if (input) {
    input.addEventListener('keydown', (e) => {
      if (e.ctrlKey && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault();
        appendTerminal('^C\r\n', panelId);
        sendTerminalInput('\x03', panelId);
        return;
      }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const text = input.value + '\n';
      input.value = '';
      appendTerminal(text, panelId);
      sendTerminalInput(text, panelId);
    });
  }
  if (btnInterrupt) {
    btnInterrupt.addEventListener('click', () => {
      appendTerminal('^C\r\n', panelId);
      sendTerminalInput('\x03', panelId);
    });
  }
  const btnFullscreen = panelQuery(panelId, '.btn-fullscreen');
  if (btnFullscreen) {
    btnFullscreen.addEventListener('click', () => {
      const panel = panelEl(panelId);
      if (panel) panel.classList.toggle('terminal-panel-fullscreen');
    });
  }
});

function sendTerminalInput(text, panelId) {
  const ws = wsByPanel[panelId];
  if (!ws || ws.readyState !== 1) {
    appendTerminal((text && text !== '\x03' ? text : '') + 'Bağlı değil. Önce bağlantı seçip Bağlan\'a tıklayın.\r\n', panelId);
    return;
  }
  if (text !== undefined && text !== '\x03') appendTerminal(text, panelId);
  ws.send(JSON.stringify({ type: 'input', text: text || '' }));
}

$formConnection.addEventListener('submit', (e) => {
  e.preventDefault();
  const id = $('conn-id').value;
  const payload = {
    name: $('conn-name').value.trim(),
    type: $('conn-type').value,
    host: $('conn-host').value.trim(),
    port: parseInt($('conn-port').value, 10) || ($('conn-type').value === 'ssh' ? 22 : 3306),
    username: $('conn-username').value.trim(),
    password: $('conn-password').value,
    extra: $('conn-extra').value.trim() || null,
  };
  const req = id
    ? api(`/connections/${id}`, { method: 'PUT', body: payload })
    : api('/connections', { method: 'POST', body: payload });
  req.then(() => { closeModals(); loadConnections(); loadFavorites(); }).catch((err) => alert(err.message));
});

$formFavorite.addEventListener('submit', (e) => {
  e.preventDefault();
  const connectionId = $('fav-conn-id').value;
  api(`/connections/${connectionId}/favorites`, {
    method: 'POST',
    body: { label: $('fav-label').value.trim(), command: $('fav-command').value.trim() },
  }).then(() => { closeModals(); loadFavorites(); }).catch((err) => alert(err.message));
});

$modalOverlay.querySelectorAll('.modal-close, .modal-cancel').forEach((el) => {
  el.addEventListener('click', closeModals);
});
$modalOverlay.addEventListener('click', (e) => { if (e.target === $modalOverlay) closeModals(); });

$('btn-add-connection').addEventListener('click', () => openConnectionModal(null));

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.terminal-panel-fullscreen').forEach((el) => el.classList.remove('terminal-panel-fullscreen'));
  }
});

function openShortcutsPanel() {
  const panel = $('shortcuts-panel');
  const overlay = $('shortcuts-overlay');
  if (panel && overlay) {
    panel.classList.add('open');
    panel.setAttribute('aria-hidden', 'false');
    overlay.classList.remove('hidden');
    overlay.setAttribute('aria-hidden', 'false');
    renderShortcuts();
    $('shortcuts-search').value = '';
    $('shortcut-detail').hidden = true;
    $('shortcuts-search').focus();
  }
}

function closeShortcutsPanel() {
  const panel = $('shortcuts-panel');
  const overlay = $('shortcuts-overlay');
  if (panel && overlay) {
    panel.classList.remove('open');
    panel.setAttribute('aria-hidden', 'true');
    overlay.classList.add('hidden');
    overlay.setAttribute('aria-hidden', 'true');
  }
}

function renderShortcuts(filter) {
  const list = $('shortcuts-list');
  const detail = $('shortcut-detail');
  if (!list) return;
  const q = (filter || '').toLowerCase();
  const items = SHORTCUTS.filter((s) => !q || s.keys.toLowerCase().includes(q) || (window.I18N && window.I18N.t(s.descKey).toLowerCase().includes(q)));
  list.innerHTML = items
    .map(
      (s) =>
        '<li><button type="button" class="shortcut-item" data-desc-key="' +
        s.descKey +
        '"><kbd>' +
        escapeHtmlForTerminal(s.keys) +
        '</kbd></button></li>'
    )
    .join('');
  list.querySelectorAll('.shortcut-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const descKey = btn.getAttribute('data-desc-key');
      if (detail && window.I18N) {
        detail.textContent = window.I18N.t(descKey);
        detail.hidden = false;
      }
    });
  });
}

if ($('btn-shortcuts')) {
  $('btn-shortcuts').addEventListener('click', openShortcutsPanel);
}
if ($('shortcuts-overlay')) {
  $('shortcuts-overlay').addEventListener('click', closeShortcutsPanel);
}
if (document.querySelector('.btn-close-shortcuts')) {
  document.querySelector('.btn-close-shortcuts').addEventListener('click', closeShortcutsPanel);
}
if ($('shortcuts-search')) {
  $('shortcuts-search').addEventListener('input', (e) => renderShortcuts(e.target.value));
}

if ($('lang-select')) {
  $('lang-select').addEventListener('change', (e) => {
    window.I18N && window.I18N.setLocale(e.target.value);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  if (window.I18N) window.I18N.setLocale(window.I18N.locale);
});

loadConnections();
loadFavorites();
