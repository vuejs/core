import {
  type AsyncComponentLoader,
  type AsyncComponentOptions,
  ErrorCodes,
  createAsyncComponentContext,
  currentInstance,
  handleError,
  markAsyncBoundary,
  performAsyncHydrate,
  restoreCurrentInstance,
  setCurrentInstance,
  useAsyncComponentState,
} from '@vue/runtime-dom'
import { defineVaporComponent } from './apiDefineComponent'
import {
  type VaporComponent,
  type VaporComponentInstance,
  createComponent,
  getInteropHydrationBoundary,
} from './component'
import { type RawProps, trackRawValues } from './componentProps'
import { enableAsyncComponent } from './asyncComponentState'
import { renderEffect } from './renderEffect'
import {
  DynamicFragment,
  type VaporFragment,
  isDynamicFragment,
} from './fragment'
import {
  hydrateNode,
  isHydrating,
  locateHydrationNode,
  locateUnitEnd,
  setCurrentHydrationNode,
  withDeferredHydrationBoundary,
} from './dom/hydration'
import { type Block, EMPTY_BLOCK, type TransitionOptions } from './block'
import { isKeepAliveEnabled } from './keepAlive'
import { isInteropEnabled } from './vdomInteropState'

export const enum AsyncBranch {
  RESOLVED = 1,
  ERROR,
  LOADING,
}

/*@ __NO_SIDE_EFFECTS__ */
export function defineVaporAsyncComponent<T extends VaporComponent>(
  source: AsyncComponentLoader<T> | AsyncComponentOptions<T>,
): T {
  enableAsyncComponent()
  const {
    load,
    getResolvedComp,
    setPendingRequest,
    source: {
      loadingComponent,
      errorComponent,
      delay,
      hydrate: hydrateStrategy,
      timeout,
      suspensible = true,
    },
  } = createAsyncComponentContext<T, VaporComponent>(source)

  return defineVaporComponent({
    name: 'VaporAsyncComponentWrapper',

    __asyncLoader: load,

    __asyncHydrate(
      el: Element,
      instance: VaporComponentInstance,
      // Note: this hydrate function essentially calls the setup method of the component
      // not the actual hydrate function
      hydrate: () => void,
    ) {
      // early return allows tree-shaking of hydration logic when not used
      if (!isHydrating) return

      // Assign the useId boundary in tree order, before the async loader resolves.
      markAsyncBoundary(instance)
      instance.setupBoundaryMarked = true

      // Placeholder for the deferred period: the wrapper's own fragment,
      // holding the adopted DOM. The wrapper can be moved or unmounted before
      // setup runs, and template refs / transitions register on the fragment
      // that setup will settle rather than on a stand-in.
      // the wrapper's whole unit: the markers of a range move with the DOM
      // they bound
      const last = locateUnitEnd(el)
      let nodes: Block = el
      if (el !== last) {
        const range = (nodes = [el as Node])
        for (let node: Node = el; node !== last;) {
          range.push((node = node.nextSibling!))
        }
      }
      const prev = setCurrentInstance(instance)
      let frag: DynamicFragment
      try {
        frag = new DynamicFragment(0, __DEV__ ? 'async component' : undefined)
        frag.nodes = nodes
        instance.block = frag
      } finally {
        restoreCurrentInstance(prev)
      }

      // Mark as mounted to ensure it can be unmounted before
      // its inner component is resolved
      instance.isMounted = true

      // Advance current hydration node past the adopted nodes
      setCurrentHydrationNode(last.nextSibling)

      const keepAliveCtx = isKeepAliveEnabled && frag.keepAliveCtx
      performAsyncHydrate(
        el,
        instance,
        () =>
          hydrateNode(
            el,
            () => withDeferredHydrationBoundary(hydrate),
            isInteropEnabled
              ? getInteropHydrationBoundary(instance, el.parentNode)
              : null,
          ),
        getResolvedComp,
        // Setup is deferred past the resolve, so its KeepAlive re-validation
        // (see setup) runs here: a pruned wrapper is not hydrated.
        keepAliveCtx
          ? () =>
              load().then(comp => {
                if (!instance.isUnmounted) keepAliveCtx.cacheBlock(instance)
                return comp
              })
          : load,
        // a teleport opens with no range marker to walk from
        hydrateStrategy &&
          (hydrate =>
            hydrateStrategy(hydrate, cb => {
              for (
                let node: Node | null = el;
                node;
                node = node === last ? null : node.nextSibling
              ) {
                if (node.nodeType === 1 && cb(node as Element) === false) {
                  break
                }
              }
            })),
        false,
      )
    },

    get __asyncResolved() {
      return getResolvedComp()
    },

    setup() {
      const instance = currentInstance as VaporComponentInstance &
        TransitionOptions
      if (!instance.setupBoundaryMarked) {
        markAsyncBoundary(instance)
        instance.setupBoundaryMarked = true
      }

      // Deferred hydration hands over its placeholder (see __asyncHydrate)
      // so hooks registered on it while setup was pending apply to the
      // branch settled here.
      const placeholder = instance.block
      let frag: DynamicFragment
      if (isHydrating && isDynamicFragment(placeholder)) {
        frag = placeholder
        frag.nodes = EMPTY_BLOCK
        locateHydrationNode()
      } else {
        frag = new DynamicFragment(0, __DEV__ ? 'async component' : undefined)
        if (isHydrating) locateHydrationNode()
      }

      // already resolved: only reached where createComponent keeps the
      // wrapper (hydration, vdom interop inners); a resolved CSR mount is
      // created as the resolved component and never enters this setup
      let resolvedComp = getResolvedComp()
      if (resolvedComp) {
        frag.update(() => createInnerComp(resolvedComp!, instance))
        if (frag === placeholder) {
          // the first render settles the placeholder; renderBranch itself
          // treats a first render as mount-time and stays silent
          const u = frag.u
          if (u) u.forEach(hook => hook(frag.nodes))
        }
        return frag
      }

      const onError = (err: Error) => {
        setPendingRequest(null)
        handleError(
          err,
          instance,
          ErrorCodes.ASYNC_COMPONENT_LOADER,
          !errorComponent /* do not throw in dev if user provided error component */,
          true,
        )
      }

      if (__FEATURE_SUSPENSE__ && suspensible && instance.suspense) {
        // Like vdom, return a render function that Suspense calls when it
        // resumes: an error of the rendered component is not a loader error.
        return load().then(
          () => () => {
            resolvedComp = getResolvedComp()
            if (resolvedComp) {
              frag.update(() => createInnerComp(resolvedComp!, instance))
            }
            return frag
          },
          err => {
            onError(err)
            return () => {
              if (errorComponent) {
                frag.update(() =>
                  createErrorComp(errorComponent, instance, () => err),
                )
              }
              return frag
            }
          },
        )
      }

      const { loaded, error, delayed } = useAsyncComponentState(
        delay,
        timeout,
        onError,
        instance,
      )

      load().then(
        () => {
          if (instance.isUnmounted) return
          // A KeepAlive entry is re-validated under the resolved name: one
          // deactivated while pending is pruned (unmounted) if excluded now.
          if (isKeepAliveEnabled && frag.keepAliveCtx) {
            frag.keepAliveCtx.cacheBlock(instance)
          }
          if (!instance.isUnmounted) loaded.value = true
        },
        err => {
          if (instance.isUnmounted) {
            setPendingRequest(null)
            return
          }
          onError(err)
          error.value = err
        },
      )

      renderEffect(() => {
        resolvedComp = getResolvedComp()
        let render
        let key
        if (loaded.value && resolvedComp) {
          render = () => createInnerComp(resolvedComp!, instance)
          key = AsyncBranch.RESOLVED
        } else if (error.value && errorComponent) {
          render = () =>
            createErrorComp(errorComponent, instance, () => error.value!)
          key = AsyncBranch.ERROR
        } else if (loadingComponent && !delayed.value) {
          render = () => createInnerComp(loadingComponent, instance)
          key = AsyncBranch.LOADING
        }

        // Keyed by branch so a state change that lands on the same branch
        // updates in place instead of recreating it.
        frag.update(render, key)
      })

      return frag
    },
  }) as T
}

