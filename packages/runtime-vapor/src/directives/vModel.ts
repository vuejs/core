import {
  ErrorCodes,
  callWithErrorHandling,
  currentInstance,
  queuePostRenderEffect,
  restoreCurrentInstance,
  setCurrentInstance,
  vModelCheckboxInit,
  vModelCheckboxUpdate,
  vModelGetValue,
  vModelSelectInit,
  vModelSetSelected,
  vModelTextInit,
  vModelTextUpdate,
} from '@vue/runtime-dom'
import {
  cancelSelectSync,
  queueSelectUpdate,
  registerLocalSelectUpdate,
  registerSelectUpdate,
  renderEffect,
  requestSelectSync,
} from '../renderEffect'
import { inOnce, runWithOnce } from '../once'
import { isHydrating, isRecreatedNode } from '../dom/hydration'
import { isArray, isSet, looseEqual, looseToNumber } from '@vue/shared'
import {
  Dep,
  getCurrentScope,
  setActiveSub,
  trackDep,
  traverse,
} from '@vue/reactivity'
import { type VaporComponentInstance, VaporInstanceFlags } from '../component'

type VaporModelDirective<
  T extends HTMLElement =
    | HTMLInputElement
    | HTMLTextAreaElement
    | HTMLSelectElement,
  Modifiers extends string = string,
> = (
  el: T,
  get: () => any,
  set: (v: any) => void,
  modifiers?: { [key in Modifiers]?: true },
) => void

function ensureMounted(cb: () => void) {
  const instance = currentInstance as VaporComponentInstance
  if (instance.isMounted) {
    cb()
  } else {
    // Deferred work keeps the branch scope and once ambient it was created under.
    let scope = getCurrentScope()
    const run = inOnce ? () => runWithOnce!(cb) : cb
    // queued now, like vdom directive hooks, to run before the mounted hooks
    queuePostRenderEffect(
      () => {
        const currentScope = scope!
        scope = undefined
        if (currentScope.active) {
          // the effects created here first run as part of the mount, which
          // has no update hooks
          const prevSub = setActiveSub()
          const prevInstance = setCurrentInstance(instance, currentScope)
          const prevUpdating = instance.vf & VaporInstanceFlags.IS_UPDATING
          instance.vf |= VaporInstanceFlags.IS_UPDATING
          try {
            callWithErrorHandling(run, instance, ErrorCodes.RENDER_FUNCTION)
          } finally {
            if (!prevUpdating) instance.vf &= ~VaporInstanceFlags.IS_UPDATING
            restoreCurrentInstance(prevInstance)
            setActiveSub(prevSub)
          }
        }
      },
      undefined,
      instance.suspense,
    )
  }
}

export const applyTextModel: VaporModelDirective<
  HTMLInputElement | HTMLTextAreaElement,
  'trim' | 'number' | 'lazy'
> = (el, get, set, { trim, number, lazy } = {}) => {
  let initialValue: string | undefined
  if (isHydrating && !isRecreatedNode(el)) {
    if (el.type === 'text') {
      // Text inputs strip CR/LF from value, while defaultValue retains them.
      initialValue = el.defaultValue.replace(/[\r\n]/g, '')
    } else if (el.type === 'textarea') {
      // Textareas normalize CRLF/CR to LF in value.
      initialValue = el.defaultValue.replace(/\r\n?/g, '\n')
    }
  }
  vModelTextInit(el, trim, number, lazy, set)
  ensureMounted(() => {
    // like vdom, text typed before hydration is assigned to the model
    // instead of being overwritten by it
    const edited = initialValue !== undefined && el.value !== initialValue
    // a separate flag keeps `edited` constant, so it folds away without
    // hydration
    let skip = edited
    let value: any
    renderEffect(() => {
      if (skip) value = get()
      else vModelTextUpdate(el, value, (value = get()), trim, number, lazy)
    })
    if (edited) {
      skip = false
      const newValue = trim ? el.value.trim() : el.value
      set(number ? looseToNumber(newValue) : newValue)
    }
  })
}

export const applyCheckboxModel: VaporModelDirective<HTMLInputElement> = (
  el: HTMLInputElement & { _valueDep?: Dep },
  get,
  set,
) => {
  vModelCheckboxInit(el, set)
  ensureMounted(() => {
    let value: any
    renderEffect(() => {
      const oldValue = value
      // #4096 array checkboxes need to be deep traversed
      value = traverse(get())
      if (!inOnce && (isArray(value) || isSet(value))) {
        // Track the effective value, including merged and fallthrough bindings.
        trackDep(el._valueDep || (el._valueDep = new Dep()), el, '_value')
      }
      vModelCheckboxUpdate(el, oldValue, value)
    })
  })
}

export const applyRadioModel: VaporModelDirective<HTMLInputElement> = (
  el,
  get,
  set,
) => {
  // static listener: lives and dies with the element, no disposer needed
  el.addEventListener('change', () => set(vModelGetValue(el)))
  const hydrating = isHydrating && !isRecreatedNode(el)
  ensureMounted(() => {
    let value: any
    let initial = true
    renderEffect(() => {
      const oldValue = value
      if ((value = get()) !== oldValue || initial) {
        const checked = looseEqual(value, vModelGetValue(el))
        // like vdom, an initially undefined model leaves a checked set by the
        // template alone on mount, while a server-rendered one follows it
        if (checked || !initial || value !== undefined || hydrating) {
          el.checked = checked
        }
        initial = false
      }
    })
  })
}

export function applySelectModel(
  el: HTMLSelectElement,
  get: () => any,
  set: (v: any) => void,
  modifiers?: { number?: true },
  local = false,
): void {
  const number = modifiers && modifiers.number
  const prevSub = setActiveSub()
  try {
    vModelSelectInit(
      el,
      get(),
      number,
      local
        ? value => {
            requestSelectSync(el)
            set(value)
          }
        : set,
    )
  } finally {
    setActiveSub(prevSub)
  }
  // Reuse the tracked read if the model changed in the same flush.
  let value: any
  let pending = false
  const update = () => {
    if (local) cancelSelectSync(el)
    const prevSub = setActiveSub()
    try {
      const next = pending ? value : get()
      pending = false
      vModelSetSelected(el, next, number)
    } finally {
      setActiveSub(prevSub)
    }
  }
  if (inOnce) {
    ensureMounted(update)
    return
  }
  if (local) {
    registerLocalSelectUpdate(el, update)
  } else {
    registerSelectUpdate(update, true)
  }
  ensureMounted(() => {
    let initial = true
    renderEffect(() => {
      value = traverse(get())
      pending = true
      if (initial) {
        initial = false
        update()
      } else if (local) {
        queueSelectUpdate(el)
      }
    })
  })
}

export const applyDynamicModel: VaporModelDirective = (
  el,
  get,
  set,
  modifiers,
) => {
  let apply: VaporModelDirective<any> = applyTextModel
  if (el.tagName === 'SELECT') {
    apply = applySelectModel
  } else if (el.tagName === 'TEXTAREA') {
    apply = applyTextModel
  } else if ((el as HTMLInputElement).type === 'checkbox') {
    apply = applyCheckboxModel
  } else if ((el as HTMLInputElement).type === 'radio') {
    apply = applyRadioModel
  }
  apply(el, get, set, modifiers)
}
