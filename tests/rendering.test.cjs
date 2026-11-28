const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'../.frontend');
let ts;try{ts=require(root+'/node_modules/typescript')}catch{}
test('configure mounts exactly one canvas when switching key painter and layers',{skip:!ts},()=>{
 let painter=false,keymap=[1,2];const canvas=()=>{};
 const jsx=(type,props)=>({type,props});
 const imports={
 'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},
 react:{useMemo:fn=>fn()},
 'src/store/definitionsSlice':{getSelectedDefinition:()=>({}),getSelectedKeyDefinitions:()=>[{},{}]},
 'src/store/hooks':{useAppSelector:fn=>fn({})},
 'src/store/keymapSlice':{getSelectedKeymap:()=>keymap,getSelectedPaletteColor:()=>null},
 'src/store/menusSlice':{getShowKeyPainter:()=>painter},
 'src/types/keyboard-rendering':{DisplayMode:{Configure:'keys',ConfigureColors:'colors'}},
 'src/utils/use-color-painter':{useColorPainter:()=>({keyColors:[[1],[1]]})},
 '../../three-fiber/keyboard-canvas':{KeyboardCanvas:canvas},
 '../../two-string/keyboard-canvas':{KeyboardCanvas:canvas},
 };
 const source=fs.readFileSync(root+'/src/components/n-links/keyboard/configure.tsx','utf8');
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const exports={};vm.runInNewContext(code,{exports,require:n=>{if(n in imports)return imports[n];throw Error(n)}});
 for(const dimension of ['2D','3D'])for(const active of [false,true,false]){
  painter=active;keymap=[3,4];
  const tree=exports.ConfigureKeyboard({dimensions:{width:1200,height:500},nDimension:dimension,selectable:true});
  const mounted=tree.props.children.filter(Boolean);
  assert.equal(mounted.length,1);assert.equal(mounted[0].props.mode,active?'colors':'keys');
  assert.equal(mounted[0].props.matrixKeycodes,keymap);assert.equal(mounted[0].props.shouldHide,false);
 }
});
test('3D frames pause on hidden pages and routes, then resume',{skip:!ts},()=>{
 let route='/',hidden=false;const effects=[];
 const jsx=(type,props)=>({type,props});const Canvas=()=>{};
 const values={getLoadProgress:1,getCustomDefinitions:{},getSelectedDefinition:{},getDesignDefinitionVersion:'v3',getSelectedTheme:{accent:{c:'#000'}},getConfigureKeyboardIsSelectable:true};
 const react={memo:fn=>fn,lazy:()=>()=>{},useRef:v=>({current:v}),useMemo:fn=>fn(),useCallback:fn=>fn,useEffect:fn=>effects.push(fn),useState:()=>[!hidden,()=>{}]};
 const generic=new Proxy({}, {get:(_,name)=>Object.assign(()=>values[name],{preload:()=>{}})});
 const imports={
 'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},
 react:{...react,default:react},
 '@the-via/reader':{KeyColorType:{Accent:'accent'}},
 '@react-three/fiber':{Canvas},
 '@react-three/drei':{useGLTF:Object.assign(()=>({}),{preload:()=>{}}),useProgress:()=>({progress:100})},
 'src/store/hooks':{useAppDispatch:()=>()=>{},useAppSelector:fn=>fn()},
 'src/utils/use-size':{useSize:()=>({width:1200,height:800})},
 wouter:{useLocation:()=>[route]},
 };
 const source=fs.readFileSync(root+'/src/components/three-fiber/canvas-router.tsx','utf8');
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 const exports={};
 vm.runInNewContext(code,{exports,document:{body:{},hidden:false,fonts:{load:async()=>{}},addEventListener:()=>{},removeEventListener:()=>{}},navigator:{hid:{}},require:n=>imports[n]||generic});
 function find(node){if(!node)return;if(node.type===Canvas)return node;if(node.props){const children=[node.props.children].flat();for(const child of children){const found=find(child);if(found)return found}}}
 for(const [path,isHidden,expected] of [['/',false,'demand'],['/settings',false,'never'],['/errors',false,'never'],['/',true,'never'],['/',false,'demand']]){
  route=path;hidden=isHidden;const tree=exports.NonSuspenseCanvasRouter();assert.equal(find(tree).props.frameloop,expected);
 }
 route='/';hidden=false;values.getSelectedDefinition=null;values.getLoadProgress=0;
 assert.equal(find(exports.NonSuspenseCanvasRouter()).props.frameloop,'always');
});
test('2D keycaps paint once at mount and redraw on font completion',{skip:!ts},()=>{
 const source=fs.readFileSync(root+'/src/components/two-string/unit-key/keycap.tsx','utf8');
 const start=source.indexOf('  const redraw = React.useCallback');
 const end=source.indexOf('  // Set Z',start);
 let paints=0,listener,cleanup;
 const context={React:{useCallback:fn=>fn,useRef:v=>({current:v})},useEffect:fn=>{const result=fn();if(result)cleanup=result},canvasRef:{current:{}},color:{t:'#000'},label:{label:'Synthetic'},skipFontCheck:false,textureWidth:1,textureHeight:1,scale:[1,1],shouldRotate:false,paintKeycap:()=>{paints++},setOverflowsTexture:()=>{},document:{fonts:{check:()=>true,ready:Promise.resolve(),addEventListener:(_,fn)=>listener=fn,removeEventListener:(_,fn)=>{assert.equal(fn,listener);listener=null}}}};
 context.hasPainted={current:false};
 vm.runInNewContext(source.slice(start,end),context);
 assert.equal(paints,1);listener();assert.equal(paints,2);cleanup();assert.equal(listener,null);
});
test('on-demand frames continue through active springs and stop after settling',{skip:!ts},()=>{
 const source=fs.readFileSync(root+'/src/components/three-fiber/canvas-router.tsx','utf8');
 const start=source.indexOf('const SpringFrames =');const end=source.indexOf('const KeyboardBG:',start);
 let callback,frames=0;const springFrameLoop={idle:false};
 vm.runInNewContext(source.slice(start,end)+'\nSpringFrames();',{springFrameLoop,useFrame:fn=>callback=fn});
 callback({invalidate:()=>frames++});callback({invalidate:()=>frames++});assert.equal(frames,2);
 springFrameLoop.idle=true;callback({invalidate:()=>frames++});assert.equal(frames,2);
});
test('2D keycaps retry a missed initial paint when fonts become ready',{skip:!ts},async()=>{
 const source=fs.readFileSync(root+'/src/components/two-string/unit-key/keycap.tsx','utf8');
 const start=source.indexOf('  const redraw = React.useCallback');const end=source.indexOf('  // Set Z',start);
 let loaded=false,paints=0,resolveReady;
 const ready=new Promise(resolve=>resolveReady=resolve);
 const context={React:{useCallback:fn=>fn,useRef:v=>({current:v})},useEffect:fn=>fn(),canvasRef:{current:{}},hasPainted:{current:false},color:{t:'#000'},label:{label:'Synthetic'},skipFontCheck:false,textureWidth:1,textureHeight:1,scale:[1,1],shouldRotate:false,paintKeycap:()=>{paints++},setOverflowsTexture:()=>{},document:{fonts:{check:()=>loaded,ready,addEventListener:()=>{},removeEventListener:()=>{}}}};
 vm.runInNewContext(source.slice(start,end),context);assert.equal(paints,0);
 loaded=true;resolveReady();await ready;await Promise.resolve();assert.equal(paints,1);
});
