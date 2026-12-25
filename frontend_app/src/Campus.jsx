import Account from './Account'
import { api } from "./api"
import { useState, useEffect } from 'react'
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { FiArrowRight, FiArrowUpRight, FiMapPin, FiCalendar, FiSearch, FiUser, FiPlus, FiArrowLeft, FiClock } from 'react-icons/fi'
import { FaCarSide } from 'react-icons/fa'
import './campus.css'

import {Place,RouteMap} from './Places'
const today = () => new Date().toLocaleDateString('sv-SE')
const dateLabel = date => new Date(date+'T12:00').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})

function Header({guest,logout}) {
  return <header><div className="wrap bar">
    <Link className="brand" to={guest?'/':'/home'}><FaCarSide/>RideShare</Link>
    <nav>{[['/home','Home'],['/explore','Find a ride'],['/dl','Offer a ride'],['/about','About']].map(([path,title])=>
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
  useEffect(()=>{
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
    if(offer){
      if(new Date(data.date+'T'+data.time)<=new Date()) return setError('Choose a future departure.')
      try {
        await api('/listride',{...data,pool:data.seats,route:route?.routes?.[0]})
      } catch(err){return setError(err.message)}
      navigate('/Dashboard')
    } else navigate('/rides?'+new URLSearchParams(data))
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
    <button className="action">{offer?<><FiPlus/>List ride</>:<><FiSearch/>Find a ride</>}</button>
    <RouteMap route={route}/>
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
  const mine=mode==='mine'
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
    setData(null)
    Promise.all([get('/userrides'),mine?[]:get('/getrides?'+query)])
      .then(([{result,list},rides])=>{
        if(controller.signal.aborted) return
        const trips=[...result,...list.map(t=>({...t,offered:true}))]
        setData({trips,rides})
      })
      .catch(err=>{if(!controller.signal.aborted) setError(err.message)})
    return ()=>controller.abort()
  },[query,mine,valid,refresh])
  if(!valid) return <Navigate to="/explore" replace/>
  const title=mine?'My rides':detail?'Ride details':'Available rides'
  if(!data) return <Page title={title}>{error?<><p role="alert">{error}</p><button className="action" onClick={()=>reload(n=>n+1)}>Retry</button></>:<p>Loading rides...</p>}</Page>
  const {trips,rides}=data
  const rows=(mine?trips:detail?rides.filter(t=>String(t.id)===id):rides).map(t=>({
    ...t,from:t.pickup,to:t.destination,time:t.time.slice(0,5),seats:t.seats??t.av_seat,fare:t.tot_fare
  }))
  async function change(t){
    setPending(true)
    setError('')
    try {
      if(!mine){
        await api('/bookride',{ride_id:t.id,seats_req:1})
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
    <p>{mine?'Your bookings and ride listings.':'All departure times are in India Standard Time.'}</p>
    {!rows.length && <div className="panel trip"><strong>{mine?'No rides saved yet.':'No departures available. Try another date.'}</strong><Link className="action" to="/explore">Find a ride</Link></div>}
    {rows.map(t=>{
      const booked=trips.some(item=>item.id===t.id)
      return <article className="panel trip" key={t.id}>
        <div><small>{t.offered?'Driving':mine?'Passenger':'Driver · '+t.driver}</small>
        <h3>{t.from} → {t.to}</h3>
        <p>{dateLabel(t.date)} · {t.time} · {mine&&!t.offered?'1 seat with '+t.driver:t.seats+' seat'+(Number(t.seats)===1?'':'s')}</p></div>
        <strong>₹{t.fare}</strong>
        {mine?<button disabled={pending} onClick={()=>change(t)}>Cancel {t.offered?'listing':'booking'}</button>
          :booked?<Link to="/Dashboard">My rides</Link>
          :detail?<button className="action" disabled={pending} onClick={()=>change(t)}>Book a seat</button>
          :<Link className="action" to={'/getdet?'+new URLSearchParams({from,to,date,id:t.id})}>View ride <FiArrowRight/></Link>}
      </article>
    })}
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
      {Object.entries({'/Dashboard':'mine','/rides':'results','/booking':'results','/getdet':'detail'}).map(([path,mode])=>
        <Route key={path} path={path} element={<Trips mode={mode}/>}/>)}
      <Route path="/about" element={<Page title="About RideShare"><article className="panel story"><h2>Built for NIT Calicut</h2>
        <p>RideShare connects students travelling in the same direction. Heading to the station? Search by pickup point, destination and date, then choose a departure that fits your schedule.</p>
        <p>Driving off campus? Offer your spare seats and share the cost of the journey.</p>
        <Link className="action" to="/dl">Offer a ride <FiArrowRight/></Link></article></Page>}/>
      <Route path="*" element={<Navigate to="/home" replace/>}/>
    </Routes>}
  </div>
}
export default function Campus(props){return <BrowserRouter><Site {...props}/></BrowserRouter>}
