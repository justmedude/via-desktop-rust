/* Minimal WebHID adapter for VIA's existing transport. Raw USB stays in Rust. */
(() => {
  const invoke = (...args) => {
    const work = () => window.__TAURI__.core.invoke(...args);
    const profiler = window.__viaStartupProfile;
    return profiler ? profiler.native(args[0], args[1], work) : work();
  };

  const cache = new Map();
  class NativeDevice extends EventTarget {
    constructor(info) {
      super();
      Object.assign(this, info);
      this.__path = info.path;
      this.opened = false;
      this.collections = [{ usagePage: 0xff60, usage: 0x61 }];
    }
    async open() { await invoke('hid_open', {path: this.path}); this.opened = true; }
    async close() { await invoke('hid_close', {path: this.path}); this.opened = false; }
    async forget() { await this.close(); }
    async readKeymap(offset, size) {
      try {
        const reports = await invoke('hid_read_keymap', {path:this.path, offset, size});
        const bytes = [];
        for (const report of reports) {
          if (report[0] === 0x16) {
            const event = new Event('inputreport');
            Object.assign(event, {device:this, reportId:0, data:new DataView(Uint8Array.from(report).buffer)});
            this.dispatchEvent(event);
          } else {
            bytes.push(...report.slice(4, 4 + report[3]));
          }
        }
        this.opened = true;
        return bytes;
      } catch (error) {
        this.opened = false;
        throw new Error(String(error));
      }
    }
    async sendReport(reportId, data) {
      if (reportId !== 0) throw new Error('VIA requires report ID 0');
      try {
        const reports = await invoke('hid_exchange', {path:this.path, data:Array.from(new Uint8Array(data.buffer, data.byteOffset, data.byteLength))});
        for (const bytes of reports) {
          const event = new Event('inputreport');
          Object.assign(event, {device:this, reportId:0, data:new DataView(Uint8Array.from(bytes).buffer)});
          this.dispatchEvent(event);
        }
      } catch (error) {
        this.opened = false;
        throw new Error(String(error));
      }
    }
  }
  class NativeHID extends EventTarget {
    async getDevices() {
      const devices = await invoke('hid_list');
      const result = devices.map(info => {
        if (!cache.has(info.path)) cache.set(info.path, new NativeDevice(info));
        return cache.get(info.path);
      });
      const paths = new Set(devices.map(d=>d.path));
      for (const [path,device] of cache) if (!paths.has(path)) {
        device.opened=false;cache.delete(path);
        const event=new Event('disconnect');Object.assign(event,{device});this.dispatchEvent(event);
      }
      return result;
    }
    async requestDevice({filters=[]}={}) {
      return (await this.getDevices()).filter(d=>!filters.length||filters.some(f=>(f.usagePage===undefined||f.usagePage===0xff60)&&(f.usage===undefined||f.usage===0x61)&&(f.vendorId===undefined||f.vendorId===d.vendorId)&&(f.productId===undefined||f.productId===d.productId)));
    }
  }
  const hid = new NativeHID();
  Object.defineProperty(navigator,'hid',{value:hid});
  // Share concurrent discovery requests and cache results briefly: the upstream UI
  // may request the same device list several times during one reload.
  let discovery;
  let lastDiscovery = -Infinity;
  let discovered = [];
  const discover = hid.getDevices.bind(hid);
  hid.getDevices = async () => {
    if (discovery) return discovery;
    if (Date.now() - lastDiscovery < 1000) return discovered;
    discovery = discover().then(devices => {
      discovered = devices;
      lastDiscovery = Date.now();
      return devices;
    }).finally(() => { discovery = undefined; });
    return discovery;
  };
  let known = new Set();
  let timer;
  let scanning = false;
  let rescan = false;
  let stableScans = 0;
  const scan = async () => {
    clearTimeout(timer);
    if (scanning) { rescan = true; return; }
    scanning = true;
    try {
      const ds = await hid.getDevices();
      const paths = new Set(ds.map(d => d.path));
      const changed = paths.size !== known.size || [...paths].some(p => !known.has(p));
      stableScans = changed ? 0 : stableScans + 1;
      for (const device of ds) if (!known.has(device.path)) {
        const e = new Event('connect'); Object.assign(e, {device}); hid.dispatchEvent(e);
      }
      known = paths;
    } catch (e) { console.warn('USB scan failed', e); }
    finally {
      scanning = false;
      // Visible steady state: 5 s; hidden: 15 s. Focus triggers an immediate scan.
      const delay = rescan ? 0 : document.hidden ? 15000 : stableScans >= 2 ? 5000 : 1500;
      rescan = false;
      timer = setTimeout(scan, delay);
    }
  };
  const scanNow = () => { lastDiscovery = -Infinity; stableScans = 0; void scan(); };
  window.addEventListener('focus', scanNow);
  document.addEventListener('visibilitychange', scanNow);
  timer = setTimeout(scan, 1500);
  window.showSaveFilePicker=async({suggestedName='via-export.json'}={})=>({
    name:suggestedName,
    createWritable:async()=>{
      const chunks=[];
      return {
        write:async data=>{chunks.push(data)},
        close:async()=>invoke('save_file',{name:suggestedName,bytes:Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()))}),
        abort:async()=>{chunks.length=0}
      };
    }
  });
  window.addEventListener('error',e=>invoke('diagnostic_report',{report:JSON.stringify({error:e.message})}));
  window.addEventListener('unhandledrejection',e=>invoke('diagnostic_report',{report:JSON.stringify({rejection:String(e.reason)})}));
  setTimeout(()=>invoke('diagnostic_report',{report:JSON.stringify({fontsLoaded:document.fonts.check('bold 16px "Fira Sans"'),title:document.title,hasLayers:document.body.innerText.includes('LAYER'),devices:[...cache.values()].map(d=>({opened:d.opened}))})}),8000);
})();
