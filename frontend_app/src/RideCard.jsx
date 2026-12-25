import {useState} from 'react'
import {Link} from 'react-router-dom'
import {FiArrowRight,FiMessageCircle} from 'react-icons/fi'
import Conversation from './Conversation'
import {MapPanel} from './MapPanel'

const dateLabel=date=>new Date(date+'T12:00').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})
export default function RideCard({t,detail,mine,booked,pending,change,params,path}){
  const [count,setCount]=useState(1)
  const [chat,setChat]=useState(null)
  const [showMap,setShowMap]=useState(detail)
  const [confirm,setConfirm]=useState(false)
  const contact=(booking,name)=><button className="chatButton" onClick={()=>setChat({booking,name})}><FiMessageCircle/> Chat with {name}</button>
  const seats=t.seats??t.av_seat
  const query=new URLSearchParams(params)
  query.set('id',t.id)
  return <article className="panel rideCard">
    <div className="rideSummary">
      <div>
        <small>{t.offered?'Driving':mine?'Passenger':'Driver · '+t.driver}{t.isexpired?' · Past ride':''}</small>
        <h3>{t.pickup} → {t.destination}</h3>
        <p>{dateLabel(t.date)} · {t.time.slice(0,5)} IST · {seats} seat{seats===1?'':'s'} {mine&&!t.offered?'with '+t.driver:'available'}</p>
        {t.proximity && <p>Along the route · Pickup {t.proximity.pickupKm} km and drop-off {t.proximity.dropKm} km from the driver’s path. Confirm meeting points in chat.</p>}
      </div>
      <div className="fare"><b>₹{(Number(t.tot_fare)*(t.seats??count)).toLocaleString('en-IN')}</b>
        <span>{t.seats||count>1?'Total fare':'Per seat'}</span></div>
    </div>
    {t.offered && <div className="manifest">
      <strong>{t.paid} of {Number(t.paid)+t.av_seat} seats booked · ₹{(t.paid*t.tot_fare).toLocaleString('en-IN')} in booked fares</strong>
      {t.passengers.map(p=><div key={p.row_id} className="flexline">
        <span>{p.name} · {p.seats} seat{p.seats===1?'':'s'}</span>{contact(p.row_id,p.name)}
      </div>)}
    </div>}
    <div className="flexline">
      {mine&&!t.offered&&contact(t.row_id,t.driver)}
      {t.op&&t.src&&t.dest&&<button onClick={()=>setShowMap(!showMap)}>{showMap?'Hide map':'Show map'}</button>}
      {mine?(!t.isexpired && <button className="danger" disabled={pending} onClick={()=>setConfirm(true)}>Cancel {t.offered?'listing':'booking'}</button>)
        :booked?<Link to="/Dashboard">My rides</Link>
        :detail?<><label>Seats <select value={count} onChange={e=>setCount(Number(e.target.value))}>
          {Array.from({length:Math.min(t.av_seat,8)},(_,i)=><option key={i}>{i+1}</option>)}</select></label>
          <button className="action" disabled={pending} onClick={()=>change(t,count)}>Book {count} seat{count===1?'':'s'}</button></>
        :<Link className="action" state={{path}} to={'/getdet?'+query}>View ride <FiArrowRight/></Link>}
    </div>
    {confirm && <div className="manifest">
      <p>{t.offered?'Remove this listing and all passenger reservations?':'Release your seats?'} This also removes the associated chat.</p>
      <div className="flexline"><button className="danger" disabled={pending} onClick={()=>change(t)}>Confirm cancellation</button>
      <button onClick={()=>setConfirm(false)}>Keep ride</button></div>
    </div>}
    {chat && <Conversation key={chat.booking} {...chat} close={()=>setChat(null)}/>}
    {showMap && t.op && t.src && t.dest && <MapPanel path={t.op} start={t.src} end={t.dest}/>}
  </article>
}
