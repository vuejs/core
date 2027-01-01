import { shouldTrack } from '../../reactivity/src/effect'
import {
  createApp,
  defineComponent,
  getCurrentInstance,
  getCurrentScope,
  h,
  nextTick,
  onBeforeUpdate,
  onErrorCaptured,
  ref,
} from '../src'

function context() {
  return {
    noInstance: getCurrentInstance() === null,
    noScope: getCurrentScope() === undefined,
    tracking: shouldTrack,
  }
}

test.each([false, true])(
  'restores context after a deferred capture hook throws (throwing app handler: %s)',
  async appThrows => {
    const invalid = ref(false)
    const message = ref('before')
    const thrown = new Error('capture hook failed')
    const appThrown = new Error('app handler failed')
    const captured = vi.fn()
    const Child = defineComponent({
      props: { invalid: Boolean },
      setup: props => () => h('a', props.invalid ? { 'bad name': '' } : {}),
    })
    const Boundary = defineComponent({
      props: { invalid: Boolean, throws: Boolean },
      setup(props) {
        const owner = getCurrentInstance()
        onErrorCaptured(error => {
          if (props.throws) throw thrown
          captured(error, getCurrentInstance() === owner, shouldTrack)
          return false
        })
        return () => h(Child, { invalid: props.invalid })
      },
    })
    const app = createApp({
      render: () =>
        h('div', [
          h(Boundary, { invalid: invalid.value, throws: true }),
          h(Boundary, { invalid: invalid.value }),
        ]),
    })
    const unrelatedRender = vi.fn()
    const other = createApp({
      setup() {
        const owner = getCurrentInstance()
        return () => {
          unrelatedRender(getCurrentInstance() === owner)
          return h('p', message.value)
        }
      },
    })
    app.config.warnHandler = vi.fn()
    if (appThrows)
      app.config.errorHandler = () => {
        throw appThrown
      }
    app.mount(document.createElement('div'))
    const root = document.createElement('div')
    other.mount(root)
    try {
      invalid.value = true
      await expect(nextTick()).rejects.toBe(appThrows ? appThrown : thrown)
      if (appThrows)
        expect(
          'Unhandled error during execution of app errorHandler',
        ).toHaveBeenWarned()
      const afterCapture = context()
      message.value = 'after'
      await nextTick()
      expect(root.innerHTML).toBe('<p>after</p>')
      expect(captured).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ name: 'InvalidCharacterError' }),
        true,
        false,
      )
      expect({
        ...afterCapture,
        unrelatedRender: unrelatedRender.mock.lastCall?.[0],
      }).toEqual({
        noInstance: true,
        noScope: true,
        tracking: true,
        unrelatedRender: true,
      })
    } finally {
      other.unmount()
      app.unmount()
    }
  },
)

test.each([false, true])(
  'ordinary beforeUpdate restores context (app handles error: %s)',
  async handled => {
    const state = ref(0)
    const thrown = new Error('ordinary hook failed')
    const called = vi.fn()
    const app = createApp({
      setup() {
        const owner = getCurrentInstance()
        onBeforeUpdate(() => {
          called(getCurrentInstance() === owner, shouldTrack)
          throw thrown
        })
        return () => h('p', state.value)
      },
    })
    app.config.warnHandler = vi.fn()
    const handler = vi.fn()
    if (handled) app.config.errorHandler = handler
    const root = document.createElement('div')
    app.mount(root)
    try {
      state.value++
      if (handled) {
        await nextTick()
        expect(handler.mock.calls[0][0]).toBe(thrown)
        expect(root.innerHTML).toBe('<p>1</p>')
      } else {
        await expect(nextTick()).rejects.toBe(thrown)
        expect(root.innerHTML).toBe('<p>0</p>')
      }
      expect(called).toHaveBeenCalledExactlyOnceWith(true, false)
      expect(context()).toEqual({
        noInstance: true,
        noScope: true,
        tracking: true,
      })
    } finally {
      app.unmount()
    }
  },
)
