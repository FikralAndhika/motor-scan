/**
 * MotorScan Backend Server
 * Node.js + Express + SQLite + WebSocket Bridge untuk ELM327 WiFi
 * Port: 3001 (HTTP API)
 * Port: 3002 (WebSocket Bridge → ELM327 TCP)
 */

const express = require('express')
const cors = require('cors')
const Database = require('better-sqlite3')
const path = require('path')
const fs = require('fs')
const net = require('net')
const { WebSocketServer, WebSocket } = require('ws')
const http = require('http')
const { SerialPort } = require('serialport')

const app = express()
const PORT = 3001
const WS_PORT = 3002
const DB_PATH = path.join(__dirname, 'motorscan.db')

app.use(cors())
app.use(express.json())

// ─── DATABASE SETUP ───────────────────────────────────────────────────────────

const db = new Database(DB_PATH)

// Aktifkan WAL mode untuk performa lebih baik
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

// Buat semua tabel
db.exec(`
  -- Tabel sesi koneksi
  CREATE TABLE IF NOT EXISTS sessions (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    started_at  TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    ended_at    TEXT,
    vehicle     TEXT DEFAULT 'Honda Beat 2025',
    is_demo     INTEGER DEFAULT 0,
    notes       TEXT
  );

  -- Tabel live data (satu row per sample)
  CREATE TABLE IF NOT EXISTS live_data (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id    INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    timestamp     TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    rpm           REAL DEFAULT 0,
    speed         REAL DEFAULT 0,
    tps           REAL DEFAULT 0,
    coolant_temp  REAL DEFAULT 0,
    intake_temp   REAL DEFAULT 0,
    voltage       REAL DEFAULT 12,
    engine_load   REAL DEFAULT 0,
    map_pressure  REAL DEFAULT 0,
    fuel_pressure REAL DEFAULT 0,
    short_fuel_trim REAL DEFAULT 0,
    long_fuel_trim  REAL DEFAULT 0
  );

  -- Tabel DTC history
  CREATE TABLE IF NOT EXISTS dtc_history (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id  INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    detected_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    code        TEXT NOT NULL,
    description TEXT,
    system      TEXT,
    severity    TEXT,
    cleared     INTEGER DEFAULT 0,
    cleared_at  TEXT
  );

  -- Tabel throttle learn log
  CREATE TABLE IF NOT EXISTS throttle_learn_log (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id  INTEGER REFERENCES sessions(id),
    started_at  TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    completed_at TEXT,
    status      TEXT DEFAULT 'started',
    notes       TEXT
  );

  -- Tabel snapshot profile (save kondisi motor)
  CREATE TABLE IF NOT EXISTS snapshots (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at   TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    name         TEXT NOT NULL,
    vehicle      TEXT DEFAULT 'Honda Beat 2025',
    notes        TEXT,
    rpm          REAL DEFAULT 0,
    speed        REAL DEFAULT 0,
    tps          REAL DEFAULT 0,
    coolant_temp REAL DEFAULT 0,
    intake_temp  REAL DEFAULT 0,
    voltage      REAL DEFAULT 12,
    engine_load  REAL DEFAULT 0,
    map_pressure REAL DEFAULT 0,
    fuel_pressure REAL DEFAULT 0,
    short_fuel_trim REAL DEFAULT 0,
    long_fuel_trim  REAL DEFAULT 0,
    dtc_codes    TEXT DEFAULT '[]'
  );

  CREATE INDEX IF NOT EXISTS idx_snapshots_created ON snapshots(created_at);
  CREATE INDEX IF NOT EXISTS idx_live_data_timestamp ON live_data(timestamp);
  CREATE INDEX IF NOT EXISTS idx_dtc_session ON dtc_history(session_id);
  CREATE INDEX IF NOT EXISTS idx_dtc_code ON dtc_history(code);
`)

console.log('✓ Database initialized:', DB_PATH)

// ─── PREPARED STATEMENTS ──────────────────────────────────────────────────────

