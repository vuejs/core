import {
  createApp,
  createVaporApp,
  defineComponent,
  defineVaporComponent,
  h,
  installVaporComponentTransform,
} from 'vue'
import { describe } from '../utils'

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
