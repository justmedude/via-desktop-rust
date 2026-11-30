const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
function setup(){
 let time=0;const pending={current:false};const reports=[];const location={pathname:'/'};
 class Context{fillText(text){time+=2;return text.length}}
 const window={__TAURI_INTERNALS__:{invoke:async(command,args)=>{time+=3;return args}},__TAURI__:{core:{invoke:async(command,{report})=>reports.push(JSON.parse(report))}}};
 const history={pushState:(_,__,path)=>{location.pathname=path},replaceState:(_,__,path)=>{location.pathname=path}};
 const document={hidden:false,fonts:{ready:Promise.resolve()},querySelectorAll:selector=>selector==='canvas'?Array(7):pending.current?[{getClientRects:()=>[{}]}]:[],querySelector:()=>({querySelectorAll:()=>Array(3)})};
 vm.runInNewContext(fs.readFileSync(require.resolve('../scripts/startup-profile.js'),'utf8'),{window,CanvasRenderingContext2D:Context,performance:{now:()=>time},document,history,location,requestAnimationFrame:fn=>{time+=16;fn()},setTimeout:fn=>{time+=10;fn()}});
 return {window,reports,Context,history,pending,advance:n=>{time+=n}};
}
test('startup profiler preserves results/errors and emits aggregate allowlisted fields only',async()=>{
 const {window,reports,Context,advance}=setup();const p=window.__viaStartupProfile;
 const secret={path:'synthetic-private-device',data:['synthetic-private-keymap']};
 assert.equal(await p.measure('discovery',async()=>{advance(5);return 42}),42);
 const error=Error('synthetic-private-error');await assert.rejects(p.measure('protocol',async()=>{throw error}),e=>e===error);
 assert.equal(p.measureSync('keymapDecode',()=>{advance(1);return 9}),9);
 await p.measure('synthetic-private-phase',async()=>{});
 assert.deepEqual(await p.native('hid_read_keymap',{...secret,size:112},()=>window.__TAURI_INTERNALS__.invoke('hid_read_keymap',{...secret,size:112})),{...secret,size:112});
 new Context().fillText('synthetic-private-label');await p.ready();await p.ready();
 assert.equal(reports.length,1);const r=reports[0];assert.equal(r.kind,'startup');assert.equal(r.phases.discovery.totalMs,5);assert.equal(r.phases.protocol.failures,1);assert.equal(r.bridge.hid_read_keymap.calls,1);assert.equal(r.keymapUsbRequests,4);assert.equal(r.textPaintCalls,1);assert.equal(r.textPaintMs,2);
 assert.ok(!JSON.stringify(r).includes('synthetic-private'));
 await p.measure('discovery',async()=>advance(20));assert.equal(r.phases.discovery.calls,1);
});
test('route measurements distinguish first visits and revisits without logging history state',async()=>{
 const {window,reports,history}=setup();await window.__viaStartupProfile.ready();
 history.pushState({private:'synthetic-private'},'', '/test');await new Promise(setImmediate);
 history.pushState(null,'','/');await new Promise(setImmediate);
 history.pushState(null,'','/test');await new Promise(setImmediate);
 const routes=reports.filter(r=>r.kind==='route');assert.equal(routes.length,3);assert.deepEqual(routes.map(r=>r.firstVisit),[true,false,false]);assert.ok(routes.every(r=>r.routeCanvases===3));assert.ok(!JSON.stringify(routes).includes('synthetic-private'));
});

test('route readiness waits for visible panel loading to finish',async()=>{
 const {window,reports,history,pending}=setup();await window.__viaStartupProfile.ready();pending.current=true;history.pushState(null,'','/test');assert.equal(reports.filter(r=>r.kind==='route').length,0);pending.current=false;await new Promise(setImmediate);const route=reports.find(r=>r.kind==='route');assert.equal(route.panelLoading,false);assert.equal(route.route,'/test');
});
