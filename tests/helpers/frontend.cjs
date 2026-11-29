const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'../../.frontend');
let ts;try{ts=require(root+'/node_modules/typescript')}catch{}
function evaluate(source,globals={}){
 const exports={};
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports,console,...globals});
 return exports;
}
module.exports={root,available:!!ts,evaluate,read:file=>fs.readFileSync(path.join(root,'src',file),'utf8')};
