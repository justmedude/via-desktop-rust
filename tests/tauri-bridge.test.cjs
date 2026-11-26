const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
function setup(failExchange=false){
 let devices=[{path:'synthetic-device',vendorId:4660,productId:22136,productName:'Synthetic Keyboard'}];
 const calls=[];
 const window=new EventTarget();window.__TAURI__={core:{invoke:async(command,args)=>{
   calls.push({command,args});
   if(command==='hid_list') return devices;
   if(command==='hid_exchange' && failExchange) throw new Error('simulated timeout');
   if(command==='hid_exchange') return [[1,0,11,...Array(29).fill(0)]];
 }}};
 const navigator={};
 vm.runInNewContext(fs.readFileSync(require.resolve('../scripts/tauri-bridge.js'),'utf8'),{window,navigator,EventTarget,Event,DataView,Uint8Array,Map,Set,Blob,console,setInterval:()=>{},setTimeout:()=>{}});
 return {window,hid:navigator.hid,calls,setDevices:d=>{devices=d}};
}
test('native devices retain identity and honor VIA filters',async()=>{
 const {hid}=setup();const [a]=await hid.getDevices();const [b]=await hid.getDevices();assert.equal(a,b);
 assert.equal((await hid.requestDevice({filters:[{usagePage:0xff31,usage:0x74}]})).length,0);
 assert.equal((await hid.requestDevice({filters:[{usagePage:0xff60,usage:0x61}]})).length,1);
});
test('reports use the selected typed-array slice and return input events',async()=>{
 const {hid,calls}=setup();const [d]=await hid.getDevices();await d.open();
 let reply;d.addEventListener('inputreport',e=>{reply=Array.from(new Uint8Array(e.data.buffer))});
 const padded=new Uint8Array(34);padded[1]=1;await d.sendReport(0,padded.subarray(1,33));
 const c=calls.find(c=>c.command==='hid_exchange');assert.equal(c.args.data.length,32);assert.equal(c.args.data[0],1);
 assert.equal(reply[2],11);await assert.rejects(()=>d.sendReport(1,padded));
});
test('unplug removes cached device and emits disconnect',async()=>{
 const {hid,setDevices}=setup();const [d]=await hid.getDevices();await d.open();let removed;
 hid.addEventListener('disconnect',e=>removed=e.device);setDevices([]);assert.equal((await hid.getDevices()).length,0);assert.equal(removed,d);assert.equal(d.opened,false);
});

test('failed HID exchange marks the device closed for retry',async()=>{
 const {hid}=setup(true);const [d]=await hid.getDevices();await d.open();
 await assert.rejects(()=>d.sendReport(0,new Uint8Array(32)),/simulated timeout/);assert.equal(d.opened,false);
});
test('native export forwards exact Blob bytes only when closed',async()=>{
 const {window,calls}=setup();const handle=await window.showSaveFilePicker({suggestedName:'synthetic.layout.json'});
 const writable=await handle.createWritable();await writable.write(new Blob(['{"test":"synthetic"}']));
 assert.equal(calls.filter(c=>c.command==='save_file').length,0);await writable.close();
 const saved=calls.find(c=>c.command==='save_file');assert.equal(saved.args.name,'synthetic.layout.json');assert.equal(Buffer.from(saved.args.bytes).toString(),'{"test":"synthetic"}');
});
