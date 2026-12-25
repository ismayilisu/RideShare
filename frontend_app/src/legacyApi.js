import axios from 'axios'
import {baseURL} from './api'

const client=axios.create({baseURL})
client.interceptors.request.use(config=>{
  const token=localStorage.getItem('token')
  if(token && config.url.startsWith('/')) config.headers.Authorization='Bearer '+token
  return config
})
export default client
