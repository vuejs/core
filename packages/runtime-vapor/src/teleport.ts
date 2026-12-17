import type { RawProps } from './componentProps'
import type { RawSlots } from './componentSlots'
import type { TeleportFragment } from './components/Teleport'
import { TELEPORT } from './fragmentFlags'

export type VaporTeleportLike = {
  process(
    props: RawProps,
    slots?: RawSlots | null,
    parent?: ParentNode | null,
    anchor?: Node | null,
    key?: any,
  ): TeleportFragment
}

export let isTeleportEnabled = false

export function enableTeleport<T>(value: T): T {
  isTeleportEnabled = true
  return value
}

export function isVaporTeleport(value: unknown): value is VaporTeleportLike {
  return !!(value && (value as any).__isTeleport && (value as any).__vapor)
}

export function isTeleportFragment(value: unknown): value is TeleportFragment {
  return !!(value && (value as any).__vf & TELEPORT)
}

export type TeleportHost = Node & { $tp?: TeleportFragment[] }

export let connectTeleports:
  | ((node: TeleportHost, parent: ParentNode) => void)
  | undefined

export function setConnectTeleports(
  fn: ((node: TeleportHost, parent: ParentNode) => void) | undefined,
): void {
  connectTeleports = fn
}
