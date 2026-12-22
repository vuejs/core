import { describe } from 'vite-plus/test'
import {
  createComponentFixture,
  fixtureNames,
} from '@vue/runtime-vapor/__tests__/bench/component.fixtures'
import { compare } from './compare'

for (const name of fixtureNames) {
  describe(name, () => {
    compare(
      createComponentFixture(name, 'VDOM'),
      createComponentFixture(name, 'Vapor'),
    )
  })
}
