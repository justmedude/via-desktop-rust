const {test}=require('node:test');
const assert=require('node:assert/strict');
const {root,available,evaluate,read}=require('./helpers/frontend.cjs');
let reader;if(available){const warn=console.warn;try{console.warn=()=>{};reader=require(root+'/node_modules/@the-via/reader')}finally{console.warn=warn}}
function definition(version){return {name:'Synthetic two-key board',vendorId:'0x1234',productId:'0x5678',matrix:{rows:1,cols:2},layouts:{keymap:[['0,0','0,1']]},...(version==='v2'?{lighting:'none'}:{menus:[]})}}
async function run(files,version){
 const actions=[],errors=[];const source=read('components/panes/design.tsx');
 const predicate=source.slice(source.indexOf('const isVIADefinition ='),source.indexOf('const isVIADefinition =')+source.slice(source.indexOf('const isVIADefinition =')).indexOf('};')+2);
 const block=source.slice(source.indexOf('function importDefinitions('),source.indexOf('\nfunction onDrop(')).replace('  Promise.all(','  return Promise.all(');
 const action=type=>payload=>({type,payload});
 const {importDefinitions}=evaluate(predicate+'\nexport '+block,{...reader,
 makeReaderPromise:async file=>{if(file.fail)throw Error('synthetic read failure');return [file.name,file.text]},
 formatDefinitionError:(name,e)=>name+': '+e.message,
 loadCustomDefinitions:action('load'),storeCustomDefinitions:action('store'),ensureSupportedIds:action('ids'),selectDevice:action('select'),reloadConnectedDevices:action('reload')});
 await importDefinitions(files,version,a=>{actions.push(a);return Promise.resolve()},e=>errors.push(...e));
 return JSON.parse(JSON.stringify({actions,errors}));
}
for(const version of ['v2','v3'])test(`${version} definition import accepts source and converted definitions`,{skip:!available},async()=>{
 const d=definition(version);const convert=reader[version==='v2'?'keyboardDefinitionV2ToVIADefinitionV2':'keyboardDefinitionV3ToVIADefinitionV3'];
 for(const input of [d,convert(d)]){
  const r=await run([{name:'synthetic.json',text:JSON.stringify(input)}],version);
  assert.deepEqual(r.errors,[]);assert.deepEqual(r.actions.map(a=>a.type),['load','store','ids','select','reload']);
  const saved=r.actions[0].payload;assert.equal(saved.version,version);assert.equal(saved.definitions[0].vendorProductId,0x12345678);assert.equal(saved.definitions[0].layouts.keys.length,2);
 }
});
test('malformed and incomplete definitions report errors without changing definitions',{skip:!available},async()=>{
 for(const text of ['{','null','{}',JSON.stringify({...definition('v3'),matrix:undefined})]){
  const r=await run([{name:'synthetic.json',text}],'v3');assert.ok(r.errors.length);assert.deepEqual(r.actions,[]);
 }
});
test('mixed valid and invalid definition batch does not partially import',{skip:!available},async()=>{
 const r=await run([{name:'valid.json',text:JSON.stringify(definition('v3'))},{name:'bad.json',text:'{'}],'v3');assert.ok(r.errors.length);assert.deepEqual(r.actions,[]);
});
test('failed definition read reports a recoverable error',{skip:!available},async()=>{
 const r=await run([{name:'synthetic.json',fail:true}],'v3');assert.match(r.errors[0],/Could not read or load/);assert.deepEqual(r.actions,[]);
 const retry=await run([{name:'synthetic.json',text:JSON.stringify(definition('v3'))}],'v3');assert.equal(retry.errors.length,0);assert.equal(retry.actions.length,5);
});
test('wrong definition version gives an actionable error without importing',{skip:!available},async()=>{
 for(const [fileVersion,selected] of [['v2','v3'],['v3','v2']]){
  const r=await run([{name:'synthetic.json',text:JSON.stringify(definition(fileVersion))}],selected);
  assert.deepEqual(r.actions,[]);assert.match(r.errors.join(' '),/Use V2 definitions/);
 }
});
