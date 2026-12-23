import { createSlot, defineComponent, defineVaporComponent } from 'vue'

const _CustomPropsNotErased = defineComponent({
  props: {},
  setup() {},
})

// #8376
export const CustomPropsNotErased =
  _CustomPropsNotErased as typeof _CustomPropsNotErased & {
    foo: string
  }

// the emitted type of a Vapor component expands `Block` and names its members
export const VaporComponentWithBlock = defineVaporComponent({
  setup: () => createSlot(),
})
