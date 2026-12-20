import type {
  Request,
  BackendEvent,
  Update,
  WorkspaceTree,
  FilePreview
} from '../../shared/backend'
import { Observer, checkRange } from './observer'
import { browse, Transport } from './transport'

function validPath(value: string): boolean {
  return (
    typeof value === 'string' &&
    value.length <= 1024 &&
    !/[\\:\p{Cc}]/u.test(value) &&
    value.split('/').every((p) => p && !['.', '..', '.git'].includes(p))
  )
}

export function validate(req: Request): void {
  if (!req || typeof req !== 'object') throw Error('无效请求')
  switch (req.action) {
    case 'tree':
      return
    case 'read':
    case 'open':
      if (validPath(req.action === 'read' ? req.path : req.program)) return
      throw Error('无效的 TEMU 路径')
    case 'memory':
      return checkRange(req.address, req.count)
    case 'step':
    case 'close':
      return
    case 'command': {
      const s = req.text
      if (
        typeof s !== 'string' ||
        s.length > 160 ||
        !/^[ -~]+$/.test(s) ||
        s !== s.trim() ||
        s.includes('(temu)')
      )
        break
      if (/^(?:help|p|info|w|d|si)(?: +.*)?$|^c$/.test(s)) return
      if (s === 'x') return
      if (/^x +\d+(?: |$)/.test(s) && Number(s.split(/ +/)[1]) <= 256) return
    }
  }
  throw Error('仅支持单行 TEMU 命令，x 最多 256 字')
}
export class Service {
  private io?: Transport
  private observer?: Observer
  private tail = Promise.resolve()
  private disposed = false
  constructor(private notify: (event: BackendEvent) => void) {}
  private async close(graceful = false): Promise<void> {
    const io = this.io
    this.io = undefined
    this.observer = undefined
    await io?.close(graceful)
  }
  dispose(): Promise<void> {
    this.disposed = true
    return this.close()
  }
  request(req: Request): Promise<Update | number[] | WorkspaceTree | FilePreview | void> {
    validate(req)
    if (this.disposed) throw Error('窗口已关闭')
    // Browsing never affects the monitor command queue or the running process.
    if (req.action === 'tree') return browse('tree', '.')
    if (req.action === 'read') return browse('read', req.path)
    const task = this.tail.then(async () => {
      if (this.disposed) throw Error('窗口已关闭')
      try {
        if (req.action === 'open') {
          await this.close(true)
          if (this.disposed) throw Error('窗口已关闭')
          this.io = new Transport(req.program, this.notify)
          this.observer = new Observer(this.io)
          return await this.observer.open()
        }
        if (req.action === 'close') return await this.close(true)
        if (!this.observer) throw Error('TEMU 未连接')
        switch (req.action) {
          case 'memory':
            return await this.observer.memory(req.address, req.count)
          case 'step':
            return await this.observer.step()
          case 'command':
            return await this.observer.command(req.text)
        }
      } catch (e) {
        await this.close()
        throw e
      }
    })
    this.tail = task.then(
      () => {},
      () => {}
    )
    return task
  }
}
