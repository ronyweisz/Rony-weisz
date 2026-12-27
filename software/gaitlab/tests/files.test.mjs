import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {writeFileSync,mkdtempSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {sha256,zip,unzip,xlsx} from '../js/files.js';
test('sha256 equals the system one for every padding case and across pieces',async()=>{
  for(const n of [0,1,55,56,63,64,65,1000,4194304,4194304+77]){
    const b=Buffer.alloc(n,i=>0);for(let i=0;i<n;i+=7)b[i]=i*31;
    assert.equal(await sha256(new Blob([b])),createHash('sha256').update(b).digest('hex'),String(n));
  }
});
test('zip opens in Python and in our own reader',async()=>{
  const d=mkdtempSync(tmpdir()+'/gl'),z=await zip([['a/עברית.csv','x,y\n1,2'],['v.bin',new Blob([new Uint8Array(5e6).fill(7)])]]);
  writeFileSync(d+'/a.zip',Buffer.from(await z.arrayBuffer()));
  const out=execFileSync('python3',['-I','-c',`import zipfile;z=zipfile.ZipFile(r'${d}/a.zip');print(z.testzip(),len(z.read('v.bin')),z.read('a/עברית.csv').decode())`]).toString();
  assert.match(out,/None 5000000 x,y/);
  assert.equal(await (await unzip(z))[0][1].text(),'x,y\n1,2');
});
