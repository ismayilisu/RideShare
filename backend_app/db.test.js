const {test}=require('node:test')
const assert=require('node:assert/strict')
const {PGlite}=require('@electric-sql/pglite')
const createServer=require('./server')
test('PostgreSQL authenticated ride lifecycle',async t=>{
  const db=new PGlite()
  t.after(()=>db.close())
  const sql=require('fs').readFileSync('./schema.sql','utf8').replace(/^\uFEFF/,'')
  await db.exec(sql)
  await db.exec(sql)
  const server=createServer(db,async token=>{
    if(!/^[a-f0-9-]{36}$/.test(token)) throw Error('invalid token')
    return {uid:token,email:token+'@example.test'}
  }).listen(0,'127.0.0.1')
  await require('events').once(server,'listening')
  t.after(()=>server.close())
  const {io}=require('socket.io-client')
  const driver=crypto.randomUUID(), rider=crypto.randomUUID()
  async function call(path,key,body,status=200){
    const result=await fetch('http://127.0.0.1:'+server.address().port+'/'+path,{
      method:body?'POST':'GET',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body)
    })
    const data=await result.json()
    assert.equal(result.status,status,JSON.stringify(data))
    return data
  }
  await call('userrides','invalid',undefined,401)
  await call('auto?place=Campus','invalid',undefined,401)
  assert.equal((await call('getinfo',driver)).data.id,(await call('getinfo',driver)).data.id)
  const trip={from:'Campus',to:'Airport',date:'2099-01-01',time:'12:00',pool:2,fare:50}
  const {id}=await call('listride',driver,trip)
  await call('listride',driver,{...trip,time:'13:00'})
  assert.equal((await call('getrides?from=campus&to=airport&date=2099-01-01',rider)).length,2)
  await call('bookride',rider,{ride_id:id,seats_req:2})
  await call('bookride',crypto.randomUUID(),{ride_id:id,seats_req:1},409)
  assert.deepEqual((await call('userrides',driver)).list.map(r=>r.av_seat),[0,2])
  const [booking]=(await call('userrides',rider)).result
  await call('messages?booking='+booking.row_id,rider)
  await call('messages?booking='+booking.row_id,crypto.randomUUID(),undefined,403)
  assert.equal((await call('userrides',driver)).list[0].passengers[0].seats,2)
  const connect=async token=>{
    const client=io('http://127.0.0.1:'+server.address().port,{auth:{token},reconnection:false})
    t.after(()=>client.disconnect())
    await require('events').once(client,'connect')
    return client
  }
  const a=await connect(driver), b=await connect(rider), stranger=await connect(crypto.randomUUID())
  const message={booking:booking.row_id,msg:'Meet at the gate'}
  const received=require('events').once(b,'message')
  assert.equal((await a.timeout(4000).emitWithAck('send_message',message)).ok,true)
  assert.equal((await received)[0].msg,message.msg)
  assert.ok((await stranger.timeout(4000).emitWithAck('send_message',message)).error)
  assert.equal((await call('messages?booking='+booking.row_id,driver)).length,1)
  await call('delentry',driver,booking,404)
  await call('delentry',rider,booking)
  assert.ok((await b.timeout(4000).emitWithAck('send_message',message)).error)
  assert.equal((await db.query('select * from chat')).rows.length,0)
  for(const c of [a,b,stranger]) c.disconnect()
  assert.equal((await call('userrides',driver)).list[0].av_seat,2)
  await call('bookride',rider,{ride_id:id,seats_req:1})
  await call('dellist',driver,{id})
  assert.equal((await call('userrides',rider)).result.length,0)
})

test('pooling accepts intermediate stops in order and rejects reverse or remote trips',()=>{
  const {match}=require('./pooling')
  const path=[[11,75],[11,75.1],[11,75.2],[11,75.3]]
  assert.ok(match(path.slice(1,3),path))
  assert.equal(match(path.slice(1,3).reverse(),path),false)
  assert.equal(match([[12,75],[12,75.3]],path),false)
  assert.equal(match([[11,75],[12,75.1],[11,75.3]],path),false)
})
