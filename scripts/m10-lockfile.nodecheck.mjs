import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = name => readFileSync(new URL('../'+name, import.meta.url),'utf8');
const manifest = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
function verify(p,l) {
  assert.equal(p.engines?.node, '>=24');
  assert.equal(l.lockfileVersion, 3); const root = l.packages['']; assert.equal(root.name,p.name); assert.equal(root.version,p.version); assert.deepEqual(root.engines,p.engines);
  for (const group of ['dependencies','devDependencies','optionalDependencies']) {
    const actual = root[group] ?? {};
    assert.deepEqual(actual,p[group] ?? {},group);
  }
}
test('manifest matches root lockfile dependency declarations',()=>verify(manifest,lock));
test('rejects changed dependency range',()=>{
  const changed=structuredClone(manifest);
  const name=Object.keys(changed.dependencies)[0];
  changed.dependencies[name]='0.0.0';
  assert.throws(()=>verify(changed,lock));
});
test('rejects removed dependency',()=>{
  const changed=structuredClone(manifest);
  delete changed.dependencies[Object.keys(changed.dependencies)[0]];
  assert.throws(()=>verify(changed,lock));
});
test('rejects missing runtime requirement',()=>{
  const changed=structuredClone(manifest);
  delete changed.engines;
  assert.throws(()=>verify(changed,lock));
});
