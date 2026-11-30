const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const React=require('react');
const {create,act}=require('react-test-renderer');
const root=path.resolve(__dirname,'../.frontend');
let ts,source;try{ts=require(root+'/node_modules/typescript');source=fs.readFileSync(root+'/src/components/two-string/canvas-router.tsx','utf8')}catch{}
const enabled=!!ts&&source.includes('const VisitedKeyboard');
function harness(initial='/',loading=false){
 let route=initial,progress=loading?0:1,definition={};let customs={1:{v3:{}}};
 const mounts={configure:0,test:0,design:0},unmounts={configure:0,test:0,design:0};
 const scene=name=>function Scene(){const [value,setValue]=React.useState(0);React.useEffect(()=>{mounts[name]++;return()=>unmounts[name]++},[]);return React.createElement('button',{'data-scene':name,onClick:()=>setValue(v=>v+1)},value)};
 const values={getCustomDefinitions:()=>customs,getSelectedDefinition:()=>definition,getLoadProgress:()=>progress,getDesignDefinitionVersion:()=> 'v3',getSelectedTheme:()=>({accent:{c:'#123456'}}),getConfigureKeyboardIsSelectable:()=>true};
 const generic=new Proxy({}, {get:(_,key)=>values[key]||(()=>{})});
 const styled={div:()=> 'div'};const dimensions={width:1200,height:800};
 const lazyExports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(root+'/src/components/lazy-pane.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}}).outputText,{exports:lazyExports,require:n=>n==='react'?{...React,default:React}:require('react/jsx-runtime')});
 const imports={'../lazy-pane':lazyExports,react:{...React,default:React},'react/jsx-runtime':require('react/jsx-runtime'),'react-redux':{shallowEqual:(a,b)=>Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.is(a[k],b[k]))},'styled-components':{default:styled},wouter:{useLocation:()=>[route]},'@the-via/reader':{KeyColorType:{Accent:'accent'}},'src/utils/use-size':{useSize:()=>dimensions},'src/store/hooks':{useAppDispatch:()=>()=>{},useAppSelector:fn=>fn()},'src/utils/color-math':{getDarkenedColor:c=>c},'../n-links/keyboard/configure':{ConfigureKeyboard:scene('configure')},'../n-links/keyboard/test':{Test:scene('test')},'../n-links/keyboard/design':{Design:scene('design')}};
 const exports={};vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}}).outputText,{exports,require:n=>imports[n]||generic,document:{body:{}},navigator:{hid:{}}});
 let renderer;act(()=>{renderer=create(React.createElement(exports.CanvasRouter))});
 const update=()=>act(async()=>{renderer.update(React.createElement(exports.CanvasRouter));});
 return {mounts,unmounts,renderer,navigate:path=>{route=path;return update()},ready:()=>{progress=1;return update()},setDefinitions:d=>{customs=d;return update()},click:name=>act(()=>renderer.root.findByProps({'data-scene':name}).props.onClick()),value:name=>renderer.root.findByProps({'data-scene':name}).children[0],close:()=>act(()=>renderer.unmount())};
}
test('real React router mounts only the first active keyboard, then retains visited scenes',{skip:!enabled},async()=>{
 const h=harness('/');assert.deepEqual(h.mounts,{configure:1,test:0,design:0});
 await h.navigate('/test');h.click('test');assert.equal(h.value('test'),'1');
 await h.navigate('/settings');await h.navigate('/console');await h.navigate('/test');assert.equal(h.value('test'),'1');
 await h.navigate('/design');await h.navigate('/');assert.deepEqual(h.mounts,{configure:1,test:1,design:1});assert.deepEqual(h.unmounts,{configure:0,test:0,design:0});h.close();assert.deepEqual(h.unmounts,{configure:1,test:1,design:1});
});
test('loading and initially hidden routes create no keyboard scenes',{skip:!enabled},async()=>{
 const h=harness('/',true);assert.deepEqual(h.mounts,{configure:0,test:0,design:0});await h.ready();assert.equal(h.mounts.configure,1);h.close();
 const hidden=harness('/settings');assert.deepEqual(hidden.mounts,{configure:0,test:0,design:0});await hidden.navigate('/test');assert.deepEqual(hidden.mounts,{configure:0,test:1,design:0});hidden.close();
});
test('deep-linked Design can recover when a definition appears without mounting other scenes',{skip:!enabled},async()=>{
 const h=harness('/settings');await h.setDefinitions({});await h.navigate('/design');assert.deepEqual(h.mounts,{configure:0,test:0,design:0});await h.setDefinitions({1:{v3:{}}});assert.deepEqual(h.mounts,{configure:0,test:0,design:1});h.close();
});
test('retained tester preserves the selected layer on hidden routes and resets it on keyboard tools',{skip:!enabled},()=>{
 let route='/',layer=2;const noop=()=>{};const empty=()=>[];const settings={getIsTestMatrixEnabled:()=>false,getTestKeyboardSoundsSettings:()=>({isEnabled:false})};
 const context=React.createContext([{clearTestKeys:noop},noop]);
 const generic=new Proxy({}, {get:(_,key)=>settings[key]||empty});
 const imports={react:React,'react/jsx-runtime':require('react/jsx-runtime'),wouter:{useLocation:()=>[route]},'src/store/hooks':{useAppDispatch:()=>a=>{if(a.type==='layer')layer=a.payload},useAppSelector:fn=>fn({})},'src/store/keymapSlice':{getSelectedKeymap:empty,setLayer:payload=>({type:'layer',payload})},'src/store/settingsSlice':{...settings,setTestMatrixEnabled:()=>({type:'matrix'})},'src/utils/use-global-keys':{useGlobalKeys:()=>[{},noop]},'src/utils/use-matrix-test':{useMatrixTest:()=>[{},noop]},'src/utils/keyboard-rendering':{getKeyboardRowPartitions:()=>({partitionedKeys:[]})},'src/types/keyboard-rendering':{DisplayMode:{Test:'test'}},'../../../utils/test-keyboard-definition.json':{default:{matrix:{rows:1,cols:1},layouts:{keys:[]}}},'../../test-context':{TestContext:context},'./configure':{getKeyboardCanvas:()=>()=>React.createElement('div')}};
 const exports={};const src=fs.readFileSync(root+'/src/components/n-links/keyboard/test.tsx','utf8');
 vm.runInNewContext(ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}}).outputText,{exports,require:n=>imports[n]||generic});
 let r;act(()=>{r=create(React.createElement(exports.Test,{dimensions:{width:100,height:100},nDimension:'2D'}))});
 for(const path of ['/settings','/console','/errors','/']){route=path;act(()=>r.update(React.createElement(exports.Test,{dimensions:{width:100,height:100},nDimension:'2D'})));assert.equal(layer,2,path)}
 route='/test';act(()=>r.update(React.createElement(exports.Test,{dimensions:{width:100,height:100},nDimension:'2D'})));assert.equal(layer,0);act(()=>r.unmount());
});
