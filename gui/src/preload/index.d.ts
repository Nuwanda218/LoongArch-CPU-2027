import type { Bridge } from '../shared/backend'
declare global {
  interface Window {
    temu: Bridge
  }
}
