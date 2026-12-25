const express = require('express')
const { Server } = require('socket.io')
const { initializeApp } = require('firebase-admin/app')
const { getAuth } = require('firebase-admin/auth')
const path = require('node:path')
const {decode,match}=require('./pooling')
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
    const existing = await one('SELECT id,email FROM users WHERE firebase_uid=$1',[claims.uid])
    if(existing && claims.email_verified && existing.email!==claims.email)
      await rows('UPDATE users SET email=$1 WHERE id=$2',[claims.email,existing.id])
    if (existing) return existing.id
    const name = 'Rider-' + require('node:crypto').createHash('sha256').update(claims.uid).digest('hex').slice(0,10)
    return (await one(`INSERT INTO users(firebase_uid,username,email) VALUES ($1,$2,$3)
      ON CONFLICT(firebase_uid) DO UPDATE SET firebase_uid=excluded.firebase_uid RETURNING id`,
      [claims.uid,name,claims.email])).id
  }
  app.use(['/auto','/getdir','/getcor','/route-map'], async (req,res,next)=>{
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
  api('post','/profile',async({body},id)=>{
    const name=typeof body.username==='string'?body.username.trim():''
    if(name.length<2 || name.length>45) fail(400,'Use a name between 2 and 45 characters.')
    return one('UPDATE users SET username=$1 WHERE id=$2 RETURNING username',[name,id])
  })
  api('post','/delete-account',async(req,id)=>{
    const idToken=req.headers.authorization.slice(7)
    const claims=await verifyToken(idToken)
    if(!claims.auth_time || Date.now()/1000-claims.auth_time>300) fail(401,'Reauthenticate before deleting.')
    const response=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:delete?key='+env.FIREBASE_WEB_API_KEY,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken})
    })
    if(!response.ok) fail(400,'Firebase could not remove the account. Please sign in again.')
    io.in('user:'+id).disconnectSockets(true)
    await rows('DELETE FROM users WHERE id=$1',[id])
    return {status:'success'}
  })
  api('post','/listride',async({body:b},id)=>{
    const leg=b.route?.legs?.[0]
    const from=typeof b.from==='string' ? b.from : leg?.start_address
    const to=typeof b.to==='string' ? b.to : leg?.end_address
    if(!from || !to || from===to || !b.time || !b.date || !Number.isInteger(+b.pool) || +b.pool<1 || +b.pool>8 ||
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
  async function findRides(q){
    if(!q.from || !q.to || !q.date) fail(400,'Enter a pickup, destination and date.')
    const route=decode(q.path)
    const candidates=await rows(`SELECT r.*,u.username AS driver,
      (strpos(lower(r.pickup),lower($2))>0 AND strpos(lower(r.destination),lower($3))>0) AS direct
      FROM rides r JOIN users u ON u.id=r.assigned
      WHERE r.date=$1 AND ${future} AND r.av_seat>0 ORDER BY r.time`,[q.date,q.from,q.to])
    return candidates.flatMap(ride=>{
      if(ride.direct) return [ride]
      if(!route.length || !ride.op) return []
      const proximity=match(route,decode(ride.op))
      return proximity?[{...ride,proximity}]:[]
    })
  }
  api('get','/getrides',req=>findRides(req.query))
  api('post','/matches',req=>findRides(req.body))
  api('get','/userrides',async(_,id)=>({
    result:await rows(`SELECT r.*,b.row_id,b.seats,u.username AS driver,NOT (${future}) AS isexpired
      FROM bookings b JOIN rides r ON r.id=b.ride_id JOIN users u ON u.id=r.assigned
      WHERE b.user_id=$1 ORDER BY r.date,r.time`,[id]),
    list:await rows(`SELECT r.*,ARRAY(SELECT json_build_object('row_id',b.row_id,'name',u.username,'seats',b.seats)
      FROM bookings b JOIN users u ON u.id=b.user_id WHERE b.ride_id=r.id ORDER BY b.row_id) AS passengers,NOT (${future}) AS isexpired FROM rides r WHERE assigned=$1 ORDER BY r.date,r.time`,[id])
  }))
  api('post','/bookride',async({body:b},id)=>{
    await rows('INSERT INTO bookings(user_id,ride_id,seats) VALUES ($1,$2,$3)',[id,b.ride_id,b.seats_req])
    const ride=await one('SELECT assigned FROM rides WHERE id=$1',[b.ride_id])
    if(ride) io.to('user:'+ride.assigned).emit('rides_changed')
    return {status:'Success'}
  })
  api('post','/delentry',async({body:b},id)=>{
    const ride=await one(`DELETE FROM bookings b USING rides r WHERE b.row_id=$1 AND b.user_id=$2 AND r.id=b.ride_id
      RETURNING r.assigned`,[b.detail?.row_id??b.row_id,id])
    if(!ride) fail(404,'Booking not found.')
    io.to('user:'+ride.assigned).emit('rides_changed')
    return {status:'Sucess'}
  })
  api('post','/dellist',async({body:b},id)=>{
    const removed=await one(`DELETE FROM rides WHERE id=$1 AND assigned=$2
      RETURNING ARRAY(SELECT user_id FROM bookings WHERE ride_id=$1) AS riders`,[b.id,id])
    if(!removed) fail(404,'Listing not found.')
    for(const rider of removed.riders) io.to('user:'+rider).emit('rides_changed')
    return {status:'success'}
  })

  require('./conversations')(io,identity,one,rows,api,fail)
  const dist=path.resolve(__dirname,'../frontend_app/dist')
  app.use(express.static(dist))
  app.get(['/home','/main','/e','/explore','/about','/dl','/Dashboard','/rides','/booking','/getdet','/login','/signup','/LoginPage','/profile','/driver','/chat'],
    (_,res)=>res.sendFile(path.join(dist,'index.html')))
  app.use((err,req,res,next)=>{
    if(err.status) return res.status(err.status).json({error:err.message})
    if(err.code==='23505') return res.status(409).json({error:'This name or booking is already taken.'})
    if(err.code==='23514') return res.status(409).json({error:'No seats available, departure passed, or this is your own ride.'})
    if(err.code?.startsWith('22') || err instanceof SyntaxError) return res.status(400).json({error:'Invalid input.'})
    console.error('API error',err.code)
    res.status(503).json({error:err.code==='42P01'?'Run npm run db:setup in backend_app.':'Check the PostgreSQL connection.'})
  })
  return server
}
module.exports=createServer
if(require.main===module) createServer().listen(env.PORT||5000,()=>console.log('RideShare API listening',env.PORT||5000))

