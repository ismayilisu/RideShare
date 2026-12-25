import {getAuth} from 'firebase/auth'
export const baseURL=import.meta.env.VITE_API_URL || (import.meta.env.DEV?'http://localhost:5000':'')

export async function api(path,body,signal){
  const user=getAuth().currentUser
  if(!user) throw new Error('Please log in to continue.')
  const token=await user.getIdToken()
  const response=await fetch(baseURL+path,{
    method:body?'POST':'GET',
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify(body),signal
  })
  const data=await response.json()
  if(!response.ok) throw new Error(data.error || 'Request failed.')
  return data
}
