const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const React=require('react');
const {create,act}=require('react-test-renderer');
const root=path.resolve(__dirname,'../.frontend');
let ts,source;try{ts=require(root+'/node_modules/typescript');source=fs.readFileSync(root+'/src/components/lazy-pane.tsx','utf8')}catch{}
function evaluate(src,imports){const exports={};vm.runInNewContext(ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}}).outputText,{exports,navigator:{hid:{}},require:n=>{if(n in imports)return imports[n];throw Error(n)}});return exports}
const imports={react:{default:React,...React},'react/jsx-runtime':require('react/jsx-runtime')};
test('panels load only when mounted and cached modules reopen without loading again',{skip:!source},async()=>{
 const {lazyPane}=evaluate(source,imports);let loads=0,resolve;
 const Pane=lazyPane(()=>{loads++;return new Promise(r=>resolve=r)});assert.equal(loads,0);
 let view;act(()=>{view=create(React.createElement(Pane,{value:'synthetic'}))});assert.equal(loads,1);assert.equal(view.root.findByProps({role:'status'}).props['data-panel-loading'],'true');
 await act(async()=>resolve({default:({value})=>React.createElement('span',null,value)}));assert.equal(view.root.findByType('span').children[0],'synthetic');
 act(()=>view.unmount());act(()=>{view=create(React.createElement(Pane,{value:'revisited'}))});assert.equal(loads,1);assert.equal(view.root.findByType('span').children[0],'revisited');act(()=>view.unmount());
});
test('failed panel load retries locally and leaves sibling state mounted',{skip:!source},async()=>{
 const {lazyPane}=evaluate(source,imports);let attempts=0,mounts=0;
 const Pane=lazyPane(()=>++attempts===1?Promise.reject(Error('synthetic missing chunk')):Promise.resolve({default:()=>React.createElement('span',null,'ready')}));
 function Sibling(){const [value,setValue]=React.useState(0);React.useEffect(()=>{mounts++},[]);return React.createElement('button',{id:'sibling',onClick:()=>setValue(v=>v+1)},value)}
 const previous=console.error;console.error=()=>{};let view;
 try{
  await act(async()=>{view=create(React.createElement(React.Fragment,null,React.createElement(Sibling),React.createElement(Pane)))});
  assert.equal(view.root.findByProps({role:'alert'}).findByType('button').children[0],'Retry');
  act(()=>view.root.findByProps({id:'sibling'}).props.onClick());
  await act(async()=>view.root.findByProps({role:'alert'}).findByType('button').props.onClick());
  assert.equal(attempts,2);assert.equal(mounts,1);assert.equal(view.root.findByProps({id:'sibling'}).children[0],'1');assert.equal(view.root.findByType('span').children[0],'ready');
 }finally{console.error=previous;if(view)act(()=>view.unmount())}
});
test('lazy console preserves local state when active props change',{skip:!source},async()=>{
 const {lazyPane}=evaluate(source,imports);let mounts=0;
 function Console({isActive}){const [lines,setLines]=React.useState(0);React.useEffect(()=>{mounts++},[]);return React.createElement('button',{active:isActive,onClick:()=>setLines(n=>n+1)},lines)}
 const Pane=lazyPane(async()=>({default:Console}));let view;await act(async()=>{view=create(React.createElement(Pane,{isActive:true}))});act(()=>view.root.findByType('button').props.onClick());
 act(()=>view.update(React.createElement(Pane,{isActive:false})));assert.equal(view.root.findByType('button').props.active,false);assert.equal(view.root.findByType('button').children[0],'1');assert.equal(mounts,1);act(()=>view.unmount());
});
test('console feature flag does not mount a hidden console before its first visit',{skip:!source},()=>{
 let route='/',mounts=0;const Context=React.createContext([]);function Console({isActive}){React.useEffect(()=>{mounts++},[]);return React.createElement('span',{'data-console':true,active:isActive})}
 const styled={div:()=>({children})=>React.createElement('div',null,children)};
 const {default:Routes}=evaluate(fs.readFileSync(root+'/src/Routes.tsx','utf8'),{...imports,wouter:{useLocation:()=>[route],Route:()=>null},'./components/menus/global':{UnconnectedGlobalMenu:()=>null},'./utils/pane-config':{default:[],HIDConsole:Console},'./components/Home':{Home:({children})=>React.createElement('div',null,children)},'styled-components':{default:styled,createGlobalStyle:()=>()=>null},'./components/two-string/canvas-router':{CanvasRouter:()=>null},'./components/test-context':{TestContext:Context},'./utils/override':{OVERRIDE_HID_CHECK:true},'./store/hooks':{useAppSelector:fn=>fn()},'./store/settingsSlice':{getShowConsoleTab:()=>true}});
 let view;act(()=>{view=create(React.createElement(Routes))});assert.equal(mounts,0);route='/console';act(()=>view.update(React.createElement(Routes)));assert.equal(mounts,1);route='/settings';act(()=>view.update(React.createElement(Routes)));assert.equal(mounts,1);assert.equal(view.root.findByProps({'data-console':true}).props.active,false);act(()=>view.unmount());
});
