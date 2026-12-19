import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { userInfo } from 'node:os'
import type { BackendEvent, Program, ProgramImage } from '../../shared/backend'
import { clean, complete, trace } from './parser'
import launcher from './launch.py?raw'

export class Transport {
  private readonly child
  private pending?: { finish: (error?: Error) => void; trace: boolean }
  private buffer = ''
  private errors = ''
  private closing = false
  private readonly closed: Promise<void>
  private exited = false
  constructor(program: Program, notify: (e: BackendEvent) => void) {
    const env = process.env
    this.child = spawn(
      join(env.SystemRoot ?? 'C:\\Windows', 'System32', 'wsl.exe'),
      [
        '--distribution',
        env.TEMU_DISTRO || 'Ubuntu-20.04',
        '--user',
        env.TEMU_USER || userInfo().username.toLowerCase(),
        '--exec',
        '/usr/bin/python3',
        '-u',
        '-c',
        'import base64,sys;exec(base64.b64decode(sys.argv.pop()))',
        env.TEMU_REPO || '~/DigitalDesignLab/LoongArch-CPU-2027',
        program,
        env.TEMU_TOOL_BIN || '-',
        Buffer.from(launcher).toString('base64')
      ],
      { windowsHide: true }
    )
    this.child.stdout.setEncoding('utf8').on('data', (s: string) => {
      this.buffer += s
      if (this.buffer.length > 4_000_000) this.pending?.finish(Error('响应超出上限'))
      else if (this.pending?.trace ? this.buffer.endsWith('\x1e') : complete(this.buffer))
        this.pending?.finish()
    })
    this.child.stderr.setEncoding('utf8').on('data', (s: string) => {
      this.errors = (this.errors + s).slice(-1500)
      notify({ type: 'stderr', text: clean(s) })
      // An abort never produces another prompt. WSL crash reporting may delay exit.
      if (/temu: .*Assertion .* failed\./.test(this.errors)) {
        this.pending?.finish(Error(clean(this.buffer.slice(-500) + this.errors)))
      }
    })
    const fail = (e: Error): void => {
      this.errors += e.message
      this.pending?.finish(e)
    }
    this.child.on('error', fail)
    this.child.stdin.on('error', fail)
    this.closed = new Promise((resolve) =>
      this.child.once('close', (code) => {
        this.exited = true
        const details = this.buffer.includes('\0')
          ? Buffer.from(this.buffer, 'binary').toString('utf16le')
          : this.buffer
        const text = clean('TEMU exit ' + code + ' ' + details.slice(-500) + ' ' + this.errors)
        this.pending?.finish(Error(text))
        if (!this.closing) notify({ type: 'exit', text })
        resolve()
      })
    )
  }
  private receive(command?: string): Promise<string> {
    if (this.pending || this.exited || this.closing) return Promise.reject(Error('TEMU 未就绪'))
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => this.pending?.finish(Error('TEMU 等待响应超时 ' + this.errors)),
        command ? 15000 : 45000
      )
      this.pending = {
        trace: command === '\x01',
        finish: (error) => {
          clearTimeout(timeout)
          this.pending = undefined
          const raw = this.buffer
          this.buffer = ''
          if (error) reject(error)
          else resolve(raw)
        }
      }
      if (command) this.child.stdin.write(command + '\n')
    })
  }
  async start(): Promise<{ image: ProgramImage; output: string }> {
    const raw = await this.receive()
    const cut = raw.indexOf('\n')
    const image = JSON.parse(raw.slice(0, cut)) as ProgramImage
    if (!image.instructions.length || !raw.includes('Welcome to TEMU!')) throw Error('启动响应异常')
    return { image, output: raw.slice(cut + 1, -7).trim() }
  }
  async send(text: string): Promise<string> {
    const raw = clean(await this.receive(text)).slice(0, -7)
    return (raw.startsWith(text + '\n') ? raw.slice(text.length + 1) : raw).trimEnd()
  }
  async delta(): Promise<ReturnType<typeof trace>> {
    return trace((await this.receive('\x01')).slice(0, -1))
  }
  async close(graceful = false): Promise<void> {
    if (!this.closing && !this.exited) {
      this.closing = true
      if (graceful && !this.pending) this.child.stdin.write('q\n')
      const stop = setTimeout(() => this.child.stdin.end(), graceful ? 500 : 0)
      const kill = setTimeout(() => this.child.kill(), 3000)
      await this.closed
      clearTimeout(stop)
      clearTimeout(kill)
    }
    return this.closed
  }
}
