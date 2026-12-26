import {consumer,bundle,manifest} from './consumer.mjs'
import {execFileSync} from 'node:child_process'
import {readFileSync as read,writeFileSync as write,cpSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {chromium,firefox,webkit} from 'playwright'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import ts from 'typescript'
const report={}
await consumer(async(dir,npm)=>{
  cpSync('examples',join(dir,'examples'),{recursive:true})
  const imports=[],sources={}
  for(const entry of manifest){
    const id=entry.name.split('/')[1],pkg=join(dir,'node_modules',entry.name)
    const meta=JSON.parse(read(join(pkg,'package.json')))
    const code=read('examples/'+id+(id==='flow'?'.tsx':'.ts'),'utf8').trim()
    const guide=read(join(pkg,'README.md'),'utf8')
    assert(guide.includes(code))
    const commands=guide.split(/\r?\n/).map(line=>line.trim())
    const firstInstall=commands.find(line=>/^npm (?:i|install) /.test(line))
    assert.equal(firstInstall,'npm i '+entry.name)
    assert(commands.some(line=>['npm i ','npm install '].some(prefix=>line===prefix+entry.name+'@latest')))
    assert(guide.includes('https://github.com/quillen-labs/engines/blob/'+entry.tag+'/docs/'+id+'.md'))
    assert(read(join(pkg,'CHANGELOG.md'),'utf8').includes('## '+entry.version+'\n'))
    assert.equal(meta.repository.url,'git+https://github.com/quillen-labs/engines.git')
    assert.equal(meta.repository.directory,'packages/'+id)
    assert.equal(meta.bugs.url,'https://github.com/quillen-labs/engines/issues')
    if(id==='flow'){
      const css=read(join(pkg,meta.exports['./style.css'].default),'utf8')
      assert(!css.slice(1).includes('\uFEFF'),'Unexpected byte order mark inside Flow CSS')
      assert(!css.includes('@charset'),'Unexpected charset declaration inside Flow CSS')
    }
    for(const [key,paths] of Object.entries(meta.exports)){
      const spec=entry.name+key.slice(1)
      const js=join(pkg,paths.default)
      imports.push('import "'+spec+'"')
      const result=await build({entryPoints:[js],write:false,bundle:true,metafile:true,outdir:'verify',packages:'external',format:'esm'})
      const names=Object.values(result.metafile.outputs).flatMap(o=>o.exports??[])
      const types=read(join(pkg,paths.types),'utf8')
      const tree=ts.createSourceFile('types.d.ts',types,ts.ScriptTarget.Latest)
      const declared=new Set()
      for(const s of tree.statements){
        if(ts.isVariableStatement(s))for(const d of s.declarationList.declarations)declared.add(d.name.text)
        if(ts.isFunctionDeclaration(s)||ts.isClassDeclaration(s))declared.add(s.name.text)
        if(ts.isExportAssignment(s))declared.add('default')
      }
      assert.deepEqual([...declared].sort(),names.sort(),spec+' declaration parity')
    }
    sources[id]=await bundle(dir,code)
    report[id]={version:entry.version,sha256:entry.sha256,exports:Object.keys(meta.exports).length,example:sources[id].bytes,browsers:[]}
  }
  write(join(dir,'exports.ts'),imports.join('\n'))
  write(join(dir,'tsconfig.json'),JSON.stringify({compilerOptions:{strict:true,noEmit:true,jsx:'react-jsx',module:'ESNext',moduleResolution:'Bundler',target:'ES2022',noUncheckedSideEffectImports:true},include:['examples','exports.ts']}))
  try {execFileSync(process.execPath,[resolve('node_modules/typescript/bin/tsc'),'--pretty','false'],{cwd:dir})}
  catch(e){console.error(e.stdout?.toString());throw e}
  console.log('Verified all export declarations and TypeScript examples')
  for(const engine of [chromium,firefox,webkit]){
    const browser=await engine.launch()
    try {
      for(const [id,artifact] of Object.entries(sources)){
        const page=await browser.newPage({serviceWorkers:'block'})
        page.setDefaultTimeout(9000)
        const errors=[]
        page.on('pageerror',e=>{errors.push(e.message);console.error(id,e.message)})
        await page.route('**/*',route=>{
          if(route.request().url()==='https://test.invalid/')return route.fulfill({contentType:'text/html',body:'<!doctype html><div id="editor" style="height:420px"></div>'})
          errors.push(route.request().url())
          return route.abort()
        })
        await page.goto('https://test.invalid/')
        await page.context().setOffline(true)
        await page.addStyleTag({content:artifact.css})
        await page.addScriptTag({content:artifact.js})
        if(id==='draw'){
          await page.waitForSelector('canvas')
          await page.keyboard.press('Tab')
          assert(await page.evaluate(()=>{
            const root=document.activeElement
            return root.matches('.qd:focus-visible') && getComputedStyle(root).outlineStyle!=='none' &&
              parseFloat(getComputedStyle(root).outlineWidth)>=2
          }),'Draw must show keyboard focus on entry')
          assert(await page.evaluate(async()=>{
            const e=window.demo.editor
            const item={id:'a',type:'rectangle',points:[[10,10],[80,60]],stroke:'#112233',fill:'none',width:2}
            e.execute({type:'add',elements:[item]})
            const ok=e.getScene().elements.length===1 && e.undo() && e.redo() && (await e.exportScene()).size>0
            e.destroy()
            return ok
          }))
        }else if(id==='text'){
          await page.locator('.ProseMirror').fill('A midnight crossing')
          assert(await page.evaluate(()=>{const e=window.demo.editor,ok=e.getHTML().includes('midnight');e.destroy();return ok}))
        }else{
          await page.locator('.qf-canvas__node').first().waitFor()
          assert(await page.locator('.qf-canvas').first().evaluate(el=>{
            const style=getComputedStyle(el)
            return style.display==='flex' && style.flexDirection==='column' && el.clientHeight>0
          }),'Flow must retain the leading canvas rule after bundling')
          assert((await page.locator('.qf-canvas__node').first().textContent()).includes('Ferry'))
          await page.evaluate(()=>window.demo.root.unmount())
        }
        assert.deepEqual(errors,[])
        report[id].browsers.push(engine.name())
        await page.close()
        console.log(id,engine.name(),'offline example passed')
      }
    }finally{await browser.close()}
  }
  write('dist/verification.json',JSON.stringify(report,null,2)+'\n')
})
