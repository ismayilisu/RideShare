import Account from './Account'
import { io } from 'socket.io-client'
import { getAuth } from 'firebase/auth'
import { api,baseURL } from "./api"
import { useState, useEffect } from 'react'
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { FiArrowRight, FiArrowUpRight, FiMapPin, FiCalendar, FiSearch, FiUser, FiPlus, FiArrowLeft, FiClock } from 'react-icons/fi'
import { FaCarSide } from 'react-icons/fa'
import './campus.css'

import Profile from './Profile'
import RideCard from './RideCard'
import {RouteMap} from './MapPanel'
import {Place} from './Places'
const today = () => new Date().toLocaleDateString('sv-SE')

function Header({guest,logout}) {
  return <header><div className="wrap bar">
    <Link className="brand" to={guest?'/':'/home'}><FaCarSide/>RideShare</Link>
    <nav>{[['/home','Home'],['/explore','Find a ride'],['/dl','Offer a ride'],['/about','About'],...(!guest?[['/chat','Chat'],['/profile','Profile']]:[])].map(([path,title])=>
      <NavLink key={path} to={path}>{title}</NavLink>)}</nav>
    <Link className="action" to={guest?'/login':'/Dashboard'}>{guest?<>Login <FiArrowRight/></>:<><FiUser/> My rides</>}</Link>
    {!guest && <button onClick={logout}>Log out</button>}
  </div></header>
}

function Planner({offer=false}) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [error,setError] = useState('')
  const [from,setFrom]=useState(null)
  const [to,setTo]=useState(null)
  const [route,setRoute]=useState(null)
  const [index,choose]=useState(0)
  const [saving,setSaving]=useState(false)
  const selected=route?.routes?.[index]
  useEffect(()=>{
    choose(0)
    if(!from || !to || from.place_id===to.place_id) return setRoute(null)
    const controller=new AbortController()
    const query=new URLSearchParams({fs:from.place_id,fd:to.place_id,preview:1})
    setRoute({message:'Loading driving route...'})
    api('/getdir?'+query,undefined,controller.signal).then(data=>{
      if(!controller.signal.aborted) setRoute(data.status==='success'?data:{message:'No driving route found.'})
    }).catch(()=>{
      if(!controller.signal.aborted) setRoute({message:'Route unavailable. Check your locations or try again later.'})
    })
    return ()=>controller.abort()
  },[from,to])
  async function submit(e){
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.currentTarget))
    data.from=data.from.trim()
    data.to=data.to.trim()
    if(!data.from || !data.to || data.from.toLowerCase()===data.to.toLowerCase())
      return setError('Choose two different locations.')
    if(from && to && !selected) return setError('Choose two distinct places with a driving route.')
    if(offer){
      if(new Date(data.date+'T'+data.time)<=new Date()) return setError('Choose a future departure.')
      setSaving(true)
      try {
        await api('/listride',{...data,pool:data.seats,route:selected})
      } catch(err){setSaving(false);return setError(err.message)}
      navigate('/driver')
    } else navigate('/rides?'+new URLSearchParams(data),{state:{path:selected?.overview_polyline.points}})
  }
  return <form onSubmit={submit} className={'panel planner '+(offer?'offer':'')}>
    <Place name="from" initial={params.get('from')||''} onPick={setFrom}/>
    <Place name="to" initial={params.get('to')||''} onPick={setTo}/>
    <label><FiCalendar/>Date<input required type="date" name="date" min={today()} defaultValue={params.get('date')||today()}/></label>
    {offer && <>
      <label><FiClock/>Departure<input type="time" name="time" required/></label>
      <label>Seats available<input type="number" min="1" max="8" name="seats" defaultValue="2" required/></label>
      <label>Fare per seat (₹)<input type="number" min="0" name="fare" required placeholder="100"/></label>
    </>}
    <button disabled={saving||!!(from&&to&&!selected)} className="action">{offer?<><FiPlus/>List ride</>:<><FiSearch/>Find a ride</>}</button>
    <RouteMap route={route} index={index} choose={choose}/>
    {error && <p role="alert">{error}</p>}
  </form>
}

