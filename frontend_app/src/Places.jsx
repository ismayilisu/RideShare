import {useEffect,useState} from 'react'
import {FiCircle,FiMapPin} from 'react-icons/fi'
import {api} from './api'

export function Place({name,initial,onPick}){
  const [text,setText]=useState(initial)
  const [open,setOpen]=useState(false)
  const [options,setOptions]=useState([])
  const [active,setActive]=useState(-1)
  const [warning,setWarning]=useState('')
  useEffect(()=>{
    if(!open || text.trim().length<3) return
    const controller=new AbortController()
    const timer=setTimeout(async()=>{
      try{
        const data=await api('/auto?place='+encodeURIComponent(text.trim()),undefined,controller.signal)
        if(controller.signal.aborted) return
        setOptions(data.predictions)
        if(!data.predictions.length) setWarning('No matches. Try a nearby landmark.')
      }catch{
        if(!controller.signal.aborted) setWarning('Suggestions unavailable. You can still type a location.')
      }
    },350)
    return ()=>{clearTimeout(timer);controller.abort()}
  },[text,open])
  function pick(item){
    setText(item.description)
    setOpen(false)
    onPick(item)
  }
  const pickup=name==='from'
  return <label className="place">
    {pickup?<FiCircle/>:<FiMapPin/>}{pickup?'From':'To'}
    <input required autoComplete="off" name={name} placeholder={pickup?'Pickup location':'Destination'}
      value={text} role="combobox" aria-autocomplete="list" aria-controls={name+'-locations'}
      aria-expanded={open && !!options.length}
      aria-activedescendant={open && active>=0?name+active:undefined}
      onBlur={()=>setOpen(false)}
      onChange={e=>{
        setText(e.target.value)
        setActive(-1)
        setOptions([])
        setWarning('')
        setOpen(true)
        onPick(null)
      }}
      onKeyDown={e=>{
        if(e.key==='Escape') setOpen(false)
        if(!open || !options.length) return
        if(['ArrowDown','ArrowUp'].includes(e.key)){
          e.preventDefault()
          setActive(i=>(i+(e.key==='ArrowDown'?1:-1)+options.length)%options.length)
        }
        if(e.key==='Enter' && active>=0){
          e.preventDefault()
          pick(options[active])
        }
      }}/>
    {open && (options.length>0 || warning) && <div className="suggestions">
      <ul id={name+'-locations'} role="listbox">
        {options.map((item,i)=><li key={item.place_id} id={name+i} role="option" aria-selected={i===active}
          onMouseDown={e=>e.preventDefault()} onClick={()=>pick(item)}>{item.description}</li>)}
      </ul>
      {warning || 'Powered by Google'}
    </div>}
  </label>
}

export function RouteMap({route}){
  if(!route) return null
  if(route.message) return <p className="routeBox" role="status">{route.message}</p>
  const params=new URLSearchParams({api:1,origin:route.start.lat+','+route.start.lng,
    destination:route.end.lat+','+route.end.lng,travelmode:'driving'})
  return <section className="routeBox">
    <div><strong>{route.distance} · {route.time} by car</strong>
      <a href={'https://www.google.com/maps/dir/?'+params} target="_blank" rel="noreferrer">Open in Google Maps ↗</a>
    </div>
    {route.image && <img src={route.image} alt="Driving route from pickup A to destination B"/>}
  </section>
}
