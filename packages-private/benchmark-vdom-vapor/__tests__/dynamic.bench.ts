import { describe } from 'vite-plus/test'
import {
  createDynamicFixture,
  dynamicFixtureNames,
} from '@vue/runtime-vapor/__tests__/bench/dynamic.fixtures'
import { compare } from './compare'

for (const name of dynamicFixtureNames) {
  describe(name, () => {
    compare(
      createDynamicFixture(name, 'VDOM'),
      createDynamicFixture(name, 'Vapor'),
    )
  })
}
