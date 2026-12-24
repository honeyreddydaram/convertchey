// Runs qpdf (a well-known PDF program) away from the page. A classic worker, because qpdf is not a module.
/* global importScripts, Module */
const said = []; // qpdf writes its messages to the console, so they are collected there
for (const k of ['log', 'warn', 'error']) console[k] = (...t) => said.push(t.join(' '));
importScripts('../../vendor/qpdf/qpdf.js');
self.onmessage = async ({ data: { bytes, password } }) => {
  let secret = new TextEncoder().encode(password); // given as a file, so it can hold any bytes
  const run = async (args) => {
    const q = await Module({ locateFile: () => new URL('../../vendor/qpdf/qpdf.wasm', self.location.href).href, noInitialRun: true });
    q.FS.writeFile('/in.pdf', bytes); q.FS.writeFile('/key', secret); let code; try { code = q.callMain(args); } catch (e) { if (typeof e?.status !== 'number') throw e; code = e.status; }
    return [code, q];
  };
  const why = () => (said.some((t) => /invalid password/i.test(t)) ? 'wrong' : 'damaged');
  try {
    const test = () => run(['--password-file=/key', '--password-mode=bytes', '--is-encrypted', '/in.pdf']);
    let [locked] = await test(); // 0: locked, 2: not locked or not readable
    if (locked !== 0 && why() === 'wrong' && /[^\x00-\x7f]/.test(password) && /^[\x00-\xff]*$/.test(password)) { // older PDFs store letters such as ä as one byte
      said.length = 0; secret = Uint8Array.from(password, (c) => c.charCodeAt(0)); [locked] = await test();
    }
    if (locked !== 0) { self.postMessage({ state: said.some((t) => /invalid password|can't find|unable|error|not a PDF/i.test(t)) ? why() : 'open' }); return; }
    const [code, q] = await run(['--password-file=/key', '--password-mode=bytes', '--decrypt', '/in.pdf', '/out.pdf']);
    if (code !== 0 && code !== 3) { self.postMessage({ state: why() }); return; } // 3 means it worked, with warnings
    const out = q.FS.readFile('/out.pdf'); self.postMessage({ state: 'done', out }, [out.buffer]);
  } catch { self.postMessage({ state: 'failed' }); }
};
