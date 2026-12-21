import vm from 'node:vm';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const code=readFileSync(new URL('../public/ari-realtime.js',import.meta.url),'utf8');
const events=[],messages=[];let pc,stopped=0,player;
class Peer {
 constructor(){pc=this;this.iceGatheringState='complete'}
 addTrack(){} createDataChannel(){return this.dc={send:s=>events.push(JSON.parse(s)),close(){}}}
 async createOffer(){return {type:'offer',sdp:'v=0 offer'}}
 async setLocalDescription(offer){this.localDescription=offer}
 async setRemoteDescription(){this.dc.onopen()}
 close(){}
}
const voice={end(){},stopReading(){}};
const chat={available:()=>true,auth:async()=>({csrf:'test'}),state(){},status(){},
 voiceContext:()=>[{role:'user',content:'Hello'}],voiceMessage:(...m)=>messages.push(m)};
const window={AriVoice:voice,AriChat:chat,RTCPeerConnection:Peer,addEventListener(){}};
const document={getElementById:()=>({setAttribute(){}}),body:{classList:{toggle(){}},append(){}},
 createElement:()=>player={play:async()=>{},pause(){},remove(){}}};
vm.runInNewContext(code,{window,document,RTCPeerConnection:Peer,
 navigator:{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[{stop(){stopped++}}]})}},
 fetch:async()=>({ok:true,text:async()=>'v=0 answer'}),setTimeout,clearTimeout,Promise});
voice.toggle();
await new Promise(r=>setImmediate(r));
assert(voice.active);
assert.equal(events[0].type,'conversation.item.create');
pc.dc.onmessage({data:JSON.stringify({type:'conversation.item.input_audio_transcription.completed',item_id:'u',transcript:'Hi'})});
pc.dc.onmessage({data:JSON.stringify({type:'response.output_audio_transcript.done',item_id:'a',transcript:'Hello'})});
assert.deepEqual(messages,[['user','Hi'],['assistant','Hello']]);
voice.end();assert(!voice.active);assert.equal(stopped,1);
console.log('PASS live voice connection lifecycle and transcripts');
