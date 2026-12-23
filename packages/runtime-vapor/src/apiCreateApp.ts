import {
  type VaporComponent,
  type VaporComponentInstance,
  createComponent,
  getExposed,
  mountComponent,
  unmountComponent,
} from './component'
import {
  type App,
  type AppMountFn,
  type AppUnmountFn,
  type Component,
  type ConcreteComponent,
  type CreateAppFunction,
  type GenericComponentInstance,
  createAppAPI,
  flushOnAppMount,
  getNextUid,
  initFeatureFlags,
  normalizeContainer,
  restoreCurrentInstance,
  setCurrentInstance,
  setDevtoolsHook,
  warn,
} from '@vue/runtime-dom'
import type { RawProps } from './componentProps'
import { extend, getGlobalThis, isFunction } from '@vue/shared'
import { optimizePropertyLookup } from './dom/prop'
import { setIsHydratingEnabled, withHydration } from './dom/hydration'

let _createApp: CreateAppFunction<ParentNode, VaporComponent>
const rootInstances = new WeakMap<App, VaporComponentInstance>()

/**
 * Installs an app-local component type transform for test-utils. The transform
 * applies only in development, to child components created by the Vapor
 * client runtime (not to SSR). It receives the effective scope owner for
 * alias lookup and must return a stable type for each type and owner.
 */
export function installVaporComponentTransform(
  app: App,
  transform: (
    type: ConcreteComponent | VaporComponent,
    owner: GenericComponentInstance | null,
  ) => Component | VaporComponent,
): void {
  if (__DEV__) {
    app._context.transformVaporComponent =
      transform as typeof app._context.transformVaporComponent
  }
}

function adaptRootProps(props: Record<string, any>): RawProps {
  const copy = extend({}, props)
  for (const key in copy) {
    if (isFunction(copy[key])) {
      return () => {
        const res: Record<string, any> = {}
        for (const k in copy) {
          const val = copy[k]
          res[k] = isFunction(val) ? val() : val
        }
        return res
      }
    }
  }
  return copy
}

// a root never inherits an instance left current by another app, e.g. one
// whose setup threw without an errorHandler
const createRootComponent = (app: App): VaporComponentInstance => {
  const prev = setCurrentInstance(null)
  try {
    return createComponent(
      app._component,
      app._props ? adaptRootProps(app._props) : null,
      null,
      false,
      false,
      app._context,
      true,
    ) as VaporComponentInstance
  } finally {
    restoreCurrentInstance(prev)
  }
}

const mountApp: AppMountFn<ParentNode> = (app, container) => {
  optimizePropertyLookup()

  // clear content before mounting
  if (container.nodeType === 1 /* Node.ELEMENT_NODE */) {
    if (__DEV__ && container.childNodes.length) {
      warn('mount target container is not empty and will be cleared.')
    }
    container.textContent = ''
  }

  let instance: VaporComponentInstance
  const mount = () => {
    instance =
      (app._ceComponent as VaporComponentInstance) || createRootComponent(app)
    mountComponent(instance, container)
  }
  // a custom element flushes the creation and mount of its component itself
  if (app._ceComponent) mount()
  else flushOnAppMount(mount, getNextUid())
  rootInstances.set(app, instance!)

  return instance!
}

let _hydrateApp: CreateAppFunction<ParentNode, VaporComponent>

const hydrateApp: AppMountFn<ParentNode> = (app, container) => {
  if (!container.hasChildNodes()) {
    ;(__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
      warn(
        `Attempting to hydrate existing markup but container is empty. ` +
          `Performing full mount instead.`,
      )
    return mountApp(app, container)
  }

  optimizePropertyLookup()
  let instance: VaporComponentInstance
  const hydrate = () => {
    withHydration(container, () => {
      instance =
        (app._ceComponent as VaporComponentInstance) || createRootComponent(app)
      mountComponent(instance, container)
    })
  }
  // a custom element flushes the creation and mount of its component itself
  if (app._ceComponent) hydrate()
  else flushOnAppMount(hydrate, getNextUid())
  rootInstances.set(app, instance!)

  return instance!
}

const unmountApp: AppUnmountFn = app => {
  const instance = ((__DEV__ && app._instance) ||
    rootInstances.get(app)!) as VaporComponentInstance
  flushOnAppMount(() => {
    unmountComponent(instance, app._container)
  }, getNextUid())
  rootInstances.delete(app)
}

function prepareApp() {
  // compile-time feature flags check
  if (__ESM_BUNDLER__ && !__TEST__) {
    initFeatureFlags()
  }

  const target = getGlobalThis()
  target.__VUE__ = true
  if (__DEV__ || __FEATURE_PROD_DEVTOOLS__) {
    setDevtoolsHook(target.__VUE_DEVTOOLS_GLOBAL_HOOK__, target)
  }
}

function postPrepareApp(app: App) {
  app.vapor = true
  const mount = app.mount
  app.mount = (container, ...args: any[]): any => {
    container = normalizeContainer(container) as ParentNode
    if (!container) return

    const proxy = mount(container, ...args)
    if (container instanceof Element) {
      container.removeAttribute('v-cloak')
      container.setAttribute('data-v-app', '')
    }
    return proxy
  }
}

export const createVaporApp: CreateAppFunction<ParentNode, VaporComponent> = (
  comp,
  props,
) => {
  prepareApp()
  if (!_createApp) _createApp = createAppAPI(mountApp, unmountApp, getExposed)
  const app = _createApp(comp, props)
  postPrepareApp(app)
  return app
}

export const createVaporSSRApp: CreateAppFunction<
  ParentNode,
  VaporComponent
> = (comp, props) => {
  setIsHydratingEnabled(true)
  prepareApp()
  if (!_hydrateApp)
    _hydrateApp = createAppAPI(hydrateApp, unmountApp, getExposed)
  const app = _hydrateApp(comp, props)
  postPrepareApp(app)
  return app
}
