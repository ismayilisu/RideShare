require('dotenv').config()
if (process.env.DIRECT_URL) process.env.DATABASE_URL = process.env.DIRECT_URL
const db = require('./config/db')
if (!db) throw new Error('Set DATABASE_URL in backend_app/.env first.')
const sql = require('fs').readFileSync(__dirname + '/schema.sql', 'utf8')
db.query(sql).then(() => console.log('RideShare schema ready'))
  .catch(err => {console.error('Schema setup failed', err.code, err.message); process.exitCode = 1})
  .finally(() => db.end())