function Home({guest=false}){
  return <>
    <section className="hero"><div className="wrap">
      <small><FiMapPin/> NIT CALICUT</small>
      <h1>Share the ride.<br/><em>Split the fare.</em></h1>
      <p>Find students heading your way, on campus and beyond.</p>
    </div></section>
    <main className="wrap landing">
      {!guest ? <Planner/> : <div className="panel welcome"><strong>Travel together from campus</strong><Link className="action" to="/signup">Sign up <FiArrowRight/></Link></div>}
      <h2>How are you travelling?</h2>
      <div className="choices">
        <Link to="/explore"><span>Passenger</span>Find a ride <FiArrowUpRight/></Link>
        <Link to="/dl"><span>Driver</span>Offer a ride <FiArrowUpRight/></Link>
      </div>
    </main>
  </>
}

function Page({title,children}){
  return <main className="wrap inside">
    <Link to="/home"><FiArrowLeft/> Home</Link>
    <h1>{title}</h1>{children}
  </main>
}

function Trips({mode}){
  const [params]=useSearchParams()
  const navigate=useNavigate()
  const {from,to,date,id}=Object.fromEntries(params)
  const {state}=useLocation()
  const path=state?.path
  const mine=mode==='mine'||mode==='driver'||mode==='chat'
  const [filter,setFilter]=useState(mode==='chat'?'messages':'upcoming')
  const [unread,setUnread]=useState(false)
  useEffect(()=>{
    if(!mine) return
    const channel=io(baseURL||window.location.origin,{auth:async done=>{
      try{done({token:await getAuth().currentUser.getIdToken()})}catch{done({})}
    }})
    channel.on('rides_changed',()=>reload(n=>n+1))
    channel.on('message',()=>setUnread(true))
    return ()=>channel.disconnect()
  },[mine])
  const detail=mode==='detail'
  const valid=mine || (from && to && date && Number.isFinite(Date.parse(date)))
  const [data,setData]=useState(null)
  const [error,setError]=useState('')
  const [pending,setPending]=useState(false)
  const [refresh,reload]=useState(0)
  const query=params.toString()
  useEffect(()=>{
    if(!valid) return
    const controller=new AbortController()
    const get=path=>api(path,undefined,controller.signal)
    setError('')
    if(!mine) setData(null)
    Promise.all([get('/userrides'),mine?[]:api('/matches',{...Object.fromEntries(new URLSearchParams(query)),path},controller.signal)])
      .then(([{result,list},rides])=>{
        if(controller.signal.aborted) return
        const trips=[...result,...list.map(t=>({...t,offered:true}))]
        setData({trips,rides})
      })
      .catch(err=>{if(!controller.signal.aborted) setError(err.message)})
    return ()=>controller.abort()
  },[query,mine,valid,refresh,path])
  if(!valid) return <Navigate to="/explore" replace/>
  const title=mode==='chat'?'Messages':mode==='driver'?'Driver dashboard':mine?'My rides':detail?'Ride details':'Available rides'
  if(!data) return <Page title={title}>{error?<><p role="alert">{error}</p><button className="action" onClick={()=>reload(n=>n+1)}>Retry</button></>:<p>Loading rides...</p>}</Page>
  const {trips,rides}=data
  const rows=mine?trips.filter(t=>(mode==='driver'?t.offered:true) &&
    (filter==='messages'?(t.row_id||t.passengers?.length):filter==='past'?t.isexpired:!t.isexpired && (filter!=='bookings'||!t.offered)))
    .sort((a,b)=>((a.date+a.time).localeCompare(b.date+b.time))*(filter==='past'?-1:1))
    :detail?rides.filter(t=>String(t.id)===id):rides
  async function change(t,seats=1){
    setPending(true)
    setError('')
    try {
      if(!mine){
        await api('/bookride',{ride_id:t.id,seats_req:seats})
        navigate('/Dashboard')
      } else {
        if(t.offered) await api('/dellist',{id:t.id})
        else await api('/delentry',{row_id:t.row_id})
        reload(n=>n+1)
      }
    } catch(err){setError(err.message)}
    finally {setPending(false)}
  }
  return <Page title={title}>
    {error && <p role="alert">{error}</p>}
    {!mine && <Link className="edit" to={'/explore?'+params}>Change search</Link>}
    {mine?<div className="choicesRow">
      <Link aria-current={mode==='mine'?'page':undefined} to="/Dashboard">My rides</Link>
      <Link aria-current={mode==='driver'?'page':undefined} to="/driver">Driver dashboard</Link>
      <Link to="/profile">Profile</Link>
    </div>:<p>{path?'Showing direct trips and compatible routes.':'Showing trips by location name.'} All times are in India Standard Time.</p>}
    {mine && <div className="flexline filters">
      {['upcoming',...(mode==='driver'?[]:['bookings']),'messages','past'].map(k=>
        <button key={k} aria-pressed={filter===k} onClick={()=>{setFilter(k);setUnread(false)}}>{k==='messages'?(unread?'Messages ?':'Messages'):k==='bookings'?'Passenger':k==='past'?'History':'Upcoming'}</button>)}
      <button onClick={()=>reload(n=>n+1)}>Refresh</button>
    </div>}
    {!rows.length && <div className="panel trip"><strong>{filter==='messages'?'Chat becomes available when a seat is booked.':mine?'No rides in this view.':'No departures available. Try another date.'}</strong>
      <Link className="action" to={mode==='driver'?'/dl':'/explore'}>{mode==='driver'?'Offer a ride':'Find a ride'}</Link></div>}
    {rows.map(t=><RideCard key={t.id} {...{t,detail,mine,pending,change,params,path}} booked={trips.some(item=>item.id===t.id)}/>)}
  </Page>
}

