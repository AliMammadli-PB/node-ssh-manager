const express = require('express');
const { WebSocketServer } = require('ws');
const http = require('http');
const path = require('path');
const { execSync } = require('child_process');
const { Client } = require('ssh2');
const mysql = require('mysql2/promise');
const db = require('./db');

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 3847;

function killProcessOnPort(port) {
  try {
    if (process.platform === 'win32') {
      const out = execSync(`netstat -ano | findstr :${port}`, { encoding: 'utf8', windowsHide: true });
      const pids = new Set();
      for (const line of out.trim().split('\n')) {
        const m = line.trim().match(/\s+(\d+)\s*$/);
        if (m && m[1] !== '0') pids.add(m[1]);
      }
      for (const pid of pids) {
        execSync(`taskkill /PID ${pid} /F`, { stdio: 'ignore', windowsHide: true });
      }
      return pids.size > 0;
    } else {
      execSync(`lsof -ti :${port} | xargs kill -9 2>/dev/null || true`, { stdio: 'ignore' });
      return true;
    }
  } catch (_) {
    return false;
  }
}

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/connections', (req, res) => {
  res.json(db.getConnections());
});

app.get('/api/connections/:id', (req, res) => {
  const c = db.getConnection(parseInt(req.params.id));
  if (!c) return res.status(404).json({ error: 'Bağlantı bulunamadı' });
  res.json(c);
});

app.post('/api/connections', (req, res) => {
  const id = db.addConnection(req.body);
  res.status(201).json({ id });
});

app.put('/api/connections/:id', (req, res) => {
  const id = parseInt(req.params.id);
  if (!db.getConnection(id)) return res.status(404).json({ error: 'Bağlantı bulunamadı' });
  db.updateConnection(id, req.body);
  res.json({ ok: true });
});

app.delete('/api/connections/:id', (req, res) => {
  const id = parseInt(req.params.id);
  if (!db.getConnection(id)) return res.status(404).json({ error: 'Bağlantı bulunamadı' });
  db.deleteConnection(id);
  res.json({ ok: true });
});

app.get('/api/connections/:id/favorites', (req, res) => {
  const id = parseInt(req.params.id);
  if (!db.getConnection(id)) return res.status(404).json({ error: 'Bağlantı bulunamadı' });
  res.json(db.getFavoriteCommands(id));
});

app.get('/api/favorites', (req, res) => {
  res.json(db.getAllFavorites());
});

app.post('/api/connections/:id/favorites', (req, res) => {
  const id = parseInt(req.params.id);
  if (!db.getConnection(id)) return res.status(404).json({ error: 'Bağlantı bulunamadı' });
  const fid = db.addFavoriteCommand(id, req.body);
  res.status(201).json({ id: fid });
});

app.delete('/api/favorites/:id', (req, res) => {
  db.deleteFavoriteCommand(parseInt(req.params.id));
  res.json({ ok: true });
});

