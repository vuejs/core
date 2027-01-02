import {
  isArray,
  isFunction,
  isIntegerKey,
  isMap,
  isObject,
  isSymbol,
} from '@vue/shared'
import { TrackOpTypes, TriggerOpTypes } from './constants'
import { endTrigger, onTrack, startTrigger } from './debug'
import {
  DETACHED_VERSION,
  type Link,
  ReactiveFlags,
  type ReactiveNode,
  activeSub,
  batchDepth,
  bumpMutationVersion,
  bumpVersion,
  endBatch,
  flush,
  link,
  mutationVersion,
  propagate,
  shallowPropagate,
  startBatch,
} from './system'

// Property deps can leave just a version in the map. Vapor needs the Dep
// itself to dispatch updates.
const enum DepFlags {
  Property = 1 << 16,
}

export class Dep implements ReactiveNode {
  subs: Link | undefined = undefined
  subsTail: Link | undefined = undefined
  flags: ReactiveFlags
  version = 0

  // a standalone dep has no map to leave once nothing subscribes it
  constructor(
    /** @internal */
    public map?: KeyToDepMap | undefined,
    /** @internal */
    public key?: unknown,
  ) {
    this.flags = map ? ReactiveFlags.Mapped : ReactiveFlags.None
  }

  /** @internal */
  release(): void {
    const { key, flags } = this
    const map = this.map!
    if (!(flags & ReactiveFlags.Pulled)) {
      map.delete(key)
    } else if (flags & DepFlags.Property) {
      if (isObject(key) || isFunction(key)) {
        ;(map.weak ||= new WeakMap()).set(key, this.version)
        map.delete(key)
      } else {
        map.set(key, this.version)
      }
      // A detached dep must check the map for later writes to the same key.
      this.version = DETACHED_VERSION
    }
  }

  /** @internal */
  currentVersion(): number | undefined {
    const map = this.map!
    const entry = map.get(this.key)
    if (entry === undefined) return map.weak && map.weak.get(this.key as object)
    return typeof entry === 'number' ? entry : entry.version
  }

  /** @internal */
  subscribe(): Dep {
    const map = this.map!
    const { key } = this
    const entry = map.get(key)
    return typeof entry === 'object' ? entry : restoreDep(map, key, entry, this)
  }
}

/**
 * Tracks a dep its owner keys on its own, outside `targetMap`.
 * @internal
 */
export function trackDep(
  dep: ReactiveNode,
  target: object = dep,
  key: unknown = 'value',
): void {
  if (activeSub !== undefined) {
    if (__DEV__) {
      onTrack(activeSub, { target, type: TrackOpTypes.GET, key })
    }
    link(dep, activeSub)
  }
}

/**
 * @internal
 */
export function triggerDep(
  dep: ReactiveNode,
  target: object | null = dep,
  key: unknown = 'value',
  newValue?: unknown,
  oldValue?: unknown,
): void {
  if (dep.flags & ReactiveFlags.Pulled) {
    bumpVersion(dep)
  }
  const subs = dep.subs
  if (subs !== undefined) {
    if (__DEV__) {
      startTrigger()
    }
    propagate(subs)
    shallowPropagate(subs)
    if (__DEV__) {
      endTrigger(
        target
          ? {
              target,
              type: TriggerOpTypes.SET,
              key,
              newValue,
              oldValue,
            }
          : undefined,
      )
    }
    if (!batchDepth) {
      flush()
    }
  }
}

// Each raw target in targetMap has its own map of keys to deps.
// After the last subscriber leaves, a cached computed needs only the key's
// version until the Dep is restored or a write invalidates it. Keep object
// keys weak while only the version remains.
type KeyToDepMap = Map<any, Dep | number> & {
  weak?: WeakMap<object, number>
}

export const targetMap: WeakMap<object, KeyToDepMap> = new WeakMap()

export const ITERATE_KEY: unique symbol = Symbol(
  __DEV__ ? 'Object iterate' : '',
)
export const MAP_KEY_ITERATE_KEY: unique symbol = Symbol(
  __DEV__ ? 'Map keys iterate' : '',
)
export const ARRAY_ITERATE_KEY: unique symbol = Symbol(
  __DEV__ ? 'Array iterate' : '',
)

