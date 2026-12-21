(()=>{
'use strict';
const voice=window.AriVoice,chat=window.AriChat,orb=document.getElementById('orb');
const oldEnd=voice.end,oldStop=voice.stopReading;
let peer=null,mic=null,channel=null,player=null,generation=0,live=false,starting=false,timeout=null;
const state=(name,label)=>{chat.state(name,label);document.body.classList.toggle('voice-mode',live);orb.setAttribute('aria-pressed',String(live));orb.setAttribute('aria-label',live?'End live voice':'Start voice conversation')};
function end(message='Voice mode ended.'){
 if(!live&&!starting){oldEnd(message);return}
 generation++;live=false;starting=false;clearTimeout(timeout);
 if(channel){channel.onmessage=null;channel.onopen=null;channel.close();channel=null}
 if(peer){peer.onconnectionstatechange=null;peer.ontrack=null;peer.close();peer=null}
 mic?.getTracks().forEach(t=>t.stop());mic=null;
 if(player){player.pause();player.srcObject=null;player.remove();player=null}
 state('idle','Here whenever you need me.');chat.status(message);
}
function fail(message){end(message);chat.status(message)}
function iceReady(pc){return new Promise(resolve=>{
 if(pc.iceGatheringState==='complete'){resolve();return}
 const finish=()=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',change);resolve()};
 const change=()=>{if(pc.iceGatheringState==='complete')finish()};
 const timer=setTimeout(finish,3500);pc.addEventListener('icegatheringstatechange',change);
})}
async function start(){
 if(!chat.available()||starting||live)return;
 oldStop();starting=true;const id=++generation;
 state('thinking','Connecting live voice…');
 try{
  if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)throw Error('Live voice needs a browser with microphone support.');
  // Begin playback during the user gesture so mobile browsers can enable audio.
  player=document.createElement('audio');player.autoplay=true;player.playsInline=true;
  document.body.append(player);
  const acquired=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
  if(id!==generation){acquired.getTracks().forEach(t=>t.stop());return}
  mic=acquired;const pc=peer=new RTCPeerConnection();
  mic.getTracks().forEach(t=>pc.addTrack(t,mic));
  pc.ontrack=e=>{
   if(id!==generation||!player)return;
   player.srcObject=e.streams[0]||new MediaStream([e.track]);
   player.play().catch(()=>{if(id===generation&&player){player.controls=true;chat.status('Tap the audio control to enable sound.')}});
  };
  pc.onconnectionstatechange=()=>{if(id===generation&&['failed','closed'].includes(pc.connectionState))fail('Live voice disconnected. Tap the orb to reconnect.')};
  const dc=channel=pc.createDataChannel('oai-events');
  dc.onopen=()=>{
   if(id!==generation)return;
   clearTimeout(timeout);starting=false;live=true;state('listening','I’m listening.');
   for(const m of chat.voiceContext()){
    const text=typeof m.content==='string'?m.content:'';
    if(text)dc.send(JSON.stringify({type:'conversation.item.create',item:{type:'message',role:m.role,content:[{type:m.role==='assistant'?'text':'input_text',text}]}}));
   }
  };
  const seen=new Set();
  dc.onmessage=e=>{
   if(id!==generation)return;
   let ev;try{ev=JSON.parse(e.data)}catch{return}
   if(ev.type==='input_audio_buffer.speech_started')state('listening','I’m listening.');
   if(ev.type==='input_audio_buffer.speech_stopped')state('thinking','Thinking…');
   if(ev.type==='response.created')state('thinking','Thinking…');
   if(ev.type==='output_audio_buffer.started'||ev.type==='response.output_audio.delta')state('speaking','Ari is speaking.');
   if(ev.type==='response.done'||ev.type==='output_audio_buffer.stopped')state('listening','I’m listening.');
   if(ev.type==='conversation.item.input_audio_transcription.completed'||ev.type==='response.output_audio_transcript.done'||ev.type==='response.audio_transcript.done'){
    const key=(ev.item_id||ev.response_id||'')+':'+(ev.content_index??0);
    const text=ev.transcript?.trim();
    if(text&&!seen.has(key)){seen.add(key);chat.voiceMessage(ev.type.startsWith('conversation.')?'user':'assistant',text)}
   }
   if(ev.type==='error')chat.status('Live voice reported an error. Tap the orb to reconnect.');
  };
  const offer=await pc.createOffer();await pc.setLocalDescription(offer);await iceReady(pc);
  if(id!==generation)return;
  const auth=await chat.auth();
  const r=await fetch('/api/ari-realtime',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sdp:pc.localDescription.sdp,csrf:auth.csrf})});
  if(!r.ok){const data=await r.json().catch(()=>({}));throw Error(data.error||'Could not connect live voice.')}
  const sdp=await r.text();if(id!==generation)return;
  await pc.setRemoteDescription({type:'answer',sdp});
  timeout=setTimeout(()=>{if(id===generation&&starting)fail('Live voice connection timed out. Please try again.')},15000);
 }catch(e){if(id===generation)fail(e.name==='NotAllowedError'?'Allow microphone access to use live voice.':e.message||'Live voice could not connect.')}
}
voice.end=end;voice.toggle=()=>{if(live||starting){end();return}start()};
Object.defineProperty(voice,'active',{get:()=>live||starting,configurable:true});
window.addEventListener('pagehide',()=>end());
})();
