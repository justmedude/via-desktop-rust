const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'../.frontend');
let ts;try{ts=require(root+'/node_modules/typescript')}catch{}
let twoD=false;try{twoD=fs.readFileSync(root+'/src/store/settingsSlice.ts','utf8').includes("'2D' as const;")}catch{}
test('2D key tester renders without importing a 3D progress hook',{skip:!ts||!twoD},()=>{
 let mode='2D',progress=0;
 const jsx=(type,props)=>({type,props});const styled=Object.assign(()=>()=> 'styled',{div:()=> 'container'});
 const selectors={getRenderMode:()=>mode,getIsTestMatrixEnabled:()=>false,getTestKeyboardSoundsSettings:()=>({waveform:'sine',mode:0}),getSelectedKeyDefinitions:()=>[]};
 const generic=new Proxy({}, {get:(_,key)=>selectors[key]||(()=>undefined)});
 const react={createContext:()=>({}),useContext:()=>[{clearTestKeys:()=>{}}]};
 const imports={
 react:{__esModule:true,default:react,...react},'react/jsx-runtime':{jsx,jsxs:jsx},
 '../../utils/test-keyboard-definition.json':{__esModule:true,default:{}},
 'styled-components':{__esModule:true,default:styled},
 'src/store/hooks':{useAppSelector:fn=>fn()},'react-redux':{useDispatch:()=>()=>{}},
 '@react-three/drei':{useProgress:()=>{throw Error('3D hook must not be imported')}} ,
 '../void/test-keyboard-sounds':{TestKeyboardSoundsMode:{}},
 'react-i18next':{useTranslation:()=>({t:x=>x})},'../test-context':{TestContext:{}},
 };
 const exports={};const source=fs.readFileSync(root+'/src/components/panes/test.tsx','utf8');
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText,{exports,require:n=>imports[n]||generic});
 assert.ok(exports.Test());mode='3D';assert.ok(exports.Test());
});
test('2D selector ignores a previously stored 3D preference',{skip:!ts||!twoD},()=>{
 const source=fs.readFileSync(root+'/src/store/settingsSlice.ts','utf8');
 const match=source.match(/export const getRenderMode = \(state: RootState\) =>\s*'2D' as const;/);
 assert.ok(match);
 const exports={};vm.runInNewContext(ts.transpileModule(match[0],{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports});
 assert.equal(exports.getRenderMode({settings:{renderMode:'3D'}}),'2D');
});
test('both VIA definition versions still validate, convert, and round-trip',{skip:!ts||!twoD},()=>{
 const warn=console.warn;let reader;
 try{console.warn=()=>{};reader=require(root+'/node_modules/@the-via/reader')}finally{console.warn=warn}
 for(const version of ['V2','V3']){
  const definition={name:'Synthetic keyboard',vendorId:'0x1234',productId:'0x5678',matrix:{rows:1,cols:1},layouts:{keymap:[['0,0']]},...(version==='V2'?{lighting:'none'}:{})};
  assert.ok(reader['isKeyboardDefinition'+version](definition));
  const converted=reader['keyboardDefinition'+version+'ToVIADefinition'+version](definition);
  assert.ok(reader['isVIADefinition'+version](JSON.parse(JSON.stringify(converted))));
  assert.equal(converted.vendorProductId,0x12345678);assert.equal(converted.layouts.keys.length,1);
 }
});
test('2D build retains all slider presentation preferences',{skip:!ts||!twoD},()=>{
 const source=fs.readFileSync(root+'/src/store/settingsSlice.ts','utf8');
 const match=source.match(/export const getShowSliderValuesMode =[\s\S]*?;\n/);assert.ok(match);
 const exports={};vm.runInNewContext(ts.transpileModule(match[0],{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports});
 for(const mode of ['Slider Only','Slider & Show Value','Slider & Input Field'])assert.equal(exports.getShowSliderValuesMode({settings:{ShowSliderValuesMode:mode}}),mode);
});
