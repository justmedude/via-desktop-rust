const {test}=require('node:test');
const assert=require('node:assert/strict');
const {available,evaluate,read}=require('./helpers/frontend.cjs');
const copy=x=>JSON.parse(JSON.stringify(x));
function harness(){
 const source=read('components/panes/configure-panes/save-load.tsx');
 const type=source.slice(source.indexOf('type ViaSaveFile'),source.indexOf('const SaveLoadPane'));
 const handlers=source.slice(source.indexOf('  const getEncoderValues'),source.indexOf('\n  return (\n    <SpanOverflowCell>'));
 const writes=[],errors=[],success=[];let saved,reader;
 const layers=[[4,5],[5,4]],macros=['SYNTHETIC_ONLY',''];
 const codes={KC_A:4,KC_B:5};
 const api={getEncoderValue:async(layer,id,direction)=>direction?5:4,setEncoderValue:async(...args)=>writes.push(['encoder',...args])};
 const globals={selectedDefinition:{vendorProductId:0x12345678,layouts:{keys:[{ei:0}],optionKeys:{}}},selectedDefinitionName:'Synthetic board',selectedDevice:{id:'synthetic'},rawLayers:layers.map(keymap=>({keymap})),macros:{isFeatureSupported:true},expressions:macros,basicKeyToByte:codes,byteToKey:{4:'KC_A',5:'KC_B'},api,
 getByteForCode:key=>{if(!(key in codes))throw Error('Unknown synthetic key');return codes[key]},getCodeForByte:key=>({4:'KC_A',5:'KC_B'}[key]),deprecatedKeycodes:{},
 dispatch:async a=>writes.push(a),saveMacros:(_,data)=>['macros',copy(data)],saveRawKeymapToDevice:data=>['layers',copy(data)],
 setErrorMessage:e=>{if(e)errors.push(e)},setSuccessMessage:e=>{if(e)success.push(e)},t:s=>s,
 stringify:JSON.stringify,Blob,
 window:{showSaveFilePicker:async()=>({createWritable:async()=>({write:async blob=>{saved=JSON.parse(await blob.text())},close:async()=>{}})})},
 FileReader:class{constructor(){reader=this}readAsBinaryString(){}},
 };
 const {createHandlers}=evaluate(type+'\nexport function createHandlers(){\n'+handlers+'\nreturn {saveLayout,loadLayout};\n}',globals);
 const h=createHandlers();
 return {writes,errors,success,async save(){await h.saveLayout();return saved},async load(value){h.loadLayout([new Blob()]);reader.result=typeof value==='string'?value:JSON.stringify(value);await reader.onload()}};
}
const valid=()=>({name:'Synthetic board',vendorProductId:0x12345678,layers:[['KC_A','KC_B'],['KC_B','KC_A']],macros:['SYNTHETIC_ONLY',''],encoders:[[['KC_A','KC_B'],['KC_A','KC_B']]]});
test('layout export/import preserves synthetic layers, macros, and encoder directions',{skip:!available},async()=>{
 const h=harness(),saved=await h.save();assert.deepEqual(saved,valid());await h.load(saved);assert.deepEqual(h.errors,[]);
 assert.deepEqual(copy(h.writes),[['macros',['SYNTHETIC_ONLY','']],['layers',[[4,5],[5,4]]],['encoder',0,0,false,4],['encoder',0,0,true,5],['encoder',1,0,false,4],['encoder',1,0,true,5]]);assert.equal(h.success.length,1);
});
test('layout mismatch is rejected before any keyboard writes',{skip:!available},async()=>{
 for(const change of [d=>d.vendorProductId++,d=>d.layers[0].pop(),d=>d.macros.pop(),d=>d.layers[1][0]='UNKNOWN_SYNTHETIC',d=>d.encoders[0][0][0]='UNKNOWN_SYNTHETIC']){
  const h=harness(),d=valid();change(d);await h.load(d);assert.ok(h.errors.length);assert.deepEqual(h.writes,[]);
 }
});
test('malformed layout data reports errors without writes and permits retry',{skip:!available},async()=>{
 for(const input of ['{','null','{}',JSON.stringify({...valid(),layers:'bad'}),JSON.stringify({...valid(),layers:[['KC_A','KC_B']]}),JSON.stringify({...valid(),encoders:[[['KC_A']]]})]){
  const h=harness();await h.load(input);assert.ok(h.errors.length);assert.deepEqual(h.writes,[]);await h.load(valid());assert.equal(h.success.length,1);
 }
});
