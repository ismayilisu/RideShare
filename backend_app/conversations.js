module.exports=function conversations(io,identity,one,rows,api,fail){
  const participant=(booking,user)=>one(`SELECT b.user_id,r.assigned,r.id,u.username
    FROM bookings b JOIN rides r ON r.id=b.ride_id JOIN users u ON u.id=$2
    WHERE b.row_id=$1 AND $2 IN (b.user_id,r.assigned)`,[booking,user])

  api('get','/messages',async({query},id)=>{
    if(!await participant(query.booking,id)) fail(403,'This conversation is unavailable.')
    return rows(`SELECT c.id,c.user_id,c.msg,c.sent_at,u.username,c.booking_id
      FROM chat c JOIN users u ON u.id=c.user_id WHERE c.booking_id=$1 ORDER BY c.id`,[query.booking])
  })
  io.use(async(socket,next)=>{
    try{
      socket.data.user=await identity('Bearer '+socket.handshake.auth.token)
      next()
    }catch{next(new Error('Sign in again to chat.'))}
  })
  io.on('connection',socket=>{
    const id=socket.data.user
    socket.join('user:'+id)
    socket.on('send_message',async(data,ack)=>{
      if(typeof ack!=='function') return
      try{
        const msg=typeof data?.msg==='string'?data.msg.trim():''
        if(!msg || msg.length>1500) return ack({error:'Enter 1–1500 characters.'})
        const current=await identity('Bearer '+socket.handshake.auth.token)
        const pair=await participant(data.booking,id)
        if(!pair || current!==id) return ack({error:'This booking is no longer available.'})
        const message=await one(`INSERT INTO chat(row_id,booking_id,user_id,msg) VALUES ($1,$2,$3,$4)
          RETURNING id,booking_id,user_id,msg,sent_at`,[pair.id,data.booking,id,msg])
        message.username=pair.username
        io.to('user:'+pair.user_id).to('user:'+pair.assigned).emit('message',message)
        ack({ok:true})
      }catch{ack({error:'Could not send. Reopen chat and retry.'})}
    })
  })
}
