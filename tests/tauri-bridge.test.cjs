const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
function setup(failExchange=false){
 let devices=[{path:'synthetic-device',vendorId:4660,productId:22136,productName:'Synthetic Keyboard'}];
 const calls=[];
 let now=0;let nextTimer=0;const timers=new Map();
 const document=new EventTarget();document.hidden=false;
 const clock={now:()=>now};
 const tick=async(ms)=>{now+=ms;const due=[...timers].filter(([,t])=>t.at<=now);for(const [id,t] of due){timers.delete(id);if(t.delay!==8000)await t.fn();}};

 const window=new EventTarget();window.__TAURI__={core:{invoke:async(command,args)=>{
   calls.push({command,args});
   if(command==='hid_list') return devices;
   if(command==='hid_read_keymap'){if(failExchange)throw Error('simulated timeout');return [[0x16,...Array(31).fill(0)],[0x12,0,0,2,0x12,0x34,...Array(26).fill(0)]];}
   if(command==='hid_exchange' && failExchange) throw new Error('simulated timeout');
   if(command==='hid_exchange') return [[1,0,11,...Array(29).fill(0)]];
 }}};
 const navigator={};
 vm.runInNewContext(fs.readFileSync(require.resolve('../scripts/tauri-bridge.js'),'utf8'),{window,document,navigator,Date:clock,EventTarget,Event,DataView,Uint8Array,Map,Set,Blob,console,clearTimeout:id=>timers.delete(id),setTimeout:(fn,delay)=>{const id=++nextTimer;timers.set(id,{fn,delay,at:now+delay});return id}});
 return {window,document,tick,timers,hid:navigator.hid,calls,setDevices:d=>{devices=d;now+=1001}};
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

test('concurrent and immediate discovery share one native enumeration',async()=>{
 const {hid,calls}=setup();await Promise.all([hid.getDevices(),hid.getDevices(),hid.getDevices()]);
 await hid.getDevices();assert.equal(calls.filter(c=>c.command==='hid_list').length,1);
});
test('stable discovery backs off and focus discovers newly connected devices immediately',async()=>{
 const {hid,calls,tick,window,setDevices}=setup();let connects=0;hid.addEventListener('connect',()=>connects++);
 await tick(1500);await tick(1500);await tick(1500);
 const before=calls.length;await tick(4999);assert.equal(calls.length,before);await tick(1);assert.equal(connects,1);
 setDevices([{path:'second',vendorId:1,productId:2}]);window.dispatchEvent(new Event('focus'));
 await new Promise(setImmediate);assert.equal(connects,2);
});
test('hidden discovery uses a longer interval and visibility refreshes immediately',async()=>{
 const {document,tick,calls,timers}=setup();document.hidden=true;await tick(1500);
 assert.ok([...timers.values()].some(t=>t.delay===15000));const before=calls.length;
 await tick(14000);assert.equal(calls.length,before);document.hidden=false;
 document.dispatchEvent(new Event('visibilitychange'));await new Promise(setImmediate);
 assert.equal(calls.filter(c=>c.command==='hid_list').length,2);
});
test('one minute of steady discovery uses 14 visible or 4 hidden scans versus 40 previously',async()=>{
 for(const [hidden,expected] of [[false,14],[true,4]]){
  const {document,tick,calls}=setup();document.hidden=hidden;
  for(let elapsed=0;elapsed<60000;elapsed+=500)await tick(500);
  assert.equal(calls.filter(c=>c.command==='hid_list').length,expected);
 }
});

test('batch read dispatches only unsolicited reports and returns data without buffering replies',async()=>{
 const {hid,calls}=setup();const [device]=await hid.getDevices();const reports=[];device.addEventListener('inputreport',e=>reports.push(e.data.getUint8(0)));
 assert.deepEqual(Array.from(await device.readKeymap(0,2)),[0x12,0x34]);assert.deepEqual(reports,[0x16]);
 assert.equal(calls.filter(c=>c.command==='hid_read_keymap').length,1);
 const failed=setup(true);const [other]=await failed.hid.getDevices();await assert.rejects(()=>other.readKeymap(0,2),/timeout/);assert.equal(other.opened,false);
});
