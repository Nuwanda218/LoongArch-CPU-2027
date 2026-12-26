/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/explicit-function-return-type */
// Run with electron scripts/build-icons.cjs after editing the workbench logo.
const { app, BrowserWindow } = require('electron')
const { readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

const root = join(__dirname, '..')
const sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]

async function rasterize(src, dimensions) {
  const image = new Image()
  image.src = src
  await image.decode()
  const canvas = document.createElement('canvas')
  return dimensions.map((size) => {
    canvas.width = canvas.height = size
    canvas.getContext('2d').drawImage(image, 0, 0, size, size)
    return canvas.toDataURL('image/png').split(',')[1]
  })
}

async function build() {
  const svg = readFileSync(join(root, 'src/renderer/src/assets/temu.svg'))
  const src = 'data:image/svg+xml;base64,' + svg.toString('base64')
  const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
  await window.loadURL('about:blank')
  const frames = await window.webContents.executeJavaScript(
    `(${rasterize.toString()})('${src}', ${JSON.stringify(sizes)})`
  )
  const images = frames.map((frame) => Buffer.from(frame, 'base64'))

  // ICO directory followed by one PNG per size. A dimension of 0 denotes 256 px.
  const directory = Buffer.alloc(6 + 16 * sizes.length)
  directory.writeUInt16LE(1, 2)
  directory.writeUInt16LE(images.length, 4)
  let offset = directory.length
  images.forEach((image, index) => {
    const entry = 6 + index * 16
    directory[entry] = directory[entry + 1] = sizes[index] % 256
    directory.writeUInt16LE(1, entry + 4)
    directory.writeUInt16LE(32, entry + 6)
    directory.writeUInt32LE(image.length, entry + 8)
    directory.writeUInt32LE(offset, entry + 12)
    offset += image.length
  })
  writeFileSync(join(root, 'build/icon.ico'), Buffer.concat([directory, ...images]))
  writeFileSync(join(root, 'resources/icon.png'), images.at(-1))
}

app
  .whenReady()
  .then(build)
  .then(
    () => app.quit(),
    (error) => {
      console.error(error)
      app.exit(1)
    }
  )
