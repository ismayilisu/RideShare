const { Pool, types } = require('pg')
require('dotenv').config({path: require('path').join(__dirname, '../.env')})
types.setTypeParser(1082, value => value) // Preserve calendar dates without timezone shifts.
const db = process.env.DATABASE_URL ? new Pool({
  connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 6000
}) : null
db?.on('error', err => console.error('PostgreSQL pool error', err.code))
module.exports = db
