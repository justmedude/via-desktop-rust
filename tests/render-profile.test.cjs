const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
test('profiling counts work without transmitting drawn text and resets each interval',()=>{
 let sample,now=0;const reports=[];
 class Context{fillText(text){return text.length}}
 const window={requestAnimationFrame:fn=>{fn(0);return 1},__TAURI__:{core:{invoke:(command,args)=>reports.push(JSON.parse(args.report))}}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../scripts/render-profile.js'),'utf8'),{window,CanvasRenderingContext2D:Context,performance:{now:()=>now},document:{hidden:false,querySelectorAll:()=>[{},{}]},setInterval:fn=>sample=fn});
 assert.equal(new Context().fillText('synthetic private label'),23);window.requestAnimationFrame(()=>{});now=5000;sample();
 assert.equal(reports[0].labelPaints,1);assert.equal(reports[0].animationCallbacks,1);assert.equal(reports[0].canvases,2);
 assert.ok(!JSON.stringify(reports).includes('synthetic'));now=10000;sample();assert.equal(reports[1].labelPaints,0);assert.equal(reports[1].animationCallbacks,0);
});