const stmts = {
  createSession: db.prepare(`
    INSERT INTO sessions (vehicle, is_demo, notes) VALUES (?, ?, ?)
  `),
  endSession: db.prepare(`
    UPDATE sessions SET ended_at = datetime('now','localtime') WHERE id = ?
  `),
  getSession: db.prepare(`SELECT * FROM sessions WHERE id = ?`),
  getAllSessions: db.prepare(`
    SELECT s.*,
      COUNT(DISTINCT ld.id) as data_points,
      COUNT(DISTINCT dh.id) as dtc_count
    FROM sessions s
    LEFT JOIN live_data ld ON ld.session_id = s.id
    LEFT JOIN dtc_history dh ON dh.session_id = s.id
    GROUP BY s.id
    ORDER BY s.started_at DESC
    LIMIT 100
  `),

  insertLiveData: db.prepare(`
    INSERT INTO live_data
      (session_id, rpm, speed, tps, coolant_temp, intake_temp, voltage,
       engine_load, map_pressure, fuel_pressure, short_fuel_trim, long_fuel_trim)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `),
  getLiveDataBySession: db.prepare(`
    SELECT * FROM live_data WHERE session_id = ? ORDER BY timestamp ASC
  `),
  getLiveDataSampled: db.prepare(`
    SELECT * FROM live_data WHERE session_id = ?
    ORDER BY timestamp ASC
  `),

  insertDTC: db.prepare(`
    INSERT INTO dtc_history (session_id, code, description, system, severity)
    VALUES (?, ?, ?, ?, ?)
  `),
  clearDTC: db.prepare(`
    UPDATE dtc_history
    SET cleared = 1, cleared_at = datetime('now','localtime')
    WHERE session_id = ? AND cleared = 0
  `),
  getDTCBySession: db.prepare(`
    SELECT * FROM dtc_history WHERE session_id = ? ORDER BY detected_at DESC
  `),
  getAllDTCHistory: db.prepare(`
    SELECT dh.*, s.started_at as session_date
    FROM dtc_history dh
    JOIN sessions s ON s.id = dh.session_id
    ORDER BY dh.detected_at DESC
    LIMIT 200
  `),
  getDTCStats: db.prepare(`
    SELECT code, description, severity, COUNT(*) as occurrences,
           MAX(detected_at) as last_seen
    FROM dtc_history
    GROUP BY code
    ORDER BY occurrences DESC
  `),

  insertThrottleLog: db.prepare(`
    INSERT INTO throttle_learn_log (session_id, status, notes)
    VALUES (?, ?, ?)
  `),
  completeThrottleLog: db.prepare(`
    UPDATE throttle_learn_log
    SET status = 'completed', completed_at = datetime('now','localtime')
    WHERE id = ?
  `),
  getThrottleLogs: db.prepare(`
    SELECT tl.*, s.started_at as session_date
    FROM throttle_learn_log tl
    LEFT JOIN sessions s ON s.id = tl.session_id
    ORDER BY tl.started_at DESC
    LIMIT 50
  `),
}

// Batch insert live data (lebih efisien)
const insertLiveDataBatch = db.transaction((sessionId, dataArray) => {
  for (const d of dataArray) {
    stmts.insertLiveData.run(
      sessionId, d.rpm, d.speed, d.tps, d.coolantTemp,
      d.intakeTemp, d.voltage, d.engineLoad, d.mapPressure,
      d.fuelPressure, d.shortFuelTrim, d.longFuelTrim
    )
  }
})

// ─── API ROUTES ───────────────────────────────────────────────────────────────

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', db: DB_PATH, time: new Date().toISOString() })
})

// ── SESSIONS ──────────────────────────────────────────────────────────────────