app.post('/api/run-command', async (req, res) => {
  const { connectionId, command } = req.body || {};
  const conn = db.getConnection(connectionId);
  if (!conn) return res.status(404).json({ error: 'Bağlantı bulunamadı' });
  if (conn.type !== 'ssh') return res.status(400).json({ error: 'Sadece SSH bağlantıları için geçerli' });

  const ssh = new Client();
  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      ssh.end();
      if (!res.headersSent) res.status(504).json({ error: 'Zaman aşımı' });
      resolve();
    }, 30000);

    ssh.on('ready', () => {
      ssh.exec(command, (err, stream) => {
        if (err) {
          clearTimeout(timeout);
          return res.status(500).json({ error: err.message });
        }
        let out = '';
        stream.on('data', (d) => { out += d.toString(); });
        stream.stderr.on('data', (d) => { out += d.toString(); });
        stream.on('close', (code) => {
          clearTimeout(timeout);
          ssh.end();
          res.json({ output: out, code });
        });
      });
    }).on('error', (err) => {
      clearTimeout(timeout);
      res.status(500).json({ error: err.message });
    }).connect({
      host: conn.host,
      port: conn.port || 22,
      username: conn.username,
      password: conn.password || undefined,
    });
  });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  let connConfig = null;
  let sshClient = null;
  let sshStream = null;
  let mysqlPool = null;

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'connect') {
        const c = db.getConnection(msg.connectionId);
        if (!c) {
          ws.send(JSON.stringify({ type: 'error', text: 'Bağlantı bulunamadı' }));
          return;
        }
        connConfig = c;
        if (c.type === 'ssh') {
          const client = new Client();
          sshClient = client;
          client.on('ready', () => {
            ws.send(JSON.stringify({ type: 'connected', kind: 'ssh' }));
            const extra = c.extra ? tryParse(c.extra) : {};
            client.shell((err, stream) => {
              if (err) {
                send(ws, '\r\nShell error: ' + err.message + '\r\n');
                return;
              }
              sshStream = stream;
              stream.on('data', (d) => send(ws, d.toString()));
              stream.stderr.on('data', (d) => send(ws, d.toString()));
              const cdPath = extra.initialCd || (extra.initialCommand && /cd\s+(\S+)/.exec(extra.initialCommand)?.[1]);
              if (cdPath) {
                setTimeout(() => { if (sshStream) sshStream.write('cd ' + cdPath.replace(/[\r\n]/g, '') + '\n'); }, 800);
              }
            });
          }).on('error', (err) => {
            send(ws, '\r\nSSH error: ' + err.message + '\r\n');
          }).connect({
            host: c.host,
            port: c.port || 22,
            username: c.username,
            password: c.password || undefined,
          });
        } else if (c.type === 'mysql') {
          const extra = c.extra ? tryParse(c.extra) : {};
          const pool = mysql.createPool({
            host: c.host,
            port: c.port || 3306,
            user: c.username,
            password: c.password || undefined,
            database: extra.database || undefined,
            waitForConnections: true,
            multipleStatements: true,
          });
          mysqlPool = pool;
          pool.getConnection()
            .then((conn) => {
              conn.release();
              ws.send(JSON.stringify({ type: 'connected', kind: 'mysql' }));
              send(ws, 'MySQL bağlantısı hazır. SQL yazıp Enter\'a basın.\r\n');
            })
            .catch((err) => {
              send(ws, 'MySQL error: ' + err.message + '\r\n');
            });
        }
      } else if (msg.type === 'input') {
        if (connConfig?.type === 'ssh' && sshStream) {
          sshStream.write(msg.text || '');
        } else if (connConfig?.type === 'mysql' && mysqlPool && msg.text) {
          const sql = msg.text.trim();
          if (!sql) return;
          mysqlPool.query(sql).then(([result]) => {
            let out = '';
            const isResultSet = Array.isArray(result) && result.length > 0 &&
              typeof result[0] === 'object' && result[0] !== null && !Array.isArray(result[0]) &&
              !('affectedRows' in result[0]);
            if (isResultSet) {
              out = formatTable(result) + '\r\n';
            } else {
              const results = Array.isArray(result) ? result : [result];
              for (const r of results) {
                if (Array.isArray(r) && r.length > 0) {
                  out += formatTable(r) + '\r\n';
                } else if (r && typeof r.affectedRows === 'number') {
                  out += 'Query OK, ' + r.affectedRows + ' row(s) affected\r\n';
                } else if (r && typeof r.insertId === 'number') {
                  out += 'Query OK, insert id ' + r.insertId + '\r\n';
                } else if (r && (r.affectedRows !== undefined || r.insertId !== undefined)) {
                  out += 'Query OK\r\n';
                }
              }
            }
            if (out) send(ws, out);
          }).catch((err) => {
            send(ws, 'Error: ' + err.message + '\r\n');
          });
        }
      } else if (msg.type === 'disconnect') {
        sshStream = null;
        if (sshClient) {
          sshClient.end();
          sshClient = null;
        }
        if (mysqlPool) {
          mysqlPool.end();
          mysqlPool = null;
        }
        connConfig = null;
      }
    } catch (e) {
      ws.send(JSON.stringify({ type: 'error', text: String(e.message) }));
    }
  });

  ws.on('close', () => {
    if (sshClient) sshClient.end();
    if (mysqlPool) mysqlPool.end();
  });
});

function send(ws, text) {
  if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'output', text }));
}

function tryParse(s) {
  try { return JSON.parse(s); } catch (_) { return {}; }
}

function formatTable(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return '(0 rows)';
  const keys = Object.keys(rows[0]);
  const colWidth = (key) => Math.max(String(key).length, ...rows.map(r => String(r[key] ?? '').length).concat([8]));
  const widths = keys.map(colWidth);
  const line = widths.map(w => '-'.repeat(w)).join('-+-');
  let out = keys.map((k, i) => k.padEnd(widths[i])).join(' | ') + '\n' + line + '\n';
  for (const row of rows) {
    out += keys.map((k, i) => String(row[k] ?? '').padEnd(widths[i])).join(' | ') + '\n';
  }
  return out;
}

if (killProcessOnPort(PORT)) {
  console.log('Eski islem (port ' + PORT + ') sonlandirildi.');
  const delay = process.platform === 'win32' ? 500 : 200;
  setTimeout(start, delay);
} else {
  start();
}
function start() {
  server.listen(PORT, () => {
    console.log('SSH Manager http://localhost:' + PORT);
  });
}
