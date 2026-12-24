// Invoked only as a disposable worker. No host functions, filesystem or module
// loader are registered in the guest. Nothing returned by the guest is evaluated here.
import { readFileSync } from 'node:fs'
import { QuickJS } from 'quickjs-wasi'

const payload = JSON.parse(readFileSync(0, 'utf8'))
const wasm = readFileSync(new URL(import.meta.resolve('quickjs-wasi/quickjs.wasm')))
// The subprocess deadline covers WASM startup. Charge the shorter guest
// budget to evaluation only, even under concurrent host builds.
let until = Infinity
using vm = await QuickJS.create({
  wasm,
  memoryLimit: 12 * 1024 * 1024,
  interruptHandler: () => performance.now() > until,
})
const args = JSON.stringify(JSON.stringify(payload.data))
const code = `(() => {
 "use strict";
 const {input,items,state,settings,store}=JSON.parse(${args});
 const run=()=>{ ${payload.body}\n };
 const value=run();
 if (value && typeof value.then==='function') throw Error('sync only');
 return JSON.stringify({value:value??null,store})
})()`
until = performance.now() + 120
using result = vm.evalCode(code)
process.stdout.write(result.toString())
