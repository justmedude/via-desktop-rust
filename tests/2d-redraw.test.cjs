const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'../.frontend');
function profileRedraw(){
 const source=fs.readFileSync(root+'/src/components/two-string/unit-key/keycap.tsx','utf8');
 const start=source.indexOf('  const redraw = React.useCallback');
 const end=source.indexOf('  // Set Z',start);
 let paints=0,listener,slots=[],index=0,pending=[];
 const changed=(a,b)=>!a||a.length!==b.length||a.some((v,i)=>!Object.is(v,b[i]));
 const effect=(fn,deps)=>{let i=index++;if(changed(slots[i],deps)){slots[i]=deps;pending.push(fn)}};
 const React={useCallback:(fn,deps)=>{let i=index++;if(!slots[i]||changed(slots[i].deps,deps))slots[i]={fn,deps};return slots[i].fn},useRef:v=>{let i=index++;return slots[i]||(slots[i]={current:v})}};
 const context={React,useEffect:effect,canvasRef:{current:{}},color:{t:'#000',c:'#fff'},label:{label:'A'},skipFontCheck:false,textureWidth:1,textureHeight:1,scale:[1,1],shouldRotate:false,paintKeycap:()=>{paints++},setOverflowsTexture:()=>{},document:{fonts:{check:()=>true,ready:Promise.resolve(),addEventListener:(_,fn)=>listener=fn,removeEventListener:()=>{}}},hasPainted:{current:false}};
 function render(update={}){Object.assign(context,update);index=0;pending=[];vm.runInNewContext("{\n"+source.slice(start,end)+"\n}",context);pending.forEach(fn=>fn());return paints}
 const results={};results.mount=render();
 results.selection=render();
 results.sameLabelNewObject=render({label:{label:'A'}});
 results.resize=render({scale:[.8,.8]});
 results.backgroundOnly=render({color:{t:'#000',c:'#aaa'}});
 results.changedLabel=render({label:{label:'B'}});
 results.textColor=render({color:{t:'#123',c:'#aaa'}});
 results.textureSize=render({textureWidth:1.5});
 listener();results.fontCompletion=paints;
 results.topBottom=render({label:{topLabel:'!',bottomLabel:'1',offset:[0,0]}});
 results.offset=render({label:{topLabel:'!',bottomLabel:'1',offset:[1,0]}});
 results.center=render({label:{centerLabel:'Shift',label:'Shift',size:1}});
 results.size=render({label:{centerLabel:'Shift',label:'Shift',size:.8}});
 return results;
}
module.exports={profileRedraw};
if(require.main===module){
 const enabled=fs.existsSync(root+'/src/components/two-string/unit-key/keycap.tsx')&&fs.readFileSync(root+'/src/components/two-string/unit-key/keycap.tsx','utf8').includes('    label,\n    color && color.t,');
 test('2D keycaps skip unchanged artwork and repaint all visual inputs',{skip:!enabled},()=>{
  assert.deepEqual(profileRedraw(),{mount:1,selection:1,sameLabelNewObject:2,resize:2,backgroundOnly:2,changedLabel:3,textColor:4,textureSize:5,fontCompletion:6,topBottom:7,offset:8,center:9,size:10});
 });
}
