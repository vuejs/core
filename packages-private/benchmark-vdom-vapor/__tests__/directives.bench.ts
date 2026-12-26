import { describe } from 'vite-plus/test'
import {
  createDirectiveFixture,
  directiveFixtureNames,
} from '@vue/runtime-vapor/__tests__/bench/directives.fixtures'
import { compare } from './compare'

for (const name of directiveFixtureNames) {
  describe(name, () => {
    compare(
      createDirectiveFixture(name, 'VDOM'),
      createDirectiveFixture(name, 'Vapor'),
    )
  })
}