/**
 * The block an async wrapper has settled on, or undefined while it is
 * unresolved or (under deferred hydration) resolved but not set up yet.
 * Consumers reading through the wrapper treat undefined as unresolved.
 */
export function getAsyncWrapperInner(
  instance: VaporComponentInstance,
): Block | undefined {
  const frag = instance.block
  if (
    isDynamicFragment(frag) &&
    frag.current !== undefined &&
    instance.type.__asyncResolved
  ) {
    return frag.nodes
  }
}

function createErrorComp(
  comp: VaporComponent,
  parent: VaporComponentInstance & TransitionOptions,
  getError: () => Error,
): VaporComponentInstance | VaporFragment {
  return createInnerComp(
    comp,
    parent,
    // Forward the wrapper's delivered props and attrs to the error component.
    { error: getError, $: [() => trackRawValues(parent)] },
    // Avoid wrapper slot fallthrough
    {},
  )
}

function createInnerComp(
  comp: VaporComponent,
  parent: VaporComponentInstance & TransitionOptions,
  rawProps: RawProps = { $: [() => trackRawValues(parent)] },
  rawSlots = parent.rawSlots,
): VaporComponentInstance | VaporFragment {
  const prevInstance = setCurrentInstance(parent)
  try {
    return createComponent(
      comp,
      rawProps,
      rawSlots,
      // The wrapper already delivered parent inputs and fallthrough attrs.
      // Forward that frame without re-evaluating the original sources.
      undefined,
      // A v-once wrapper never publishes another input frame.
      undefined,
      parent.appContext,
    )
  } finally {
    restoreCurrentInstance(prevInstance)
  }
}
