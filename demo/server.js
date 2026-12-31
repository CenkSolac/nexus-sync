import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'

const files = new Map([
  ['/', ['index.html','text/html']],
  ['/logo.svg',['logo.svg','image/svg+xml']],
  ['/demo.js',['demo.js','text/javascript']],
  ['/src/index.js',['../src/index.js','text/javascript']]
])
createServer(async (request, response) => {
  const entry = files.get(request.url.split('?')[0])
  if (!entry || request.method !== 'GET') return response.writeHead(404).end()
  try {
    const body = await readFile(new URL(entry[0], import.meta.url))
    response.writeHead(200, {'Content-Type':entry[1]+'; charset=utf-8','Cache-Control':'no-store'})
    response.end(body)
  } catch {
    response.writeHead(500).end()
  }
}).listen(4173,'127.0.0.1',()=>console.log('Nexus Sync · http://127.0.0.1:4173'))
