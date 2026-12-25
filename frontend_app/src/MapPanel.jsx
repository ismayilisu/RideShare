import {useEffect,useState,useRef} from 'react'
import {api} from './api'

export function MapPanel({path,start,end}){
  const [view,setView]=useState(null)
  const [image,setImage]=useState('')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const drag=useRef()
  const coords=JSON.stringify({path,start,end,...view})
  useEffect(()=>{
    const controller=new AbortController()
    setBusy(true)
    setError('')
    const timer=setTimeout(async()=>{
      try{
        const data=await api('/route-map',JSON.parse(coords),controller.signal)
        if(!controller.signal.aborted) setImage(data.image)
      }catch(e){if(!controller.signal.aborted)setError(e.message)}
      finally{if(!controller.signal.aborted)setBusy(false)}
    },250)
    return ()=>{clearTimeout(timer);controller.abort()}
  },[coords])
  const center=view?.center||{lat:(start.lat+end.lat)/2,lng:(start.lng+end.lng)/2}
  const span=Math.max(Math.abs(start.lat-end.lat)*2,Math.abs(start.lng-end.lng),0.0001)
  const zoom=view?.zoom??Math.min(19,Math.max(3,Math.floor(Math.log2(720/span))))
  function move(dx,dy,delta=0){
    const scale=360/(256*2**zoom)
    const y=Math.asinh(Math.tan(center.lat*Math.PI/180))+dy*scale*Math.PI/180
    setView({zoom:Math.min(20,Math.max(2,zoom+delta)),center:{
      lng:(center.lng-dx*scale+540)%360-180,
      lat:Math.max(-85,Math.min(85,Math.atan(Math.sinh(y))*180/Math.PI))
    }})
  }
  const params=new URLSearchParams({api:1,origin:start.lat+','+start.lng,
    destination:end.lat+','+end.lng,travelmode:'driving'})
  return <div className="mapPanel">
    {image && <img draggable={false} src={image} alt="Driving route from A to B. Drag to pan."
      onPointerDown={e=>{drag.current=[e.clientX,e.clientY];e.currentTarget.setPointerCapture(e.pointerId)}}
      onPointerCancel={()=>drag.current=null}
      onPointerUp={e=>{
        if(!drag.current)return
        const [x,y]=drag.current
        drag.current=null
        const factor=640/e.currentTarget.clientWidth
        if(Math.hypot(e.clientX-x,e.clientY-y)>5) move((e.clientX-x)*factor,(e.clientY-y)*factor)
      }}/>}
    <div className="flexline">
      <button type="button" aria-label="Zoom in" onClick={()=>move(0,0,1)}>+</button>
      <button type="button" aria-label="Zoom out" onClick={()=>move(0,0,-1)}>−</button>
      <button type="button" onClick={()=>setView(null)}>Fit route</button>
      <a href={'https://www.google.com/maps/dir/?'+params} target="_blank" rel="noreferrer">Open in Google Maps ↗</a>
      {busy && <span role="status">Updating map…</span>}
    </div>
    {error && <p role="alert">{error}</p>}
  </div>
}

export function RouteMap({route,index,choose}){
  if(!route) return null
  if(route.message) return <p className="routeBox" role="status">{route.message}</p>
  const selected=route.routes[index]
  const leg=selected.legs[0]
  return <section className="routeBox">
    <div className="choicesRow">
      {route.routes.map((item,i)=><button key={i} type="button" aria-pressed={index===i} onClick={()=>choose(i)}>
        <strong>{item.legs[0].duration.text} · {item.legs[0].distance.text}</strong>
        <span>{item.summary || 'Route '+(i+1)}</span>
      </button>)}
    </div>
    <MapPanel key={selected.overview_polyline.points} path={selected.overview_polyline.points} start={leg.start_location} end={leg.end_location}/>
  </section>
}
