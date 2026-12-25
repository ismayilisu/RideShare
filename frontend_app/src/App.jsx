import {useEffect,useState} from 'react'
import {initializeApp} from 'firebase/app'
import {getAuth,onAuthStateChanged,signOut} from 'firebase/auth'
import Campus from './Campus'
import {baseURL} from './api'

let setup
function configure(){
  setup ??= fetch(baseURL+'/firebase-config').then(async response=>{
    if(!response.ok) throw Error('Firebase is not configured.')
    return getAuth(initializeApp(await response.json()))
  })
  return setup
}

export default function App(){
  const [state,setState]=useState(null)
  useEffect(()=>{
    let live=true,unsubscribe
    configure().then(auth=>{
      if(live) unsubscribe=onAuthStateChanged(auth,user=>setState({user,auth}))
    }).catch(()=>{if(live) setState({})})
    return ()=>{live=false;unsubscribe?.()}
  },[])
  if(!state) return <main className="account">Loading RideShare…</main>
  return <Campus {...state} logout={()=>signOut(state.auth)}/>
}
