import vm from 'node:vm';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const code=readFileSync(new URL('../public/ari-voice-client.js',import.meta.url),'utf8');
const noop=()=>{}, tick=()=>new Promise(resolve=>setImmediate(resolve));
let clock=0, timer, port, played=0, requests=[], rejectOnce=false, streamed=true;
const orb={style:{setProperty:noop,removeProperty:noop},setAttribute:noop};
const auth=async()=>({user:true,voiceReady:true,csrf:'fresh'});
const chat={available:()=>true,auth,currentAuth:()=>({user:true,csrf:'chat'}),state:noop,status:noop,abort:noop,
 ask:async(text,token)=>{assert.equal(text,'Hi');if(streamed)token('Hello friend.');return {ok:true,answer:'Hello friend.'}}};
class AudioContext {
 sampleRate=16000;audioWorklet={addModule:async()=>{}};
 async resume(){} async close(){}
 createMediaStreamSource(){return {connect:noop,disconnect:noop}}
 createGain(){return {gain:{},connect:noop,disconnect:noop}}
 async decodeAudioData(bytes){assert.equal(bytes.byteLength,100);return {}}
 createBufferSource(){return {connect:noop,start(){played++;queueMicrotask(()=>this.onended())}}}
}
const window={AriChat:chat,AudioContext,AudioWorkletNode:class{port=port={};connect(){} disconnect(){}},addEventListener:noop};
vm.runInNewContext(code,{window,AudioWorkletNode:window.AudioWorkletNode,document:{getElementById:()=>orb,body:{classList:{toggle:noop}},addEventListener:noop},
 navigator:{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[]})}},performance:{now:()=>clock},
 setInterval:fn=>timer=fn,setTimeout:noop,clearTimeout:noop,clearInterval:noop,AbortController,DOMException,btoa,
 fetch:async(url,options)=>{const b=JSON.parse(options.body);requests.push(b);
 if(rejectOnce&&b.action==='speak'){rejectOnce=false;return {status:403,ok:false}}
 return {ok:true,json:async()=>({text:'Hi'}),arrayBuffer:async()=>new ArrayBuffer(100)}}});
const voice=window.AriVoice;
for(const mode of [true,false]){
 streamed=mode;rejectOnce=!mode;requests=[];voice.toggle();await tick();
 port.onmessage({data:new Float32Array(8000).fill(.25)});clock+=1000;timer();await tick();
 assert.equal(requests[0].action,'transcribe');assert.equal(requests[1].action,'speak');
 assert.equal(requests[1].csrf,'chat');assert.equal(requests.at(-1).csrf,mode?'chat':'fresh');
 assert.equal(requests.at(-1).text,'Hello friend.');voice.end();
}
assert.equal(played,2);const button={};await voice.read('Hello '.repeat(50),button);
assert.equal(played,4);assert.equal(voice.active,false);assert.match(button.textContent,/Read aloud/);
console.log('PASS microphone → chat → playback, final answer fallback, token refresh and long read-aloud');
