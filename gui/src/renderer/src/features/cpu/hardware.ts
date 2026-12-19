import parts from '../../../../../docs/cpu-architecture/components.json'
import nets from '../../../../../docs/cpu-architecture/connections.json'

export const components = parts.components
export const connections = nets.connections
export type Link = (typeof connections)[number]
export type Port = (typeof components)[number]['ports'][number]
export const componentById = new Map(components.map((c) => [c.id, c]))
export const portById = new Map<string, Port>(
  components.flatMap((c) => c.ports.map((p) => [p.id, p] as const))
)
export const linkById = new Map(connections.map((l) => [l.id, l]))
export const statusText: Record<string, string> = {
  implemented: 'RTL 已有',
  partial: '部分实现',
  planned: '目标设计'
}
export function pin(end: Link['source']): string {
  return end.component + '.' + end.port
}
export function linkId(n: number): string {
  return 'L' + String(n).padStart(3, '0')
}
export function endpoint(end: Link['source']): string {
  return end.component.replace(/^C_/, '') + '.' + end.port
}
export function linkLabel(l: Link): string {
  return endpoint(l.source) + (l.source_slice ?? '') + ' → ' + endpoint(l.target)
}
export const adjacent = new Map<string, Link[]>()
for (const link of connections) {
  for (const end of [link.source, link.target]) {
    const id = pin(end)
    if (!adjacent.has(id)) adjacent.set(id, [])
    adjacent.get(id)!.push(link)
  }
}
