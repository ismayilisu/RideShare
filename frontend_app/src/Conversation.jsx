import {useEffect,useRef,useState} from 'react'
import {io} from 'socket.io-client'
import {getAuth} from 'firebase/auth'
import {api,baseURL} from './api'

export default function Conversation({booking,name,close}){
  const [messages,setMessages]=useState([])
  const [error,setError]=useState('')
  const [text,setText]=useState('')
  const [ready,setReady]=useState(false)
  const [sending,setSending]=useState(false)
  const socket=useRef()
  const log=useRef()
  useEffect(()=>{
    let live=true
    function merge(rows){
      if(live) setMessages(old=>Array.from(new Map([...old,...rows].map(m=>[m.id,m])).values()).sort((a,b)=>a.id-b.id))
    }
    const channel=io(baseURL||window.location.origin,{auth:async done=>{
      try{done({token:await getAuth().currentUser.getIdToken()})}catch{done({})}
    }})
    socket.current=channel
    channel.on('message',m=>{if(m.booking_id===booking) merge([m])})
    channel.on('connect',async()=>{
      try{
        const rows=await api('/messages?booking='+booking)
        merge(rows)
        if(live){setReady(true);setError('')}
      }catch(err){setError(err.message)}
    })
    channel.on('connect_error',()=>setError('Connection lost. Reopen chat to retry.'))
    channel.on('disconnect',()=>setReady(false))
    return ()=>{live=false;channel.disconnect()}
  },[booking])
  useEffect(()=>{log.current.scrollTop=log.current.scrollHeight},[messages])
  function send(e){
    e.preventDefault()
    if(!ready||sending||!text.trim()) return
    setSending(true)
    socket.current.timeout(10000).emit('send_message',{booking,msg:text},(err,result)=>{
      setSending(false)
      if(err||result?.error) return setError(result?.error||'Delivery unconfirmed. Check the conversation.')
      setText('')
      setError('')
    })
  }
  return <div className="conversation">
    <div className="flexline"><strong>Chat with {name}</strong><button onClick={close}>Close</button></div>
    <div ref={log} role="log" className="chatLog">
      {messages.length===0 && <p>{ready?'Start a private conversation.':'Connecting…'}</p>}
      {messages.map(m=><div key={m.id} className={m.username===name?'received':'sent'}>
        <b>{m.username}</b> · {new Date(m.sent_at).toLocaleString('en-IN',{dateStyle:'short',timeStyle:'short'})}
        <div>{m.msg}</div>
      </div>)}
    </div>
    {error && <p role="alert">{error}</p>}
    <form onSubmit={send} className="flexline">
      <input aria-label="Message" placeholder="Write a message" maxLength={1500} value={text} disabled={sending} onChange={e=>setText(e.target.value)}/>
      <button className="action" disabled={!ready||sending||!text.trim()}>Send</button>
    </form>
  </div>
}
