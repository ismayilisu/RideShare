const axios = require('axios')
module.exports = function maps(app) {
  const places=process.env.GOOGLE_PLACES_API_KEY || process.env.MAPS_API_KEY
  const directions=process.env.GOOGLE_DIRECTIONS_API_KEY || process.env.MAPS_API_KEY
  function route(path,endpoint,key,params,format=data=>data){
    app.get(path,async(req,res)=>{
      if(!key) return res.status(503).json({error:'Google API key not configured.'})
      try {
        const {data}=await axios.get('https://maps.googleapis.com/maps/api/'+endpoint+'/json',{
          params:{...params(req.query),key},timeout:10000
        })
        if(!['OK','ZERO_RESULTS'].includes(data.status)) return res.status(502).json({error:data.status})
        res.json(await format(data,req.query))
      } catch {res.status(502).json({error:'Google Maps request failed.'})}
    })
  }
  route('/auto','place/autocomplete',places,q=>({input:q.place}))
  route('/getcor','place/details',places,q=>({place_id:q.id}))
  route('/getdir','directions',directions,q=>({
    destination:'place_id:'+q.fd,origin:'place_id:'+q.fs,alternatives:true
  }),async ({routes},query)=>{
    const leg=routes[0]?.legs[0]
    if(!leg) return {routes,status:'failed'}
    let image
    if(query.preview==='1' && process.env.MAPS_API_KEY){
      const point=p=>p.lat+','+p.lng
      const params=new URLSearchParams({
        size:'640x320',scale:'2',key:process.env.MAPS_API_KEY,
        path:'color:0x165BD5FF|weight:5|enc:'+routes[0].overview_polyline.points
      })
      params.append('markers','color:green|label:A|'+point(leg.start_location))
      params.append('markers','color:red|label:B|'+point(leg.end_location))
      try {
        const map=await axios.get('https://maps.googleapis.com/maps/api/staticmap',{
          params,responseType:'arraybuffer',timeout:8000
        })
        if(map.headers['content-type']?.startsWith('image/png'))
          image='data:image/png;base64,'+map.data.toString('base64')
      } catch { /* Keep directions available if Static Maps is unavailable. */ }
    }
    return {image,routes,points:leg.steps,time:leg.duration.text,distance:leg.distance.text,
      start:leg.start_location,end:leg.end_location,status:'success'}
  })
}
