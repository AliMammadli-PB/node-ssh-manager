const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
const dbPath = path.join(dataDir, 'app.db');

function initDb() {
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS connections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('ssh', 'mysql')),
      host TEXT NOT NULL,
      port INTEGER NOT NULL,
      username TEXT NOT NULL,
      password TEXT,
      extra TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS favorite_commands (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      connection_id INTEGER NOT NULL,
      label TEXT NOT NULL,
      command TEXT NOT NULL,
      sort_order INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (connection_id) REFERENCES connections(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_fav_conn ON favorite_commands(connection_id);
  `);

  const columns = db.prepare("PRAGMA table_info(connections)").all();
  const hasUserId = columns.some((c) => c.name === 'user_id');
  if (hasUserId) {
    db.exec(`
      CREATE TABLE connections_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('ssh', 'mysql')),
        host TEXT NOT NULL,
        port INTEGER NOT NULL,
        username TEXT NOT NULL,
        password TEXT,
        extra TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO connections_new (id, name, type, host, port, username, password, extra, created_at)
      SELECT id, name, type, host, port, username, password, extra, created_at FROM connections;
      DROP TABLE connections;
      ALTER TABLE connections_new RENAME TO connections;
    `);
  }

  return db;
}

const db = initDb();

module.exports = {
  db,
  getConnections() {
    return db.prepare('SELECT * FROM connections ORDER BY name').all();
  },
  getConnection(id) {
    return db.prepare('SELECT * FROM connections WHERE id = ?').get(id);
  },
  addConnection({ name, type, host, port, username, password, extra }) {
    const r = db.prepare(
      'INSERT INTO connections (name, type, host, port, username, password, extra) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(name, type, host, port || (type === 'ssh' ? 22 : 3306), username, password || '', extra || null);
    return r.lastInsertRowid;
  },
  updateConnection(id, { name, type, host, port, username, password, extra }) {
    return db.prepare(
      'UPDATE connections SET name=?, type=?, host=?, port=?, username=?, password=?, extra=? WHERE id=?'
    ).run(name, type, host, port, username, password || '', extra || null, id);
  },
  deleteConnection(id) {
    return db.prepare('DELETE FROM connections WHERE id = ?').run(id);
  },
  getFavoriteCommands(connectionId) {
    return db.prepare(
      'SELECT * FROM favorite_commands WHERE connection_id = ? ORDER BY sort_order, id'
    ).all(connectionId);
  },
  getAllFavorites() {
    return db.prepare(`
      SELECT fc.*, c.name as connection_name, c.type as connection_type
      FROM favorite_commands fc
      JOIN connections c ON c.id = fc.connection_id
      ORDER BY c.name, fc.sort_order
    `).all();
  },
  addFavoriteCommand(connectionId, { label, command }) {
    const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order),0) as m FROM favorite_commands WHERE connection_id = ?').get(connectionId);
    const sortOrder = (maxOrder?.m ?? 0) + 1;
    const r = db.prepare(
      'INSERT INTO favorite_commands (connection_id, label, command, sort_order) VALUES (?, ?, ?, ?)'
    ).run(connectionId, label, command, sortOrder);
    return r.lastInsertRowid;
  },
  deleteFavoriteCommand(id) {
    return db.prepare('DELETE FROM favorite_commands WHERE id = ?').run(id);
  },
};
