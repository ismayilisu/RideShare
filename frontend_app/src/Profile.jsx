import {useState,useEffect} from 'react'
import {EmailAuthProvider,reauthenticateWithCredential,sendPasswordResetEmail,verifyBeforeUpdateEmail} from 'firebase/auth'
import {api} from './api'

export default function Profile({user,auth,logout}){
  const [name,setName]=useState('')
  const [status,setStatus]=useState('')
  const [task,setTask]=useState('')
  const [busy,setBusy]=useState(false)
  useEffect(()=>{api('/getinfo').then(r=>setName(r.data.username)).catch(e=>setStatus(e.message))},[])
  async function update(action,form){
    setBusy(true)
    setStatus('')
    try{
      if(action==='name'){
        const saved=await api('/profile',{username:name})
        setName(saved.username)
        setStatus('Display name saved.')
      }else if(action==='reset'){
        await sendPasswordResetEmail(auth,user.email)
        setStatus('Check your email for a password reset link.')
      }else{
        await reauthenticateWithCredential(user,EmailAuthProvider.credential(user.email,form.get('password')))
        if(action==='email'){
          await verifyBeforeUpdateEmail(user,form.get('email'))
          setStatus('Verify your new email, then log in again.')
        }else{
          await api('/delete-account',{})
          await logout()
        }
        setTask('')
      }
    }catch(e){setStatus(e.code?'Could not complete this action. Check your details and try again.':e.message)}
    finally{setBusy(false)}
  }
  return <section className="panel profile">
    <small>Signed in as</small><strong>{user.email}</strong>
    <form onSubmit={e=>{e.preventDefault();update('name')}}>
      <label>Display name<input required minLength={2} maxLength={45} value={name} onChange={e=>setName(e.target.value)}/></label>
      <button className="action" disabled={busy}>Save name</button>
    </form>
    <div className="flexline">
      <button disabled={busy} onClick={()=>setTask('email')}>Change email</button>
      <button disabled={busy} onClick={()=>update('reset')}>Reset password</button>
      <button className="danger" disabled={busy} onClick={()=>setTask('delete')}>Delete account</button>
    </div>
    {task && <form key={task} onSubmit={e=>{e.preventDefault();update(task,new FormData(e.currentTarget))}}>
      {task==='email'?<label>New email<input type="email" name="email" required/></label>:
        <p>Deleting your account permanently removes your listings, bookings and conversations. Passengers will lose their reservations.</p>}
      <label>Current password<input type="password" name="password" autoComplete="current-password" required/></label>
      <div className="flexline"><button className="action" disabled={busy}>{task==='email'?'Verify new email':'Permanently delete account'}</button>
      <button type="button" onClick={()=>setTask('')}>Cancel</button></div>
    </form>}
    <div role="status">{status}</div>
  </section>
}
