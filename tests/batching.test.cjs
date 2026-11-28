const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'../.frontend');
let ts;try{ts=require(root+'/node_modules/typescript')}catch{}
function setup(native=true){
 const calls=[];const hid={supportsKeymapBatch:native,readKeymap:async(offset,size)=>{calls.push({offset,size});return Array.from({length:size},(_,i)=>(offset+i)%256)}};
 const imports={'./command-logger':{},'./usb-hid':{initAndConnectDevice:()=>hid},'src/store/index':{},'src/store/errorsSlice':{},'./keyboard-values':{KeyboardValue:{}}};
 const exports={};const source=fs.readFileSync(root+'/src/utils/keyboard-api.ts','utf8');
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports,require:n=>imports[n],console,setTimeout});
 return {api:new exports.KeyboardAPI('synthetic'),hid,calls};
}
test('batched and legacy matrix reads match across layers and partial chunks',{skip:!ts},async()=>{
 const fast=setup();const legacy=setup(false);let legacyCalls=0;
 legacy.api.getKeymapBuffer=async(offset,size)=>{legacyCalls++;return Array.from({length:size},(_,i)=>(offset+i)%256)};
 for(const layer of [0,3]){
  assert.deepEqual(Array.from(await fast.api.fastReadRawMatrix({rows:10,cols:20},layer)),Array.from(await legacy.api.fastReadRawMatrix({rows:10,cols:20},layer)));
 }
 assert.equal(fast.calls.length,4);assert.equal(legacyCalls,30);
 assert.deepEqual(fast.calls,[{offset:0,size:224},{offset:224,size:176},{offset:1200,size:224},{offset:1424,size:176}]);
});
test('batch read stays ordered with queued writes and errors do not strand the queue',{skip:!ts},async()=>{
 const {api,hid}=setup();let release;const order=[];
 hid.readKeymap=async()=>{order.push('read');await new Promise(r=>release=r);throw Error('simulated disconnect')};
 api._hidCommand=async()=>{order.push('write');return [42]};
 const read=api.fastReadRawMatrix({rows:1,cols:1},0);const failed=assert.rejects(read,/simulated disconnect/);
 const write=api.hidCommand(5,[0,0,0,0,1]);assert.deepEqual(order,['read']);release();await failed;
 assert.deepEqual(Array.from(await write),[42]);assert.deepEqual(order,['read','write']);assert.ok(api.isCommandQueueIdle());
});