function Site({user,auth,logout}){
  const location=useLocation()
  const next=location.pathname+location.search
  const login=<Navigate replace to="/login" state={{next}}/>
  return <div className="campus">
    <Header guest={!user} logout={logout}/>
    {!user || ['/login','/signup','/LoginPage'].includes(location.pathname) ? <Routes>
      <Route path="/" element={<Home guest/>}/>
      <Route path="/login" element={<Account key="login" auth={auth}/>}/>
      <Route path="/LoginPage" element={<Account auth={auth}/>}/>
      <Route path="/signup" element={<Account key="signup" auth={auth} signup/>}/>
      <Route path="*" element={login}/>
    </Routes> :
    <Routes>
      {['/','/home','/main','/e'].map(path=><Route key={path} path={path} element={<Home/>}/>)}
      <Route path="/explore" element={<Page title="Find a ride"><Planner/></Page>}/>
      <Route path="/dl" element={<Page title="Offer a ride"><p>Other riders can find your listing by pickup, destination and date.</p><Planner offer/></Page>}/>
      {Object.entries({'/Dashboard':'mine','/driver':'driver','/chat':'chat','/rides':'results','/booking':'results','/getdet':'detail'}).map(([path,mode])=>
        <Route key={path} path={path} element={<Trips key={mode} mode={mode}/>}/>)}
      <Route path="/profile" element={<Page title="My profile"><Profile {...{user,auth,logout}}/></Page>}/>
      <Route path="/about" element={<Page title="About RideShare"><article className="panel story"><h2>Built for NIT Calicut</h2>
        <p>RideShare connects students travelling in the same direction. Heading to the station? Search by pickup point, destination and date, then choose a departure that fits your schedule.</p>
        <p>Driving off campus? Offer your spare seats and share the cost of the journey.</p>
        <Link className="action" to="/dl">Offer a ride <FiArrowRight/></Link></article></Page>}/>
      <Route path="*" element={<Navigate to="/home" replace/>}/>
    </Routes>}
  </div>
}
export default function Campus(props){return <BrowserRouter><Site {...props}/></BrowserRouter>}
