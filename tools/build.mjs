import { readFileSync as read, writeFileSync as write, mkdirSync, readdirSync, cpSync, mkdtempSync, renameSync } from 'node:fs'
import { join, relative } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { transform } from 'esbuild'
import { compile } from 'sass'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const json = x => JSON.stringify(x,null,2)+'\n'
const hash = (file,alg='sha256') => createHash(alg).update(read(file)).digest(alg==='sha512'?'base64':'hex')
mkdirSync('dist',{recursive:true})
const stage = mkdtempSync('dist/build-')
const manifest = []
for (const id of ['draw','text','flow']) {
  const src = 'packages/'+id, dir = join(stage,id)
  const pkg = JSON.parse(read(src+'/package.json'))
  assert(pkg.private && pkg.license==='MIT' && pkg.name==='@quillen-labs/'+id)
  const outputs = new Set(['package.json'])
  function put(path,data) {
    const target = join(dir,path)
    mkdirSync(join(target,'..'),{recursive:true})
    write(target,data)
    outputs.add(path)
  }
  for(const name of ['LICENSE','THIRD-PARTY-NOTICES.txt','README.md','CHANGELOG.md']) put(name,read(src+'/'+name))
  const entries = {}
  for(const [key,path] of Object.entries(pkg.exports)) {
    const js = path.replace(/\.jsx$/,'.js').replace(/\.scss$/,'.css')
    const dts = js.endsWith('.css')?'./style.d.ts':js.replace(/\.js$/,'.d.ts')
    entries[key]={types:dts,default:js}
  }
  for(const f of readdirSync(src,{recursive:true,withFileTypes:true})) {
    if(!f.isFile())continue
    const path = relative(src,join(f.parentPath,f.name)).replaceAll('\\','/')
    if(!/^(?:src\/[\w.]+\.(?:js|css)|[\w.]+\.d\.ts|src\/[\w.]+\.d\.ts)$/.test(path) &&
       !(id==='flow' && /^(?:[\w.]+\.(?:js|jsx)|schema\/[\w-]+\.json)$/.test(path)))continue
    const file=read(src+'/'+path)
    if(path.endsWith('.jsx')){
      const code=file.toString().replace(/^import ['"][^'"]+\.(?:s?css)['"];?$/gm,'')
      const result=await transform(code,{loader:'jsx',jsx:'automatic',format:'esm',target:'es2022',legalComments:'inline'})
      put(path.slice(0,-1),result.code)
    }else put(path,file)
  }
  if(id==='flow') {
    const base=read(require.resolve('@xyflow/react/dist/style.css'),'utf8')
    // A Sass BOM in the middle of the file changes the next CSS selector.
    const themes=compile(src+'/themes.scss',{style:'compressed',charset:false}).css
    put('themes.css',base+'\n'+themes)
    entries['./style.css']=entries['./themes']
  }
  put('style.d.ts','export {}\n')
  for(const target of Object.values(entries))for(const p of Object.values(target))assert(outputs.has(p.slice(2)),p)
  delete pkg.private
  pkg.exports=entries
  pkg.main=entries['.'].default
  pkg.types=entries['.'].types
  pkg.sideEffects=['**/*.css',...(id==='flow'?['./layout.worker.js']:[])]
  pkg.files=[...outputs].filter(f=>f!=='package.json').sort()
  put('package.json',json(pkg))
  for (const f of outputs) {
    const s=read(join(dir,f),'utf8')
    assert(!/[A-Z]:[\\/]Users[\\/]|BEGIN [A-Z ]*PRIVATE KEY|npm_[A-Za-z0-9]{32,}|sourceMappingURL=(?!data:)/i.test(s),f)
  }
  const [pack]=JSON.parse(execFileSync(process.execPath,[process.env.npm_execpath,'pack','--json','--ignore-scripts','--pack-destination','..'],{cwd:dir,encoding:'utf8'}))
  const files=pack.files.map(f=>f.path).sort()
  assert.deepEqual(files,[...outputs].sort())
  const archive=join(stage,pack.filename)
  const record={name:pkg.name,version:pkg.version,tag:id+'-v'+pkg.version,homepage:pkg.homepage,filename:pack.filename,
    bytes:pack.size,sha256:hash(archive),integrity:'sha512-'+hash(archive,'sha512'),files}
  assert.equal(record.integrity,pack.integrity)
  manifest.push(record)
  console.log(record.name,record.version,record.sha256)
}
for(const {filename} of manifest) cpSync(join(stage,filename),join('dist',filename))
write(join(stage,'manifest.json'),json(manifest))
renameSync(join(stage,'manifest.json'),'dist/manifest.json')
