import {currentUser,checkRequest,privateHeaders} from './ari-auth.js';
import {systemPrompt} from '../lib/ari-persona.js';

export function createHandler({authenticate=currentUser,check=checkRequest,fetchAPI=fetch}={}){
return async(req,res)=>{
 privateHeaders(res);
 if(req.method!=='POST')return res.status(405).json({error:'Method not allowed.'});
 if(!await authenticate(req))return res.status(401).json({error:'Please sign in again.'});
 const body=req.body;
 if(!await check(req,body))return res.status(403).json({error:'Please restart voice mode.'});
 if(typeof body?.sdp!=='string'||!body.sdp.startsWith('v=0')||body.sdp.length>100000)
  return res.status(400).json({error:'Invalid voice connection offer.'});
 if(!process.env.OPENAI_API_KEY)return res.status(503).json({error:'OpenAI voice is not configured.'});
 const form=new FormData();
 form.set('sdp',body.sdp);
 form.set('session',JSON.stringify({
  type:'realtime',model:process.env.ARI_REALTIME_MODEL||'gpt-realtime',
  instructions:systemPrompt(true),
  audio:{input:{transcription:{model:'gpt-4o-mini-transcribe'},turn_detection:{
   type:'server_vad',create_response:true,interrupt_response:true
  }},output:{voice:process.env.ARI_OPENAI_VOICE||'coral'}}
 }));
 try{
  const r=await fetchAPI('https://api.openai.com/v1/realtime/calls',{
   method:'POST',headers:{Authorization:'Bearer '+process.env.OPENAI_API_KEY},body:form,
   signal:AbortSignal.timeout(25000)
  });
  if(!r.ok)return res.status(r.status===429?429:502).json({error:'Could not start live voice. Please try again.'});
  const sdp=await r.text();
  if(!sdp.startsWith('v=0'))return res.status(502).json({error:'Invalid voice connection response.'});
  res.setHeader('Content-Type','application/sdp');
  return res.status(200).end(sdp);
 }catch{return res.status(502).json({error:'Live voice connection failed. Please try again.'})}
}}
export default createHandler();
