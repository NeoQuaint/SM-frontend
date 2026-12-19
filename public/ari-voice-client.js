(()=>{'use strict';
const $=id=>document.getElementById(id),chat=window.AriChat;
let reading=null,voiceAuth=null;
let active=false,phase='off',epoch=0,stream=null,ctx=null,input=null,processor=null,mute=null,recordTimer=null,nextTimer=null,frames=[],sampleCount=0,heard=0,lastLoud=0,started=0,source=null,controllers=new Set(),pendingPlay=null,opening=false;
function show(name,label){phase=name;chat.state(name,label);document.body.classList.toggle('voice-mode',active&&!reading);$('orb').setAttribute('aria-label',active?'Exit voice mode':'Start voice conversation');$('orb').setAttribute('aria-pressed',String(active))}
function releaseCapture(){clearInterval(recordTimer);recordTimer=null;processor?.disconnect();if(processor)processor.port.onmessage=null;input?.disconnect();mute?.disconnect();processor=null;input=null;mute=null;stream?.getTracks().forEach(t=>t.enabled=false)}
function cancelTurn(){epoch++;clearTimeout(nextTimer);nextTimer=null;releaseCapture();for(const c of controllers)c.abort();controllers.clear();chat.abort();if(source){source.onended=null;try{source.stop()}catch{}source=null}pendingPlay?.();pendingPlay=null;frames=[];sampleCount=0}
function end(message='Voice mode ended.'){if(reading){reading.textContent='▶ Read aloud';reading=null}voiceAuth=null;if(!active&&!opening)return;active=false;opening=false;cancelTurn();stream?.getTracks().forEach(t=>t.stop());stream=null;const old=ctx;ctx=null;old?.close().catch(()=>{});show('idle','Here whenever you need me.');chat.status(message)}
function fail(error){if(!active)return;const text=error?.message||'Voice could not connect. Please try again.';end(text);show('error','Tap the orb to try again.');chat.status('Audio failed: '+text)}
async function request(body,id,retry=true){const controller=new AbortController();controllers.add(controller);try{const a=body.action==='speak'&&voiceAuth?voiceAuth:await chat.auth();if(id!==epoch||!active)throw new DOMException('Stopped','AbortError');if(!a.user)throw Error('Please sign in again to use voice mode.');const r=await fetch('/api/ari-voice',{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,csrf:a.csrf})});if(r.status===403&&retry&&active&&id===epoch){voiceAuth=null;return request(body,id,false)}
if(!r.ok){let data;try{data=await r.json()}catch{}throw Error(data?.error||'Voice could not connect. Please try again.')}if(body.action==='speak')voiceAuth=a;
return body.action==='speak'?await r.arrayBuffer():await r.json()
}finally{controllers.delete(controller)}}
async function start(){if(opening||!chat.available())return;if(!navigator.mediaDevices?.getUserMedia||!window.AudioWorkletNode){chat.status('Voice needs a recent browser with microphone support. Text chat is still available.');return}opening=true;active=true;const id=++epoch;show('thinking','Opening the microphone…');
try{const AudioCtx=window.AudioContext||window.webkitAudioContext;ctx=new AudioCtx();ctx.resume().catch(()=>{});const auth=await chat.auth();if(!active||id!==epoch)return;if(!auth.voiceReady)throw Error('Ari’s voice is not connected yet. Text chat is available.');
 const acquired=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1}});if(!active||id!==epoch){acquired.getTracks().forEach(t=>t.stop());return}stream=acquired;await Promise.race([ctx.resume(),new Promise((_,reject)=>setTimeout(()=>reject(Error('Audio could not start. Tap the orb again, or check your browser’s audio settings.')),7000))]);await ctx.audioWorklet.addModule('/ari-recorder.js?v=1');if(!active||id!==epoch)return;opening=false;listen();
}catch(e){if(active&&id===epoch){opening=false;if(e.name==='NotAllowedError')fail(Error('Microphone access was denied. Allow it in your browser, or use text chat.'));else if(e.name==='NotFoundError')fail(Error('No microphone was found. You can still type to Ari.'));else fail(e)}}}
function listen(){if(!active||!ctx||!stream||document.hidden)return;cancelTurn();const id=epoch;heard=0;lastLoud=0;started=performance.now();stream.getTracks().forEach(t=>t.enabled=true);input=ctx.createMediaStreamSource(stream);processor=new AudioWorkletNode(ctx,'ari-recorder');mute=ctx.createGain();mute.gain.value=0;input.connect(processor);processor.connect(mute);mute.connect(ctx.destination);
processor.port.onmessage=e=>{if(!active||id!==epoch||phase!=='listening')return;const data=e.data;frames.push(data);sampleCount+=data.length;let energy=0;for(const sample of data)energy+=sample*sample;const rms=Math.sqrt(energy/data.length);if(rms>.012){heard+=data.length/ctx.sampleRate;lastLoud=performance.now()}$('orb').style.setProperty('--voice-level',String(Math.min(1,rms*12)))};
show('listening','I’m listening, bro.');chat.status('Microphone on · only while voice mode is active.');
recordTimer=setInterval(()=>{if(id!==epoch||phase!=='listening')return;const now=performance.now();if(sampleCount/ctx.sampleRate>=59.5||(heard>.28&&now-lastLoud>850)){finishTurn();return}if(now-started>12000&&heard<.28){releaseCapture();frames=[];show('waiting','Take your time. Tap when you’re ready.');chat.status('No speech heard. Microphone paused.')}},100)}
function encodeWav(parts,length,rate){const all=new Float32Array(length);let offset=0;for(const part of parts){all.set(part,offset);offset+=part.length}const count=Math.min(960000,Math.floor(length*16000/rate)),buffer=new ArrayBuffer(44+count*2),v=new DataView(buffer);const ascii=(at,s)=>{for(let i=0;i<s.length;i++)v.setUint8(at+i,s.charCodeAt(i))};ascii(0,'RIFF');v.setUint32(4,36+count*2,true);ascii(8,'WAVE');ascii(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);ascii(36,'data');v.setUint32(40,count*2,true);for(let i=0;i<count;i++){const p=i*rate/16000,a=Math.floor(p),f=p-a;const sample=Math.max(-1,Math.min(1,all[a]*(1-f)+(all[Math.min(a+1,length-1)]||0)*f));v.setInt16(44+i*2,sample<0?sample*32768:sample*32767,true)}const bytes=new Uint8Array(buffer);let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(binary)}
async function playAudio(buffer,id){if(!active||id!==epoch||!ctx)return;await ctx.resume();if(!active||id!==epoch)return;show('speaking','Ari’s talking…');chat.status('Tap the orb to interrupt.');await new Promise(resolve=>{pendingPlay=resolve;source=ctx.createBufferSource();source.buffer=buffer;source.connect(ctx.destination);source.onended=()=>{source=null;pendingPlay=null;resolve()};source.start()})}
async function finishTurn(){if(phase!=='listening'||!active)return;const id=epoch;releaseCapture();$('orb').style.removeProperty('--voice-level');if(heard<.15||!sampleCount){frames=[];show('waiting','I didn’t catch that. Tap and try again.');chat.status('Microphone paused.');return}show('transcribing','Got you. One moment…');chat.status('Turning your voice into text.');const audio=encodeWav(frames,sampleCount,ctx.sampleRate);frames=[];sampleCount=0;
try{const data=await request({action:'transcribe',audio},id);voiceAuth=null;if(!active||id!==epoch)return;show('thinking','Let me think about that…');
let received=false,pending='',speechChain=Promise.resolve(),synthesis=Promise.resolve(),spoken=0,queueError=null;
const queue=text=>{const clean=text.replace(/[*#`]/g,'').trim();if(!clean)return;const ready=synthesis.then(async()=>{if(!active||id!==epoch||queueError)return null;if(phase!=='speaking')show('thinking','Getting my voice ready…');const bytes=await request({action:'speak',text:clean},id);if(!active||id!==epoch||!ctx)return null;return ctx.decodeAudioData(bytes)});synthesis=ready.catch(()=>{});speechChain=speechChain.then(async()=>{const decoded=await ready;if(decoded&&active&&id===epoch){await playAudio(decoded,id);spoken++}}).catch(e=>{queueError=e})};
const onToken=token=>{if(!active||id!==epoch)return;if(!received)voiceAuth=chat.currentAuth();received=true;pending+=token;while(pending.length>0){let cut=-1;const match=pending.match(/^([\s\S]{8,}?[.!?])(?:\s|$)/);if(match&&match[1].length<=180)cut=match[1].length;else if(pending.length>180){cut=pending.lastIndexOf(' ',180);if(cut<1)cut=180}if(cut<0)break;queue(pending.slice(0,cut));pending=pending.slice(cut).trimStart()}};
const result=await chat.ask(data.text,onToken);if(!active||id!==epoch)return;if(!result?.ok)throw Error(result?.error||'The reply was interrupted. Tap to try again.');if(!received&&result.answer)onToken(result.answer);while(pending.trim().length>180){let cut=pending.lastIndexOf(' ',180);if(cut<1)cut=180;queue(pending.slice(0,cut));pending=pending.slice(cut).trimStart()}if(pending.trim())queue(pending);await speechChain;if(!active||id!==epoch)return;if(queueError)throw queueError;if(!spoken)throw Error('The reply is in the chat, but speech could not play.');show('waiting','Your turn.');nextTimer=setTimeout(()=>{if(active&&id===epoch)listen()},250);
}catch(e){if(active&&id===epoch)fail(e)}}
function stopReading(){if(reading)end('Playback stopped.')}
async function read(answer,button){
 if(!chat.available())return;
 if(reading===button){stopReading();return}
 if(active)end();
 active=true;const id=++epoch;reading=button;button.textContent='■ Stop';
 try{
  ctx=new (window.AudioContext||window.webkitAudioContext)();
  await ctx.resume();
  let text=answer.replace(/[*#\x60]/g,'').trim();
  while(text&&active&&id===epoch){
   let cut=text.length<=180?text.length:text.lastIndexOf(' ',180);
   if(cut<=0)cut=180;
   const bytes=await request({action:'speak',text:text.slice(0,cut)},id);
   if(!active||id!==epoch)return;
   await playAudio(await ctx.decodeAudioData(bytes),id);
   text=text.slice(cut).trimStart();
  }
  if(active&&id===epoch)end('Playback finished.')
 }catch(error){if(active&&id===epoch)fail(error)}
}
function toggle(){if(!chat.available())return;if(reading)stopReading();if(active){end();return}start()}
window.AriVoice={toggle,end,read,stopReading,get active(){return active},encodeWav};document.addEventListener('visibilitychange',()=>{if(document.hidden&&active)end('Voice paused while this page is in the background.')});window.addEventListener('pagehide',()=>{if(active)end()});
})();
