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
  await call('getmess?row='+id,rider)
  await call('delentry',driver,booking,404)
  await call('delentry',rider,booking)
  assert.equal((await call('userrides',driver)).list[0].av_seat,2)
  await call('bookride',rider,{ride_id:id,seats_req:1})
  await call('dellist',driver,{id})
  assert.equal((await call('userrides',rider)).result.length,0)
})
