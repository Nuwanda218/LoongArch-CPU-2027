import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { Bridge, BackendEvent } from '../shared/backend'
const api: Bridge = {
  tree: () => ipcRenderer.invoke('temu', { action: 'tree' }),
  read: (path) => ipcRenderer.invoke('temu', { action: 'read', path }),
  open: (program) => ipcRenderer.invoke('temu', { action: 'open', program }),
  step: () => ipcRenderer.invoke('temu', { action: 'step' }),
  memory: (address, count) => ipcRenderer.invoke('temu', { action: 'memory', address, count }),
  command: (text) => ipcRenderer.invoke('temu', { action: 'command', text }),
  close: () => ipcRenderer.invoke('temu', { action: 'close' }),
  listen: (listener) => {
    const handle = (_: IpcRendererEvent, event: BackendEvent): void => listener(event)
    ipcRenderer.on('temu-event', handle)
    return () => ipcRenderer.removeListener('temu-event', handle)
  }
}
contextBridge.exposeInMainWorld('temu', api)
