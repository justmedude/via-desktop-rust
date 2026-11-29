const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'../.frontend');
let ts;try{ts=require(root+'/node_modules/typescript')}catch{}
test('direct palette hex matches Three.js for every 8-bit hue/saturation pair',{skip:!ts},()=>{
 const exports={};
 const source=fs.readFileSync(root+'/src/utils/color-math.ts','utf8');
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,require:()=>({THEMES:{}})});
 const {Color}=require(root+'/node_modules/three');
 for(let hue=0;hue<256;hue++)for(let sat=0;sat<256;sat++){
  assert.equal(exports.getHex({hue,sat}),'#'+new Color(exports.getRGB({hue,sat})).getHexString(),`hue=${hue}, sat=${sat}`);
 }
});
