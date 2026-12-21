import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync as read, writeFileSync as write, rmSync } from 'node:fs'
import { resolve, join, dirname, basename } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { build } from 'esbuild'
import { gzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
export const manifest = JSON.parse(read('dist/manifest.json'))
export const tools = JSON.parse(read('package.json')).devDependencies
export const sha = bytes=>createHash('sha256').update(bytes).digest('hex')
export async function consumer(run, versions={}) {
  const dir=mkdtempSync(join(tmpdir(),'quillen-check-'))
  try {
    const deps=Object.fromEntries(['react','react-dom','@types/react','@types/react-dom','react-icons','html-to-image'].map(k=>[k,versions[k]||tools[k]]))
    assert.equal(manifest.length,3)
    for(const entry of manifest) {
      const file=resolve('dist',entry.filename)
      assert.equal(sha(read(file)),entry.sha256,entry.name)
      deps[entry.name]='file:'+file.replaceAll('\\','/')
    }
    write(join(dir,'package.json'),JSON.stringify({name:'engine-review',type:'module',private:true,dependencies:deps}))
    const npm=(...args)=>execFileSync(process.execPath,[process.env.npm_execpath,...args],{cwd:dir,encoding:'utf8',timeout:180000})
    npm('install','--ignore-scripts','--no-fund','--no-audit','--prefer-offline','--fetch-retries=1')
    const lock=JSON.parse(read(join(dir,'package-lock.json'))).packages
    for(const entry of manifest) {
      const key='node_modules/'+entry.name,pkg=join(dir,key)
      assert.equal(lock[key].integrity,entry.integrity)
      const meta=JSON.parse(read(join(pkg,'package.json')))
      assert.equal(meta.version,entry.version)
      assert.equal(meta.license,'MIT')
      assert.equal(meta.name,entry.name)
      assert.equal(meta.private,undefined)
      assert.equal(meta.scripts,undefined)
      for(const path of ['LICENSE','THIRD-PARTY-NOTICES.txt','README.md','CHANGELOG.md'])
        assert.deepEqual(read(join(pkg,path)),read(join('packages',entry.name.split('/')[1],path)))
    }
    await run(dir,npm)
  } finally {
    if(dirname(resolve(dir))===resolve(tmpdir()) && /^quillen-check-[a-zA-Z0-9]{6}$/.test(basename(dir)))
      rmSync(dir,{recursive:true,force:true,maxRetries:3})
  }
}
export async function bundle(dir,contents,loader='tsx',format='iife') {
  const result=await build({stdin:{resolveDir:dir,contents,loader},bundle:true,format,loader:{'.woff2':'dataurl'},
    globalName:format==='iife'?'demo':undefined,jsx:'automatic',write:false,outfile:'index.js',
    target:'es2022',minify:true,define:{'process.env.NODE_ENV':'"production"'},legalComments:'inline'})
  const out={}
  for(const f of result.outputFiles)out[f.path.split('.').at(-1)]=f.text
  out.bytes=Object.fromEntries(['js','css'].filter(k=>out[k]).map(k=>[k,{raw:Buffer.byteLength(out[k]),gzip:gzipSync(out[k]).length}]))
  return out
}
