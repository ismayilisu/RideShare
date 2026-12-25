const express = require('express')
const { Server } = require('socket.io')
const { initializeApp } = require('firebase-admin/app')
const { getAuth } = require('firebase-admin/auth')
const path = require('node:path')
const pool = require('./config/db')
const env = process.env
const future = "r.date + r.time > (now() AT TIME ZONE 'Asia/Kolkata')"

const firebase = env.FIREBASE_PROJECT_ID && initializeApp({projectId:env.FIREBASE_PROJECT_ID})
async function verify(token) {
  if (!firebase) throw new Error('Firebase not configured')
  return getAuth(firebase).verifyIdToken(token)
}

function createServer(db = pool, verifyToken = verify) {
  const app = express()
  const server = require('http').createServer(app)
  const cors = {origin: env.RENDER_EXTERNAL_URL || env.FRONTEND_ORIGIN || 'http://localhost:5173'}
  const io = new Server(server, {cors})
  app.use(require('cors')(cors))
  app.use(express.json({limit:'2mb'}))
  app.get('/firebase-config',(_,res)=>{
    if (!env.FIREBASE_WEB_API_KEY || !env.FIREBASE_PROJECT_ID) return res.sendStatus(503)
    res.json({projectId:env.FIREBASE_PROJECT_ID,apiKey:env.FIREBASE_WEB_API_KEY,
      authDomain:env.FIREBASE_PROJECT_ID+'.firebaseapp.com'})
  })
  const rows = async (sql, params=[]) => (await db.query(sql, params)).rows
  const one = async (...args) => (await rows(...args))[0]
  function fail(status, message) { throw Object.assign(new Error(message), {status}) }

  async function identity(auth) {
    if (!auth?.startsWith('Bearer ')) fail(401,'Sign in to continue.')
    let claims
    try { claims = await verifyToken(auth.slice(7)) }
    catch { fail(401,'Session invalid. Please sign in again.') }
    if (!claims.uid || !claims.email) fail(401,'An email account is required.')
    const existing = await one('SELECT id FROM users WHERE firebase_uid=$1',[claims.uid])
    if (existing) return existing.id
    const name = 'Rider-' + require('node:crypto').createHash('sha256').update(claims.uid).digest('hex').slice(0,10)
    return (await one(`INSERT INTO users(firebase_uid,username,email) VALUES ($1,$2,$3)
      ON CONFLICT(firebase_uid) DO UPDATE SET firebase_uid=excluded.firebase_uid RETURNING id`,
      [claims.uid,name,claims.email])).id
  }
  app.use(['/auto','/getdir','/getcor'], async (req,res,next)=>{
    try { await identity(req.headers.authorization); next() } catch(err){ next(err) }
  })
  require('./maps')(app)

  function api(method,path,handler,privateRoute=true){
    app[method](path,async(req,res,next)=>{
      try {
        if(!db) fail(503,'Set DATABASE_URL in backend_app/.env and restart the API.')
        const id = privateRoute ? await identity(req.headers.authorization) : null
        res.json(await handler(req,id))
      } catch(err){next(err)}
    })
  }
  api('get','/health',async()=>{
    await rows('SELECT id FROM rides LIMIT 0')
    return {database:'ready'}
  },false)
  api('get','/getinfo',async(_,id)=>({status:'Success',data:await one('SELECT id,username,email FROM users WHERE id=$1',[id])}))
  api('delete','/delete',async(_,id)=>{
    await rows('DELETE FROM users WHERE id=$1',[id])
    return {status:'success'}
  })
  api('post','/listride',async({body:b},id)=>{
    const leg=b.route?.legs?.[0]
    const from=typeof b.from==='string' ? b.from : leg?.start_address
    const to=typeof b.to==='string' ? b.to : leg?.end_address
    if(!from || !to || from===to || !b.time || !b.date || !Number.isInteger(+b.pool) || +b.pool<1 ||
        !Number.isFinite(+b.fare) || +b.fare<0) fail(400,'Check ride details.')
    const ride=await one(`INSERT INTO rides(assigned,pickup,destination,date,time,av_seat,tot_fare,src,dest,op,fvicinity,tvicinity)
      SELECT $1,$2,$3,$4::date,$5::time,$6,$7,$8,$9,$10,$11,$12
      WHERE $4::date + $5::time > (now() AT TIME ZONE 'Asia/Kolkata') RETURNING id`,
      [id,from,to,b.date.split('T')[0],b.time,+b.pool,+b.fare,
       JSON.stringify(leg?.start_location??null),JSON.stringify(leg?.end_location??null),
       b.route?.overview_polyline?.points??null,b.from?.structured_formatting?.main_text||from,b.to?.structured_formatting?.main_text||to])
    if(!ride) fail(400,'Choose a future departure.')
    return {status:'success',...ride}
  })
  api('get','/getrides',async({query:q})=>{
    const source=q.from || JSON.parse(q.source||'null')
    const dest=q.to || JSON.parse(q.destination||'null')
    const date=q.date || JSON.parse(q.req||'{}').date
    if(!source || !dest || !date) fail(400,'Enter a pickup, destination and date.')
    return rows(`SELECT r.*,u.username AS driver FROM rides r JOIN users u ON u.id=r.assigned
      WHERE r.date=$1 AND ${future} AND r.av_seat>0
      AND strpos(lower(r.pickup),lower($2))>0 AND strpos(lower(r.destination),lower($3))>0
      ORDER BY r.time`,[date,source,dest])
  })
  api('get','/userrides',async(_,id)=>({
    result:await rows(`SELECT r.*,b.row_id,b.seats,u.username AS driver,NOT (${future}) AS isexpired
      FROM bookings b JOIN rides r ON r.id=b.ride_id JOIN users u ON u.id=r.assigned
      WHERE b.user_id=$1 ORDER BY r.date,r.time`,[id]),
    list:await rows(`SELECT r.*,NOT (${future}) AS isexpired FROM rides r WHERE assigned=$1 ORDER BY r.date,r.time`,[id])
  }))
  api('post','/bookride',async({body:b},id)=>{
    await rows('INSERT INTO bookings(user_id,ride_id,seats) VALUES ($1,$2,$3)',[id,b.ride_id,b.seats_req])
    return {status:'Success'}
  })
  api('post','/delentry',async({body:b},id)=>{
    if(!await one('DELETE FROM bookings WHERE row_id=$1 AND user_id=$2 RETURNING row_id',[b.detail?.row_id??b.row_id,id])) fail(404,'Booking not found.')
    return {status:'Sucess'}
  })
  api('post','/dellist',async({body:b},id)=>{
    if(!await one('DELETE FROM rides WHERE id=$1 AND assigned=$2 RETURNING id',[b.id,id])) fail(404,'Listing not found.')
    return {status:'success'}
  })

  const member=(ride,id)=>one(`SELECT id FROM rides WHERE id=$1 AND (assigned=$2 OR EXISTS
    (SELECT 1 FROM bookings WHERE ride_id=$1 AND user_id=$2))`,[ride,id])
  api('get','/getmess',async({query:q},id)=>{
    if(!await member(q.row,id)) fail(403,'Ride membership required.')
    return rows('SELECT * FROM chat WHERE row_id=$1 ORDER BY id',[q.row])
  })
  api('get','/getlistmess',async(_,id)=>rows('SELECT c.* FROM chat c JOIN rides r ON c.row_id=r.id WHERE r.assigned=$1 ORDER BY c.id',[id]))
  io.on('connection',socket=>{
    const {token}=socket.handshake.auth
    const actor=()=>identity('Bearer '+token)
    socket.on('join_room',async room=>{
      try {if(await member(room,await actor())) socket.join(String(room))}
      catch {socket.emit('chat_error','Cannot join ride.')}
    })
    socket.on('leave_room',room=>socket.leave(String(room)))
    socket.on('send_message',async data=>{
      try {
        const id=await actor()
        if(!await member(data.row_id,id)) return
        const msg=await one('INSERT INTO chat(row_id,msg,date,time,user_id) VALUES ($1,$2,$3,$4,$5) RETURNING *',
          [data.row_id,data.msg,data.date,data.time,id])
        socket.to(String(data.row_id)).emit('recieve_message',msg)
      } catch {socket.emit('chat_error','Message not saved.')}
    })
  })
  const dist=path.resolve(__dirname,'../frontend_app/dist')
  app.use(express.static(dist))
  app.get(['/home','/main','/e','/explore','/about','/dl','/Dashboard','/rides','/booking','/getdet','/login','/signup','/LoginPage'],
    (_,res)=>res.sendFile(path.join(dist,'index.html')))
  app.use((err,req,res,next)=>{
    if(err.status) return res.status(err.status).json({error:err.message})
    if(err.code==='23505') return res.status(409).json({error:'Already registered or booked.'})
    if(err.code==='23514') return res.status(409).json({error:'No seats available, departure passed, or this is your own ride.'})
    if(err.code?.startsWith('22') || err instanceof SyntaxError) return res.status(400).json({error:'Invalid input.'})
    console.error('API error',err.code)
    res.status(503).json({error:err.code==='42P01'?'Run npm run db:setup in backend_app.':'Check the PostgreSQL connection.'})
  })
  return server
}
module.exports=createServer
if(require.main===module) createServer().listen(env.PORT||5000,()=>console.log('RideShare API listening',env.PORT||5000))