// GET semua sessions
app.get('/api/sessions', (req, res) => {
  try {
    const sessions = stmts.getAllSessions.all()
    res.json({ success: true, data: sessions })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// POST buat session baru
app.post('/api/sessions', (req, res) => {
  try {
    const { vehicle = 'Honda Beat 2025', isDemo = false, notes = '' } = req.body
    const result = stmts.createSession.run(vehicle, isDemo ? 1 : 0, notes)
    res.json({ success: true, sessionId: result.lastInsertRowid })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// PATCH akhiri session
app.patch('/api/sessions/:id/end', (req, res) => {
  try {
    stmts.endSession.run(req.params.id)
    res.json({ success: true })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// GET satu session
app.get('/api/sessions/:id', (req, res) => {
  try {
    const session = stmts.getSession.get(req.params.id)
    if (!session) return res.status(404).json({ success: false, error: 'Session not found' })
    res.json({ success: true, data: session })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// DELETE session
app.delete('/api/sessions/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(req.params.id)
    res.json({ success: true })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// ── LIVE DATA ─────────────────────────────────────────────────────────────────

// POST simpan satu data point
app.post('/api/sessions/:id/data', (req, res) => {
  try {
    const d = req.body
    stmts.insertLiveData.run(
      req.params.id, d.rpm, d.speed, d.tps, d.coolantTemp,
      d.intakeTemp, d.voltage, d.engineLoad, d.mapPressure,
      d.fuelPressure || 0, d.shortFuelTrim, d.longFuelTrim
    )
    res.json({ success: true })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// POST simpan batch data points (lebih efisien)
app.post('/api/sessions/:id/data/batch', (req, res) => {
  try {
    const { data } = req.body
    if (!Array.isArray(data)) return res.status(400).json({ error: 'data must be array' })
    insertLiveDataBatch(req.params.id, data)
    res.json({ success: true, saved: data.length })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// GET live data satu session
app.get('/api/sessions/:id/data', (req, res) => {
  try {
    const data = stmts.getLiveDataBySession.all(req.params.id)
    res.json({ success: true, data, count: data.length })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// ── DTC ───────────────────────────────────────────────────────────────────────

// POST simpan DTC hasil scan
app.post('/api/sessions/:id/dtc', (req, res) => {
  try {
    const { codes } = req.body // array of DTC objects
    if (!Array.isArray(codes)) return res.status(400).json({ error: 'codes must be array' })
    const insertMany = db.transaction(() => {
      for (const c of codes) {
        stmts.insertDTC.run(req.params.id, c.code, c.description, c.system, c.severity)
      }
    })
    insertMany()
    res.json({ success: true, saved: codes.length })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// POST tandai DTC cleared
app.post('/api/sessions/:id/dtc/clear', (req, res) => {
  try {
    stmts.clearDTC.run(req.params.id)
    res.json({ success: true })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// GET DTC history per session
app.get('/api/sessions/:id/dtc', (req, res) => {
  try {
    const data = stmts.getDTCBySession.all(req.params.id)
    res.json({ success: true, data })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// GET semua DTC history (all sessions)
app.get('/api/dtc/history', (req, res) => {
  try {
    const data = stmts.getAllDTCHistory.all()
    res.json({ success: true, data })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// GET statistik DTC (yang paling sering muncul)
app.get('/api/dtc/stats', (req, res) => {
  try {
    const data = stmts.getDTCStats.all()
    res.json({ success: true, data })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// ── THROTTLE LEARN ────────────────────────────────────────────────────────────

app.post('/api/throttle-learn', (req, res) => {
  try {
    const { sessionId, notes = '' } = req.body
    const result = stmts.insertThrottleLog.run(sessionId || null, 'started', notes)
    res.json({ success: true, logId: result.lastInsertRowid })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

app.patch('/api/throttle-learn/:id/complete', (req, res) => {
  try {
    stmts.completeThrottleLog.run(req.params.id)
    res.json({ success: true })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

app.get('/api/throttle-learn', (req, res) => {
  try {
    const data = stmts.getThrottleLogs.all()
    res.json({ success: true, data })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// ── EXPORT CSV ────────────────────────────────────────────────────────────────

// Export live data session sebagai CSV
app.get('/api/sessions/:id/export/csv', (req, res) => {
  try {
    const session = stmts.getSession.get(req.params.id)
    if (!session) return res.status(404).json({ error: 'Session not found' })

    const data = stmts.getLiveDataBySession.all(req.params.id)

    const headers = [
      'timestamp','rpm','speed','tps','coolant_temp','intake_temp',
      'voltage','engine_load','map_pressure','fuel_pressure',
      'short_fuel_trim','long_fuel_trim'
    ]

    const csvRows = [
      `# MotorScan Export — Session ${req.params.id}`,
      `# Vehicle: ${session.vehicle}`,
      `# Started: ${session.started_at}`,
      `# Ended: ${session.ended_at || 'ongoing'}`,
      `# Total points: ${data.length}`,
      '',
      headers.join(','),
      ...data.map(row => headers.map(h => row[h] ?? '').join(','))
    ]

    const filename = `motorscan_session_${req.params.id}_${session.started_at.replace(/[: ]/g,'-')}.csv`
    res.setHeader('Content-Type', 'text/csv')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    res.send(csvRows.join('\n'))
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// Export DTC history sebagai CSV
app.get('/api/dtc/export/csv', (req, res) => {
  try {
    const data = stmts.getAllDTCHistory.all()
    const headers = ['detected_at','code','description','system','severity','cleared','cleared_at','session_date']
    const csvRows = [
      '# MotorScan DTC History Export',
      `# Exported: ${new Date().toLocaleString()}`,
      '',
      headers.join(','),
      ...data.map(row => headers.map(h => `"${row[h] ?? ''}"`).join(','))
    ]
    res.setHeader('Content-Type', 'text/csv')
    res.setHeader('Content-Disposition', 'attachment; filename="motorscan_dtc_history.csv"')
    res.send(csvRows.join('\n'))
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// ── SNAPSHOTS ─────────────────────────────────────────────────────────────────

// GET semua snapshots
app.get('/api/snapshots', (req, res) => {
  try {
    const data = db.prepare('SELECT * FROM snapshots ORDER BY created_at DESC').all()
    res.json({ success: true, data })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// POST simpan snapshot baru
app.post('/api/snapshots', (req, res) => {
  try {
    const { name, vehicle = 'Honda Beat 2025', notes = '', liveData, dtcCodes = [] } = req.body
    const d = liveData || {}
    const result = db.prepare(`
      INSERT INTO snapshots
        (name, vehicle, notes, rpm, speed, tps, coolant_temp, intake_temp,
         voltage, engine_load, map_pressure, fuel_pressure, short_fuel_trim, long_fuel_trim, dtc_codes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      name, vehicle, notes,
      d.rpm || 0, d.speed || 0, d.tps || 0, d.coolantTemp || 0, d.intakeTemp || 0,
      d.voltage || 12, d.engineLoad || 0, d.mapPressure || 0, d.fuelPressure || 0,
      d.shortFuelTrim || 0, d.longFuelTrim || 0,
      JSON.stringify(dtcCodes)
    )
    res.json({ success: true, id: result.lastInsertRowid })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// GET satu snapshot
app.get('/api/snapshots/:id', (req, res) => {
  try {
    const data = db.prepare('SELECT * FROM snapshots WHERE id = ?').get(req.params.id)
    if (!data) return res.status(404).json({ error: 'Not found' })
    data.dtc_codes = JSON.parse(data.dtc_codes || '[]')
    res.json({ success: true, data })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// DELETE snapshot
app.delete('/api/snapshots/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM snapshots WHERE id = ?').run(req.params.id)
    res.json({ success: true })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// Export snapshot CSV
app.get('/api/snapshots/export/csv', (req, res) => {
  try {
    const data = db.prepare('SELECT * FROM snapshots ORDER BY created_at DESC').all()
    const headers = ['id','created_at','name','vehicle','notes','rpm','speed','tps',
      'coolant_temp','intake_temp','voltage','engine_load','map_pressure',
      'fuel_pressure','short_fuel_trim','long_fuel_trim','dtc_codes']
    const rows = [
      '# MotorScan Snapshots Export',
      `# Exported: ${new Date().toLocaleString()}`,
      '',
      headers.join(','),
      ...data.map(r => headers.map(h => `"${r[h] ?? ''}"`).join(','))
    ]
    res.setHeader('Content-Type', 'text/csv')
    res.setHeader('Content-Disposition', 'attachment; filename="motorscan_snapshots.csv"')
    res.send(rows.join('\n'))
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})



// ── LIST COM PORTS (untuk cari port Bluetooth ELM327) ────────────────────────
app.get('/api/ports', async (req, res) => {
  try {
    const ports = await SerialPort.list()
    res.json({ success: true, data: ports })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

app.get('/api/stats', (req, res) => {
  try {
    const totalSessions = db.prepare('SELECT COUNT(*) as count FROM sessions').get()
    const totalDataPoints = db.prepare('SELECT COUNT(*) as count FROM live_data').get()
    const totalDTC = db.prepare('SELECT COUNT(*) as count FROM dtc_history').get()
    const latestSession = db.prepare('SELECT * FROM sessions ORDER BY started_at DESC LIMIT 1').get()
    const maxRPM = db.prepare('SELECT MAX(rpm) as max_rpm FROM live_data').get()
    const avgCoolant = db.prepare('SELECT AVG(coolant_temp) as avg_temp FROM live_data WHERE coolant_temp > 0').get()
    const mostCommonDTC = db.prepare(`
      SELECT code, COUNT(*) as count FROM dtc_history GROUP BY code ORDER BY count DESC LIMIT 1
    `).get()

    res.json({
      success: true,
      data: {
        totalSessions: totalSessions.count,
        totalDataPoints: totalDataPoints.count,
        totalDTC: totalDTC.count,
        latestSession,
        maxRPM: maxRPM.max_rpm || 0,
        avgCoolantTemp: Math.round(avgCoolant.avg_temp || 0),
        mostCommonDTC: mostCommonDTC || null,
      }
    })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// ─── WEBSOCKET BRIDGE (Browser ↔ ELM327 WiFi TCP) ───────────────────────────
/**
 * Browser tidak bisa connect ke raw TCP langsung.
 * Bridge ini:
 *   - Buka WebSocket server di port 3002
 *   - Setiap browser connect, buka TCP connection ke ELM327
 *   - Forward semua data dua arah (browser ↔ ELM327)
 *
 * URL dari browser: ws://localhost:3002?ip=192.168.0.10&port=35000
 */

const wss = new WebSocketServer({ port: WS_PORT })

wss.on('connection', (ws, req) => {
  const url      = new URL(req.url, `http://localhost`)
  const mode     = url.searchParams.get('mode') || 'wifi'
  const elmIP    = url.searchParams.get('ip')   || '192.168.0.10'
  const elmPort  = parseInt(url.searchParams.get('port') || '35000')
  const comPort  = url.searchParams.get('comport') || 'COM3'
  const baudRate = parseInt(url.searchParams.get('baudrate') || '38400')

  if (mode === 'bluetooth') {
    // ── BLUETOOTH MODE via Serial/COM port ────────────────────────────────────
    console.log(`[Bridge] Bluetooth → ${comPort} @ ${baudRate} baud`)
    let serial
    try {
      serial = new SerialPort({ path: comPort, baudRate, autoOpen: false })
    } catch (e) {
      ws.send(`ERROR: ${e.message}\r\n`)
      ws.close()
      return
    }

    serial.open((err) => {
      if (err) {
        console.error(`[Bridge] Serial error: ${err.message}`)
        ws.send(`ERROR: ${err.message}\r\n`)
        ws.close()
        return
      }
      console.log(`[Bridge] ${comPort} opened OK`)
      ws.send('CONNECTED\r\n')
    })

    serial.on('data', (data) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(data)
    })

    ws.on('message', (msg) => {
      if (serial.isOpen) serial.write(msg)
    })

    serial.on('error', (err) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(`ERROR: ${err.message}\r\n`)
        ws.close()
      }
    })

    serial.on('close', () => {
      if (ws.readyState === WebSocket.OPEN) ws.close()
    })

    ws.on('close', () => {
      if (serial && serial.isOpen) serial.close()
    })

  } else {
    // ── WIFI MODE via TCP ──────────────────────────────────────────────────────
    console.log(`[Bridge] WiFi → ${elmIP}:${elmPort}`)
    const tcpSocket = new net.Socket()
    let tcpConnected = false

    tcpSocket.connect(elmPort, elmIP, () => {
      tcpConnected = true
      if (ws.readyState === WebSocket.OPEN) ws.send('CONNECTED\r\n')
    })

    tcpSocket.on('data', (data) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(data)
    })

    ws.on('message', (msg) => {
      if (tcpConnected && !tcpSocket.destroyed) tcpSocket.write(msg)
    })

    tcpSocket.on('error', (err) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(`ERROR: ${err.message}\r\n`)
        ws.close()
      }
    })

    tcpSocket.on('close', () => {
      tcpConnected = false
      if (ws.readyState === WebSocket.OPEN) ws.close()
    })

    ws.on('close', () => {
      if (!tcpSocket.destroyed) tcpSocket.destroy()
    })

    tcpSocket.setTimeout(8000)
    tcpSocket.on('timeout', () => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send('ERROR: Connection timeout\r\n')
        ws.close()
      }
      tcpSocket.destroy()
    })
  }
})

wss.on('listening', () => {
  console.log(`  WS Bridge  : ws://localhost:${WS_PORT}`)
  console.log(`  WiFi mode  : ?ip=192.168.0.10&port=35000`)
  console.log(`  BT mode    : ?mode=bluetooth&comport=COM3`)
})

wss.on('error', (err) => {
  console.error(`[Bridge] Error: ${err.message}`)
})

// ─── START HTTP SERVER ────────────────────────────────────────────────────────

app.listen(PORT, '0.0.0.0', () => {
  console.log('')
  console.log('╔══════════════════════════════════════╗')
  console.log('║     MotorScan Backend Server         ║')
  console.log(`║     HTTP API  → port ${PORT}              ║`)
  console.log(`║     WS Bridge → port ${WS_PORT}              ║`)
  console.log('║     Database: motorscan.db           ║')
  console.log('╚══════════════════════════════════════╝')
  console.log('')
  console.log(`  API    : http://localhost:${PORT}/api/health`)
  console.log(`  Bridge : ws://localhost:${WS_PORT}?ip=192.168.0.10&port=35000`)
  console.log('')
})

module.exports = app
