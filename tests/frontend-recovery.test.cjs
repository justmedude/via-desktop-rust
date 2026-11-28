const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
// Run after build:frontend; these exercise the patched upstream modules.
const root=path.resolve(__dirname,'../.frontend');
let ts;try{ts=require(root+'/node_modules/typescript')}catch{}
const frontendTest=(name,fn)=>test(name,{skip:!ts && 'Run npm run build:frontend first'},fn);
function load(file,imports={},globals={}) {
 const source=fs.readFileSync(path.join(root,'src',file),'utf8');
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 const exports={};vm.runInNewContext(code,{exports,require:n=>{if(n in imports)return imports[n];throw Error('Unexpected import: '+n)},console,Uint8Array,Date,WeakSet,...globals});return exports;
}
frontendTest('reopening a device does not duplicate report listeners or buffered replies',async()=>{
 const device=new EventTarget();Object.assign(device,{collections:[{usage:0x61,usagePage:0xff60}],opened:false,open:async()=>{device.opened=true}});
 let listeners=0;const add=device.addEventListener.bind(device);device.addEventListener=(...args)=>{listeners++;add(...args)};
 const {HID}=load('shims/node-hid.ts',{}, {navigator:{hid:{getDevices:async()=>[device]}},self:{crypto:{randomUUID:()=> 'synthetic'}}});
 await HID.devices();const handle=new HID.HID('synthetic');await handle.openPromise;
 device.opened=false;await handle.open();device.opened=false;await handle.open();assert.equal(listeners,1);
 const pending=handle.readP();const e=new Event('inputreport');Object.assign(e,{data:new DataView(Uint8Array.from([1,2]).buffer)});device.dispatchEvent(e);
 assert.deepEqual(Array.from(await pending),[1,2]);
});
frontendTest('overlapping reloads serialize and rerun using current state',async()=>{
 let active=0,max=0,scans=0,release;
 const actions=[];const state={};
 const empty=()=>({});
 const devices={getSelectedDevicePath:()=>null,getForceAuthorize:()=>false,getSupportedIds:empty};
 for(const name of ['updateInvalidProtocolDevices','updateUnresolvedDefinitionDevices','updateConnectedDevices','selectDevice','setForceAuthorize'])devices[name]=payload=>({type:name,payload});
 const imports={
 '../utils/device-store':{},'../utils/hid-keyboards':{getRecognisedDevices:async()=>{scans++;active++;max=Math.max(max,active);if(scans===1)await new Promise(r=>release=r);active--;return []}},
 '../utils/keyboard-api':{},'./definitionsSlice':{reloadDefinitions:()=>async()=>{},getDefinitions:empty},'./keymapSlice':{},'./lightingSlice':{},'./macrosSlice':{},'./menusSlice':{},'./devicesSlice':devices,
 'src/utils/retry':{createRetry:()=>({})},'./errorsSlice':{},'src/utils/type-predicates':{},'./firmwareSlice':{},'./definitionNameSlice':{},'src/utils/keycodes-version':{}
 };
 const {reloadConnectedDevices}=load('store/devicesThunks.ts',imports);
 const dispatch=action=>typeof action==='function'?action(dispatch,()=>state):actions.push(action);
 const a=dispatch(reloadConnectedDevices());const b=dispatch(reloadConnectedDevices());assert.equal(scans,1);release();await Promise.all([a,b]);assert.equal(scans,2);assert.equal(max,1);
});
frontendTest('missing definitions back off but a sideload is immediately visible',async()=>{
 let now=0,fetches=0;let state={definitions:{definitions:{},customDefinitions:{}}};const actions=[];
 const nothing=()=>null;
 const imports={
 '@reduxjs/toolkit':require(root+'/node_modules/@reduxjs/toolkit'), '../utils/bit-pack':{},'../utils/keyboard-api':{},
 './devicesSlice':{getSelectedConnectedDevice:nothing,getSelectedDevicePath:nothing},
 'src/utils/device-store':{getMissingDefinition:async()=>{fetches++;throw Error('missing')}},
 'src/utils/key-to-byte/dictionary-store':{},'src/utils/key':{},'idb-keyval':{},
 'src/utils/type-predicates':{isFulfilledPromise:p=>p.status==='fulfilled'},
 './errorsSlice':{extractDeviceInfo:nothing,logAppError:payload=>({type:'error',payload})},
 './firmwareSlice':{getSelectedKeycodesVersion:nothing}
 };
 const {reloadDefinitions,getDefinitions}=load('store/definitionsSlice.ts',imports,{Date:{now:()=>now}});
 const device={vendorProductId:123,requiredDefinitionVersion:'v3'};
 const run=()=>reloadDefinitions([device])(a=>actions.push(a),()=>state);
 await run();await run();assert.equal(fetches,1);assert.equal(actions.length,1);
 now=30000;await run();assert.equal(fetches,2);
 state={definitions:{definitions:{},customDefinitions:{123:{v3:{name:'Synthetic'}}}}};await run();assert.equal(fetches,2);assert.equal(getDefinitions(state)[123].v3.name,'Synthetic');
});
