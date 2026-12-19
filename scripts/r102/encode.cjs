const path=require('node:path')
const sharp=require('sharp')
const folder=process.argv[2]
sharp(path.join(folder,'Dusk-0001.png')).removeAlpha().jpeg({quality:97,chromaSubsampling:'4:4:4',mozjpeg:true}).toFile(path.join(folder,'Dusk.jpg')).then(console.log)
