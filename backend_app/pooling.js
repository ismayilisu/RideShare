const polyline=require('@mapbox/polyline')

// Project each requested stop onto the driver's path in local kilometres.
// Progress along the path distinguishes opposite travel directions.
function nearest([lat,lng],path){
  let best={km:Infinity}, progress=0
  const scale=111.32*Math.cos(lat*Math.PI/180)
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i]
    const x=(a[1]-lng)*scale,y=(a[0]-lat)*111.32
    const dx=(b[1]-a[1])*scale,dy=(b[0]-a[0])*111.32
    const length=Math.hypot(dx,dy)
    if(!length) continue
    const t=Math.max(0,Math.min(1,-(x*dx+y*dy)/(length*length)))
    const km=Math.hypot(x+t*dx,y+t*dy)
    if(km<best.km) best={km,progress:progress+length*t}
    progress+=length
  }
  return best
}

function decode(encoded){
  if(typeof encoded!=='string'||encoded.length>24000||!encoded.length) return []
  return polyline.decode(encoded)
}

function match(request,path){
  if(request.length<2 || path.length<2) return false
  const start=nearest(request[0],path)
  const end=nearest(request.at(-1),path)
  if(start.km>5 || end.km>5 || start.progress>=end.progress) return false
  // Check the corridor in order, including intermediate points on long routes.
  const tolerance=Math.min(5,Math.max(1,(end.progress-start.progress)/4))
  let last=start.progress
  for(let i=1;i<=8;i++){
    const point=nearest(request[Math.round((request.length-1)*i/9)],path)
    if(point.km>tolerance || point.progress<last-0.5 || point.progress>end.progress+0.5) return false
    last=Math.max(last,point.progress)
  }
  return {pickupKm:+start.km.toFixed(1),dropKm:+end.km.toFixed(1)}
}
module.exports={match,decode}
