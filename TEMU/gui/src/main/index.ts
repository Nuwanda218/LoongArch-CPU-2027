import { app, shell, BrowserWindow, ipcMain, nativeTheme, screen } from 'electron'
import { Service } from './temu/service'
import type { Request } from '../shared/backend'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'

const isWindows = process.platform === 'win32'

function createWindow(): void {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize
  const mainWindow = new BrowserWindow({
    width: Math.min(1440, width),
    height: Math.min(900, height),
    backgroundColor: '#1f1f1f',
    show: false,
    autoHideMenuBar: true,
    titleBarStyle: isWindows ? 'hidden' : 'default',
    titleBarOverlay: isWindows && {
      color: '#181818',
      symbolColor: '#cccccc',
      height: 34 // Leave the last pixel of the 35px title bar for its bottom border.
    },
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  if (isWindows) mainWindow.removeMenu()
  const wc = mainWindow.webContents
  let service: Service | undefined
  function dispose(): void {
    void service?.dispose()
    service = undefined
  }
  wc.on('will-navigate', (event) => event.preventDefault())
  wc.on('did-start-navigation', (_e, _url, inPlace, main) => {
    if (main && !inPlace) dispose()
  })
  wc.on('render-process-gone', dispose)
  mainWindow.on('closed', () => {
    ipcMain.removeHandler('temu')
    dispose()
  })
  ipcMain.handle('temu', (e, req: Request) => {
    if (e.sender !== wc || e.senderFrame !== wc.mainFrame) throw Error('非法来源')
    service ??= new Service((event) => {
      if (!wc.isDestroyed()) wc.send('temu-event', event)
    })
    return service.request(req)
  })
  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    if (/^https?:/.test(details.url)) void shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  if (isWindows) nativeTheme.themeSource = 'dark'
  electronApp.setAppUserModelId('org.loongarch.temu.studio')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  createWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
