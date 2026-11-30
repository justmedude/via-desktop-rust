const {test}=require('node:test');
const assert=require('node:assert/strict');
const {root,available,evaluate,read}=require('./helpers/frontend.cjs');
const copy=x=>JSON.parse(JSON.stringify(x));
let types,common,classes;
if(available){types=evaluate(read('utils/macro-api/types.ts'));common=evaluate(read('utils/macro-api/macro-api.common.ts'),{require:()=>types});classes=[['legacy',9,evaluate(read('utils/macro-api/macro-api.ts'),{require:n=>n==='./types'?types:n==='./macro-api.common'?common:{isAutocompleteKeycode:()=>false}}).MacroAPI],['v11',12,evaluate(read('utils/macro-api/macro-api.v11.ts'),{require:n=>n==='./types'?types:n==='./macro-api.common'?common:{isAutocompleteKeycode:()=>false}}).MacroAPIV11]]}
function fixture(Codec,text='SYNTHETIC'){
 const sequences=[[[5,text],[1,'KC_A']],[]];const codes={KC_A:4};let metadata={count:2,size:56};const counts={count:0,size:0,bytes:0};
 const api={getMacroCount:async()=>{counts.count++;return metadata.count},getMacroBufferSize:async()=>{counts.size++;return metadata.size},getMacroBytes:async known=>{counts.bytes++;if(known===undefined)await api.getMacroBufferSize();else assert.equal(known,metadata.size);return new Codec(api,codes,{4:'KC_A'}).rawKeycodeSequencesToMacroBytes(sequences)},writeRawKeycodeSequences:()=>{throw Error('Unexpected write')}};
 return {api,counts,sequences,setMetadata:value=>metadata=value,codec:new Codec(api,codes,{4:'KC_A'})};
}
function thunk(f,Codec){
 const imports={'@reduxjs/toolkit':require(root+'/node_modules/@reduxjs/toolkit'),'src/utils/keyboard-api':{},'src/utils/macro-api':{getMacroAPI:()=>f.codec,isDelaySupported:()=>true},'src/utils/macro-api/macro-api.common':common,'./devicesSlice':{getSelectedKeyboardAPI:()=>f.api,getSelectedConnectedDevice:()=>null},'./firmwareSlice':{getSelectedKeycodesVersion:()=>0}};
 return evaluate(read('store/macrosSlice.ts'),{require:n=>{if(n in imports)return imports[n];throw Error(n)}});
}
for(const [name,protocol,Codec] of classes||[])test(`${name} codec keeps macro contents identical while each load reads metadata once`,async()=>{
 const legacy=fixture(Codec);const expected=await legacy.codec.readRawKeycodeSequences();await legacy.api.getMacroBufferSize();await legacy.api.getMacroCount();assert.deepEqual(legacy.counts,{count:2,size:2,bytes:1});
 const f=fixture(Codec);const mod=thunk(f,Codec);const actions=[];await mod.loadMacros({protocol})(a=>actions.push(a),()=>({}));
 assert.deepEqual(f.counts,{count:1,size:1,bytes:1});assert.equal(actions.length,1);assert.deepEqual(copy(actions[0].payload.ast),copy(expected));assert.deepEqual(copy(expected),f.sequences);assert.equal(actions[0].payload.macroCount,2);assert.equal(actions[0].payload.macroBufferSize,56);
});
test('macro loads do not reuse metadata across devices and skip disabled buffers',{skip:!available},async()=>{
 const Codec=classes[1][2];const first=fixture(Codec,'FIRST_SYNTHETIC'),second=fixture(Codec,'SECOND_SYNTHETIC');
 for(const f of [first,second]){const actions=[];await thunk(f,Codec).loadMacros({protocol:12})(a=>actions.push(a),()=>({}));assert.deepEqual(f.counts,{count:1,size:1,bytes:1});assert.deepEqual(copy(actions[0].payload.ast),f.sequences)}
 const disabled=fixture(Codec);disabled.setMetadata({count:0,size:56});const actions=[];await thunk(disabled,Codec).loadMacros({protocol:12})(a=>actions.push(a),()=>({}));assert.deepEqual(disabled.counts,{count:1,size:0,bytes:0});assert.match(actions[0].type,/setMacrosNotSupported/);
 const unsupported=fixture(Codec);await thunk(unsupported,Codec).loadMacros({protocol:7})(()=>{},()=>({}));assert.deepEqual(unsupported.counts,{count:0,size:0,bytes:0});
});
test('metadata failure never dispatches a partially loaded macro set',{skip:!available},async()=>{
 const Codec=classes[1][2],f=fixture(Codec);f.api.getMacroBufferSize=async()=>{throw Error('synthetic disconnect')};const actions=[];await thunk(f,Codec).loadMacros({protocol:12})(a=>actions.push(a),()=>({}));assert.equal(actions.length,1);assert.match(actions[0].type,/setMacrosNotSupported/);assert.equal(f.counts.bytes,0);
});
test('real macro-buffer reader accepts per-load size and retains legacy metadata lookup',{skip:!available},async()=>{
 const {KeyboardAPI}=evaluate(read('utils/keyboard-api.ts'),{require:n=>n==='./usb-hid'?{initAndConnectDevice:()=>({})}:n==='./keyboard-values'?{KeyboardValue:{}}:{},setTimeout});const api=new KeyboardAPI('synthetic');let sizes=0,reads=0;
 api.getMacroBufferSize=async()=>{sizes++;return 56};api.hidCommand=async()=>{reads++;return [0,0,0,28,...Array(28).fill(65)]};
 const known=await api.getMacroBytes(56);assert.equal(sizes,0);assert.equal(reads,2);const fallback=await api.getMacroBytes();assert.equal(sizes,1);assert.equal(reads,4);assert.deepEqual(copy(known),copy(fallback));
});