function restoreDep(
  map: KeyToDepMap,
  key: any,
  version: number | undefined,
  dep?: Dep,
): Dep {
  if (version === undefined && map.weak) {
    version = map.weak.get(key)
    if (version !== undefined) map.weak.delete(key)
  }
  if (!dep) {
    dep = new Dep(map, key)
    dep.flags |= DepFlags.Property
  }
  // If a write invalidated the saved version, cached readers must see a
  // newer version even when we reuse the same Dep.
  dep.version = version === undefined ? mutationVersion : version
  if (version !== undefined) dep.flags |= ReactiveFlags.Pulled
  map.set(key, dep)
  return dep
}

/**
 * Records the property as a dependency of the active effect or computed.
 *
 * @param target - Object holding the reactive property.
 * @param type - Defines the type of access to the reactive property.
 * @param key - Identifier of the reactive property to track.
 */
export function track(target: object, type: TrackOpTypes, key: unknown): void {
  if (activeSub !== undefined) {
    let depsMap = targetMap.get(target)
    if (!depsMap) {
      targetMap.set(target, (depsMap = new Map()))
    }
    let dep = depsMap.get(key)
    if (typeof dep !== 'object') {
      dep = restoreDep(depsMap, key, dep)
    }
    if (__DEV__) {
      onTrack(activeSub!, {
        target,
        type,
        key,
      })
    }
    link(dep, activeSub!)
  }
}

/**
 * Finds all deps associated with the target (or a specific property) and
 * triggers the effects stored within.
 *
 * @param target - The reactive object.
 * @param type - Defines the type of the operation that needs to trigger effects.
 * @param key - Can be used to target a specific reactive property in the target object.
 */
export function trigger(
  target: object,
  type: TriggerOpTypes,
  key?: unknown,
  newValue?: unknown,
  oldValue?: unknown,
  oldTarget?: Map<unknown, unknown> | Set<unknown>,
): void {
  const depsMap = targetMap.get(target)
  if (!depsMap) {
    // never been tracked
    return
  }
  startBatch()
  if (__DEV__) {
    startTrigger()
  }

  if (type === TriggerOpTypes.CLEAR) {
    // collection being cleared
    // trigger all effects for target
    if (depsMap.weak) {
      depsMap.weak = undefined
      bumpMutationVersion()
    }
    depsMap.forEach((dep, key, map) => triggerKey(map, key, true, dep))
  } else {
    const targetIsArray = isArray(target)
    const isArrayIndex = targetIsArray && isIntegerKey(key)

    if (targetIsArray && key === 'length') {
      const newLength = Number(newValue)
      depsMap.forEach((dep, key, map) => {
        if (
          key === 'length' ||
          key === ARRAY_ITERATE_KEY ||
          (!isSymbol(key) && key >= newLength)
        ) {
          triggerKey(map, key, false, dep)
        }
      })
    } else {
      // schedule runs for SET | ADD | DELETE
      triggerKey(depsMap, key, type === TriggerOpTypes.DELETE)

      if (isArrayIndex) {
        triggerKey(depsMap, ARRAY_ITERATE_KEY)
        if (type === TriggerOpTypes.ADD) triggerKey(depsMap, 'length')
      } else if (!targetIsArray) {
        // ADD and DELETE invalidate iteration, including Map.keys().
        // Updating an existing Map entry leaves keys() unchanged.
        const isUpdate = type === TriggerOpTypes.SET
        if (!isUpdate) triggerKey(depsMap, ITERATE_KEY)
        const iterateKey = isUpdate ? ITERATE_KEY : MAP_KEY_ITERATE_KEY
        const dep = depsMap.get(iterateKey)
        if (dep !== undefined && isMap(target)) {
          triggerKey(depsMap, iterateKey, false, dep)
        }
      }
    }
  }

  if (__DEV__) {
    endTrigger({
      target,
      type,
      key,
      newValue,
      oldValue,
      oldTarget,
    })
  }
  endBatch()
}

function triggerKey(
  map: KeyToDepMap,
  key: any,
  remove = false,
  dep = map.get(key),
): void {
  if (typeof dep === 'object') {
    if (dep.flags & ReactiveFlags.Pulled) bumpVersion(dep)
    if (dep.subs !== undefined) {
      propagate(dep.subs)
      shallowPropagate(dep.subs)
    } else if (remove) {
      map.delete(key)
    }
  } else if (dep !== undefined) {
    map.delete(key)
    bumpMutationVersion()
  } else if (map.weak && map.weak.delete(key)) {
    bumpMutationVersion()
  }
}

export function getDepFromReactive(
  object: any,
  key: string | number | symbol,
  restore = false,
): ReactiveNode | undefined {
  const map = targetMap.get(object)
  const dep = map && map.get(key)
  if (typeof dep !== 'number') return dep
  if (restore) return restoreDep(map!, key, dep)
}
