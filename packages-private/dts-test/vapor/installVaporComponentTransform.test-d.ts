import {
  type GenericComponentInstance,
  createApp,
  createVaporApp,
  defineComponent,
  defineVaporComponent,
  h,
  installVaporComponentTransform,
} from 'vue'
import { describe, expectType } from '../utils'

describe('installVaporComponentTransform accepts component stubs', () => {
  const app = createVaporApp({})
  const SetupFnStub = defineComponent(
    (props: { label: string }) => () => h('b', props.label),
    { props: ['label'] },
  )
  const OptionsStub = defineComponent({
    props: { label: String },
    setup: () => () => h('b'),
  })
  const VaporStub = defineVaporComponent({ props: { label: String } })

  installVaporComponentTransform(app, () => SetupFnStub)
  installVaporComponentTransform(app, () => OptionsStub)
  installVaporComponentTransform(app, () => VaporStub)
  installVaporComponentTransform(app, type => type)
  installVaporComponentTransform(createApp({}), type => type)
})

describe('installVaporComponentTransform exposes a generic scope owner', () => {
  installVaporComponentTransform(createVaporApp({}), (type, owner) => {
    expectType<GenericComponentInstance | null>(owner)
    expectType<typeof owner>({} as GenericComponentInstance | null)
    return type
  })
})
