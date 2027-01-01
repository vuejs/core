import {
  type ComponentPublicInstance,
  createApp,
  defineComponent,
  h,
  nextTick,
  onErrorCaptured,
  ref,
  warn,
} from '../src'
import { xlinkNS } from '../src/modules/attrs'

describe('DOM patch errors', () => {
  test.each(['parent', 'child'])(
    'captures a failed child attribute patch during a %s-driven update',
    async driver => {
      const state = ref('initial')
      const capture = vi.fn(
        (
          _error: unknown,
          _child: ComponentPublicInstance | null,
          _info: string,
        ) => false as const,
      )
      const appHandler = vi.fn()
      let child: ComponentPublicInstance | null = null
      const Child = defineComponent({
        props: { state: String },
        setup(props) {
          return () => {
            const value = driver === 'parent' ? props.state : state.value
            return h(
              'a',
              value === 'invalid'
                ? { 'bad name': '', title: 'patched' }
                : { title: value },
              value,
            )
          }
        },
      })
      const app = createApp({
        setup() {
          onErrorCaptured(capture)
          return () =>
            h(Child, {
              state: driver === 'parent' ? state.value : undefined,
              ref: instance => (child = instance as ComponentPublicInstance),
            })
        },
      })
      app.config.errorHandler = appHandler
      const root = document.createElement('div')
      app.mount(root)

      try {
        expect(root.innerHTML).toBe('<a title="initial">initial</a>')

        state.value = 'invalid'
        await nextTick()
        expect(capture).toHaveBeenCalledTimes(1)
        const [[error, source, info]] = capture.mock.calls
        expect(error).toMatchObject({ name: 'InvalidCharacterError' })
        expect(child).not.toBeNull()
        expect(source).toBe(child)
        expect(info).toBe('component update')
        expect(appHandler).not.toHaveBeenCalled()
        expect(root.innerHTML).toBe('<a title="patched">invalid</a>')

        state.value = 'recovered'
        await nextTick()
        expect(root.innerHTML).toBe('<a title="recovered">recovered</a>')
        expect(capture).toHaveBeenCalledTimes(1)
        expect(appHandler).not.toHaveBeenCalled()
      } finally {
        app.unmount()
      }

      expect(root.innerHTML).toBe('')
    },
  )

  test('propagates a failed attribute patch when replacing a keyed child', async () => {
    const invalid = ref(false)
    const capture = vi.fn()
    const appHandler = vi.fn()
    const Child = defineComponent({
      props: { invalid: Boolean },
      setup: props => () => h('a', props.invalid ? { 'bad name': '' } : {}),
    })
    const app = createApp({
      setup() {
        onErrorCaptured(capture)
        return () => h(Child, { key: +invalid.value, invalid: invalid.value })
      },
    })
    app.config.errorHandler = appHandler
    const root = document.createElement('div')
    app.mount(root)

    try {
      const initial = root.firstChild
      invalid.value = true
      await nextTick()

      expect(capture).toHaveBeenCalledTimes(1)
      const [[error, source, info]] = capture.mock.calls
      expect(error).toMatchObject({ name: 'InvalidCharacterError' })
      expect(source.$el).toBe(root.firstChild)
      expect(info).toBe('component update')
      expect(appHandler).toHaveBeenCalledTimes(1)
      expect(appHandler.mock.calls[0][0]).toBe(error)
      expect(appHandler.mock.calls[0][1]).toBe(source)
      expect(appHandler.mock.calls[0][2]).toBe(info)
      expect(capture.mock.invocationCallOrder[0]).toBeLessThan(
        appHandler.mock.invocationCallOrder[0],
      )
      expect(root.innerHTML).toBe('<a></a>')
      expect(root.firstChild).not.toBe(initial)
    } finally {
      app.unmount()
    }

    expect(root.innerHTML).toBe('')
  })

  test('reports an unhandled attribute error and allows another update', async () => {
    const invalid = ref(false)
    const Child = defineComponent({
      props: { invalid: Boolean },
      setup: props => () =>
        h(
          'a',
          props.invalid ? { 'bad name': '' } : {},
          props.invalid ? 'invalid' : 'valid',
        ),
    })
    const app = createApp({
      render: () => h(Child, { invalid: invalid.value }),
    })
    const warnHandler = vi.fn()
    app.config.warnHandler = warnHandler
    const root = document.createElement('div')
    app.mount(root)

    try {
      invalid.value = true
      await expect(nextTick()).rejects.toMatchObject({
        name: 'InvalidCharacterError',
      })
      expect(warnHandler).toHaveBeenCalledTimes(1)
      expect(warnHandler.mock.calls[0][0]).toBe(
        'Unhandled error during execution of component update',
      )
      expect(warnHandler.mock.calls[0][1].$el).toBe(root.firstChild)
      expect(root.innerHTML).toBe('<a>invalid</a>')

      warn('warning outside the component update')
      expect('warning outside the component update').toHaveBeenWarned()
      expect(warnHandler).toHaveBeenCalledTimes(1)

      invalid.value = false
      await nextTick()
      expect(root.innerHTML).toBe('<a>valid</a>')
    } finally {
      app.unmount()
    }
  })

  test.each([false, true])(
    'delivers later child errors after a rejection (throwing app handler: %s)',
    async throwingHandler => {
      const invalid = ref(false)
      const capture = vi.fn()
      const handlerError = new Error('app handler failed')
      const Child = defineComponent({
        props: { invalid: Boolean, label: String },
        setup: props => () =>
          h('a', props.invalid ? { 'bad name': '' } : {}, props.label),
      })
      const Boundary = defineComponent({
        props: { invalid: Boolean },
        setup(props) {
          onErrorCaptured((...args) => {
            capture(...args)
            return false
          })
          return () => h(Child, { invalid: props.invalid, label: 'second' })
        },
      })
      const app = createApp({
        render: () =>
          h('div', [
            h(Child, { invalid: invalid.value, label: 'first' }),
            h(Boundary, { invalid: invalid.value }),
          ]),
      })
      const warnHandler = vi.fn()
      app.config.warnHandler = warnHandler
      if (throwingHandler) {
        app.config.errorHandler = () => {
          throw handlerError
        }
      }
      const root = document.createElement('div')
      app.mount(root)
      const setter = vi.spyOn(Element.prototype, 'setAttribute')

      try {
        invalid.value = true
        const failure = await nextTick().catch((error: unknown) => error)
        const throws = setter.mock.results.filter(
          result => result.type === 'throw',
        )
        expect(throws).toHaveLength(2)
        expect(failure).toBe(throwingHandler ? handlerError : throws[0].value)
        if (throwingHandler) {
          expect(
            'Unhandled error during execution of app errorHandler',
          ).toHaveBeenWarned()
        } else {
          expect(warnHandler).toHaveBeenCalledTimes(1)
        }
        expect(capture).toHaveBeenCalledTimes(1)
        expect(capture.mock.calls[0][0]).toBe(throws[1].value)
        expect(capture.mock.calls[0][1].$el).toBe(root.querySelectorAll('a')[1])
        expect(capture.mock.calls[0][2]).toBe('component update')
      } finally {
        setter.mockRestore()
        app.unmount()
      }
    },
  )

  test('attributes an invalid xlink name to the SVG child during an update', async () => {
    const invalid = ref(false)
    const capture = vi.fn()
    const appHandler = vi.fn()
    const Child = defineComponent({
      props: { invalid: Boolean },
      setup: props => () =>
        h(
          'use',
          props.invalid
            ? { 'xlink:bad name': '', 'xlink:href': '#next' }
            : { 'xlink:href': '#initial' },
        ),
    })
    const app = createApp({
      setup() {
        onErrorCaptured((...args) => {
          capture(...args)
          return false
        })
        return () => h('svg', [h(Child, { invalid: invalid.value })])
      },
    })
    app.config.errorHandler = appHandler
    const root = document.createElement('div')
    app.mount(root)
    try {
      const element = root.querySelector('use')!
      expect(element.getAttributeNS(xlinkNS, 'href')).toBe('#initial')
      invalid.value = true
      await nextTick()
      expect(capture).toHaveBeenCalledTimes(1)
      const [[error, source, info]] = capture.mock.calls
      expect(error).toMatchObject({ name: 'InvalidCharacterError' })
      expect(source.$el).toBe(element)
      expect(info).toBe('component update')
      expect(appHandler).not.toHaveBeenCalled()
      expect(element.getAttributeNS(xlinkNS, 'href')).toBe('#next')
    } finally {
      app.unmount()
    }
  })
})
