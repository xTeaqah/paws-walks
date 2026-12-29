import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import pg from 'pg'

const { Pool } = pg

function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return fallback
  }
}

function writeJson(path, value) {
  writeFileSync(path, JSON.stringify(value, null, 2))
}

async function connectPool() {
  if (!process.env.DATABASE_URL) return null

  const attempts = [
    { connectionString: process.env.DATABASE_URL },
    { connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } },
  ]

  let lastError
  for (const config of attempts) {
    const pool = new Pool(config)
    try {
      await pool.query('SELECT 1')
      return pool
    } catch (error) {
      lastError = error
      await pool.end().catch(() => {})
    }
  }

  throw lastError
}

export async function createStore(dataDir) {
  mkdirSync(dataDir, { recursive: true })
  const dbPath = join(dataDir, 'invites.json')
  const configPath = join(dataDir, 'config.json')
  const statePath = join(dataDir, 'state.json')
  const pool = await connectPool()

  if (pool) {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS app_kv (
        key TEXT PRIMARY KEY,
        value JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)

    const migrateFile = async (key, path, fallback) => {
      const existing = await pool.query('SELECT 1 FROM app_kv WHERE key = $1', [key])
      if (existing.rowCount) return
      if (!existsSync(path)) return
      const value = readJson(path, fallback)
      await pool.query(
        `INSERT INTO app_kv (key, value) VALUES ($1, $2::jsonb)
         ON CONFLICT (key) DO NOTHING`,
        [key, JSON.stringify(value)],
      )
    }

    await migrateFile('config', configPath, { walkerKey: '' })
    await migrateFile('invites', dbPath, { invites: [] })
    await migrateFile('state', statePath, null)
    console.log('Wags & Walks is using Postgres')
  } else {
    console.log('Wags & Walks is using local file storage')
  }

  async function readValue(key, path, fallback) {
    if (!pool) return readJson(path, fallback)
    const result = await pool.query('SELECT value, updated_at FROM app_kv WHERE key = $1', [key])
    if (!result.rowCount) return fallback
    return result.rows[0].value
  }

  async function writeValue(key, path, value) {
    if (!pool) {
      writeJson(path, value)
      return statSync(path).mtime.toISOString()
    }
    const result = await pool.query(
      `INSERT INTO app_kv (key, value, updated_at)
       VALUES ($1, $2::jsonb, now())
       ON CONFLICT (key) DO UPDATE
       SET value = EXCLUDED.value, updated_at = now()
       RETURNING updated_at`,
      [key, JSON.stringify(value)],
    )
    return result.rows[0].updated_at.toISOString()
  }

  return {
    usingPostgres: Boolean(pool),
    async loadConfig() {
      return readValue('config', configPath, { walkerKey: '' })
    },
    async saveConfig(config) {
      await writeValue('config', configPath, config)
    },
    async loadInvites() {
      return readValue('invites', dbPath, { invites: [] })
    },
    async saveInvites(db) {
      await writeValue('invites', dbPath, db)
    },
    async loadState() {
      if (!pool) {
        const data = readJson(statePath, null)
        return { data, updatedAt: data ? statSync(statePath).mtime.toISOString() : null }
      }
      const result = await pool.query('SELECT value, updated_at FROM app_kv WHERE key = $1', ['state'])
      if (!result.rowCount || result.rows[0].value == null) {
        return { data: null, updatedAt: null }
      }
      return {
        data: result.rows[0].value,
        updatedAt: result.rows[0].updated_at.toISOString(),
      }
    },
    async saveState(data) {
      const updatedAt = await writeValue('state', statePath, data)
      return { data, updatedAt }
    },
  }
}
