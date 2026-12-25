import {useState} from 'react'
import {Link,useLocation,useNavigate} from 'react-router-dom'
import {signInWithEmailAndPassword,createUserWithEmailAndPassword,signOut} from 'firebase/auth'
import {api} from './api'

export default function Account({auth,signup}){
  const navigate=useNavigate()
  const location=useLocation()
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  async function submit(event){
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try{
      const method=signup?createUserWithEmailAndPassword:signInWithEmailAndPassword
      await method(auth,form.get('email').trim(),form.get('password'))
      try {await api('/getinfo')} catch(error){await signOut(auth);throw error}
      navigate(location.state?.next || '/home',{replace:true})
    }catch(err){
      const messages={
        'auth/email-already-in-use':'This email already has an account. Try logging in.',
        'auth/invalid-credential':'Check your email and password.',
        'auth/weak-password':'Choose a stronger password.',
        'auth/too-many-requests':'Too many attempts. Try again later.',
        'auth/network-request-failed':'Check your internet connection.',
        'auth/operation-not-allowed':'Email sign-in is disabled in Firebase.'
      }
      setError(messages[err.code] || (err.code?'Could not authenticate. Try again.':err.message))
    }finally{setBusy(false)}
  }
  return <main className="account"><form className="panel" onSubmit={submit}>
    <small>NIT CALICUT</small>
    <h2>{signup?'Create an account':'Welcome back'}</h2>
    <label>Email<input required type="email" name="email" autoComplete="email" placeholder="you@example.com"/></label>
    <label>Password<input required type="password" name="password" minLength={signup?6:1}
      autoComplete={signup?'new-password':'current-password'} placeholder={signup?'At least 6 characters':'Your password'}/></label>
    {(!auth || error) && <p role="alert">{error || 'Firebase is unavailable. Check the server configuration.'}</p>}
    <button className="action" disabled={!auth||busy}>{busy?'Please wait…':signup?'Sign up':'Login'}</button>
    <p>{signup?'Already registered? ':'New to RideShare? '}<Link state={location.state} to={signup?'/login':'/signup'}>{signup?'Login':'Sign up'}</Link></p>
  </form></main>
}

