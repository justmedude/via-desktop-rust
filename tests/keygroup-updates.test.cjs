const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const React=require('react');
const {create,act}=require('react-test-renderer');
const {root,available,evaluate,read}=require('./helpers/frontend.cjs');
let ts;if(available)ts=require(root+'/node_modules/typescript');
const shallowEqual=(a,b)=>Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.is(a[k],b[k]));
function jsxModule(source,imports){const exports={};vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}}).outputText,{exports,require:n=>{if(n in imports)return imports[n];throw Error(n)}});return exports}
function probe(overrides={}){
 const utilSource=read('utils/keyboard-rendering.ts');
 const scale=evaluate(utilSource.slice(utilSource.indexOf('export const getScale ='),utilSource.indexOf('const getLabelOffsets'))).getScale;
 const combo=evaluate(utilSource.slice(utilSource.indexOf('export const getComboKeyProps ='),utilSource.indexOf('export function calculatePointPosition'))).getComboKeyProps;
 let selected=null,geometryCalls=0;const renders={};const counts=()=>Object.values(renders).reduce((a,b)=>a+b,0);
 const keys=Array.from({length:83},(_,i)=>({x:i,y:0,row:0,col:i,r:0,rx:0,ry:0,w:i===1?1.25:1,h:1,...(i===1?{w2:1.5,h2:1,x2:0,y2:0}:{}),color:'alpha'}));
 const definition={vendorProductId:0x12345678};const theme={alpha:{c:'#123456',t:'#ffffff'}};const macros=[];const dict={basicKeyToByte:{},byteToKey:{}};const dispatch=()=>{};
 const utils={getScale:scale,getComboKeyProps:combo,CSSVarObject:{keyWidth:52,keyHeight:54,keyXSpacing:2,keyYSpacing:2},KeycapMetric:{keyXSpacing:2,keyWidth:52,keyYSpacing:2,keyHeight:54},calculateKeyboardFrameDimensions:()=>{geometryCalls++;return {width:83,height:1}},calculatePointPosition:k=>[k.x,k.y],getKeyboardRowPartitions:()=>({rowMap:{}}),getKeyId:k=>String(k.col),getMeshName:k=>String(k.col),getLabel:code=>({label:'synthetic-'+code,key:String(code),size:1,offset:[0,0]})};
 const helpers=evaluate(overrides.helper||read('components/n-links/key-group.ts'),{require:n=>n==='@the-via/reader'?{getBoundingBox:k=>({xStart:k.x,yStart:k.y})}:n==='src/utils/keyboard-rendering'?utils:{}});
 const Keycap=React.memo(props=>{renders[props.idx]=(renders[props.idx]||0)+1;return React.createElement('button',{idx:props.idx,selected:props.selected,scale:props.scale,label:props.label.label})},shallowEqual);
 const hooks={useAppDispatch:()=>dispatch,useAppSelector:fn=>fn()};
 const imports={react:{default:React,...React},'react/jsx-runtime':require('react/jsx-runtime'),'src/store/definitionsSlice':{getBasicKeyToByte:()=>dict},'src/store/hooks':hooks,'src/store/keymapSlice':{getSelectedKey:()=>selected},'src/store/macrosSlice':{getExpressions:()=>macros},'src/store/settingsSlice':{getHostKeyboardLayout:()=> 'synthetic',getSelectedTheme:()=>theme},'src/utils/keymap-extras':{keymapExtras:{}},'src/utils/color-math':{},'src/utils/keyboard-rendering':utils,'src/utils/use-skip-font-check':{useSkipFontCheck:()=>true},'styled-components':{default:{div:()=> 'div'}},'../n-links/key-group':helpers,'./case':{CaseInsideBorder:1},'./unit-key/keycap':{Keycap}};
 const {KeyGroup}=jsxModule(overrides.group||read('components/two-string/key-group.tsx'),imports);
 let props={keys,definition,matrixKeycodes:Array(83).fill(4),pressedKeys:{},selectable:true};let view;act(()=>{view=create(React.createElement(KeyGroup,props))});
 const result={mount:counts()};selected=0;act(()=>view.update(React.createElement(KeyGroup,props)));result.firstSelection=counts()-result.mount;
 const before=counts();selected=1;act(()=>view.update(React.createElement(KeyGroup,props)));result.moveSelection=counts()-before;
 assert.equal(view.root.findAllByType('button').filter(x=>x.props.selected).length,1);
 const old=view.root.findAllByType('button')[2].props.label;props={...props,matrixKeycodes:Array(83).fill(5)};act(()=>view.update(React.createElement(KeyGroup,props)));assert.notEqual(view.root.findAllByType('button')[2].props.label,old);
 const beforePress=counts();props={...props,pressedKeys:{0:1}};act(()=>view.update(React.createElement(KeyGroup,props)));result.singlePress=counts()-beforePress;
 result.geometryCalls=geometryCalls;result.scale=Array.from(view.root.findAllByType('button')[1].props.scale);act(()=>view.unmount());return result;
}
module.exports={probe};
if(require.main===module){
 test('selection changes invalidate only affected keycaps and layer labels still update',{skip:!available || !read('components/two-string/key-group.tsx').includes('const comboProps')},()=>{
  const p=probe();assert.equal(p.mount,83);assert.equal(p.firstSelection,1);assert.equal(p.moveSelection,2);assert.equal(p.singlePress,1);assert.equal(p.geometryCalls,0);assert.deepEqual(p.scale,[1,1,1]);
 });
 test('resizing changes only the canvas transform when key geometry is unchanged',{skip:!available},()=>{
  let bounds=0,groups=0;const dims={width:1000,height:500},keys=[{}],keymap=[4];
  const imports={react:{default:React,...React},'react/jsx-runtime':require('react/jsx-runtime'),'react-redux':{shallowEqual},'styled-components':{default:{div:()=> 'div'}},'src/utils/keyboard-rendering':{calculateKeyboardFrameDimensions:()=>{bounds++;return {width:4,height:1}},CSSVarObject:{keyWidth:52,keyHeight:54,keyXSpacing:2,keyYSpacing:2}},'./case':{Case:()=>null},'./key-group':{KeyGroup:()=>{groups++;return null}},'./matrix-lines':{MatrixLines:()=>null}};
  const {KeyboardCanvas}=jsxModule(read('components/two-string/keyboard-canvas.tsx'),imports);let view;const props={containerDimensions:dims,keys,matrixKeycodes:keymap,definition:{matrix:{rows:1,cols:1}}};act(()=>{view=create(React.createElement(KeyboardCanvas,props))});const initial=view.toJSON().props.style.transform;
  act(()=>view.update(React.createElement(KeyboardCanvas,{...props,containerDimensions:{width:100,height:500}})));assert.notEqual(view.toJSON().props.style.transform,initial);assert.equal(bounds,1);assert.equal(groups,1);act(()=>view.unmount());
 });
}
