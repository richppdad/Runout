// Keep React and Three in separate scripts for the offline integration harness.
import {build} from 'vite'
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
const read=file=>readFileSync(file,'utf8')
const inline=(file,mime)=>'data:'+mime+';base64,'+readFileSync(file).toString('base64')
const assets={}
for(const [dir,mime] of [['covers','image/jpeg'],['materials','image/webp'],['environment','model/gltf-binary']]){
  for(const f of readdirSync('public/'+dir).sort()){
    if(!/\.(jpg|webp|glb)$/.test(f))continue
    assets[dir+'/'+f]=inline('public/'+dir+'/'+f,mime)
  }
}
const [{output}]=await build({
  configFile:false,publicDir:false,logLevel:'error',
  build:{
    write:false,minify:false,lib:{entry:'src/main.js',formats:['iife'],name:'Runout'},
    rollupOptions:{external:['react','react-dom/client','three'],
      output:{globals:{react:'React','react-dom/client':'ReactDOM',three:'THREE'}}}
  }
})
const app=output.find(i=>i.type==='chunk').code
const css=output.find(i=>i.fileName.endsWith('.css')).source.replaceAll(/\/materials\/[\w-]+\.webp/g,url=>assets[url.slice(1)])
if(/url\(['"]?(?!data:)[^'")]*\.(webp|woff2?)/.test(css))throw Error('External CSS asset')
const script=text=>'<script>'+text.replaceAll(/<\/script/gi,'<\\/script')+'</script>'
const libs=['react/umd/react.production.min.js','react-dom/umd/react-dom.production.min.js']
const [three]=await build({
  configFile:false,publicDir:false,logLevel:'error',
  build:{write:false,lib:{entry:'node_modules/three/build/three.module.js',formats:['iife'],name:'THREE'}}
})
const js=libs.map(file=>script(read('node_modules/'+file))).join('\n')+
  script(three.output[0].code)+script('(()=>{const __RUNOUT_ASSETS__='+JSON.stringify(assets)+';\n'+app+'})()')
const notices=['react','react-dom','three','@fontsource/lora','@fontsource/pt-sans'].map(name=>name+'\n'+read('node_modules/'+name+'/LICENSE')).join('\n\n')+'\n\nRaleway Regular (Fontsource 5.3.1)\n'+read('src/fonts/Raleway-OFL.txt')
const template=read('index.html')
const entry='<script type="module" src="/src/main.js"></script>'
if(template.split(entry).length!==2||!app.includes('__RUNOUT_ASSETS__'))throw Error('Missing entry or asset resolver')
const html=template.replace('</head>',()=>'<style>'+css+'</style></head>').replace(entry,()=>js)
  .replace('</body>',()=>'<template id="licenses">'+notices.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</template></body>')
const outputFile=process.argv[2]||'Runout-Continuous-Shelf.html'
writeFileSync(outputFile,html)
console.log(outputFile+' · '+Object.keys(assets).length+' embedded covers and materials')
