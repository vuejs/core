import { type ShallowRef, nextTick, ref } from '@vue/runtime-dom'
import { defineVaporCustomElement } from '../../src'
import { compile, makeRender } from '../_utils'
import { testHydration } from '../hydration/_helpers'

const define = makeRender()

// Keep these cases independent of tests that create dynamic components.
test('static ref on a shadow DOM slot outlet exposes the native slot', async () => {
  let outlet!: ShallowRef<HTMLSlotElement | null>
  const Child = compile(
    `<script setup vapor>
      import { useTemplateRef } from 'vue'
      const outlet = useTemplateRef('outlet')
      _components.capture(outlet)
    </script>
    <template><slot ref="outlet" /></template>`,
    ref({}),
    { capture: (r: typeof outlet) => (outlet = r) },
  )
  customElements.define('ref-outlet', defineVaporCustomElement(Child))
  const el = document.createElement('ref-outlet')
  const button = document.createElement('button')
  el.appendChild(button)
  document.body.appendChild(el)
  expect(outlet.value).toBeInstanceOf(HTMLSlotElement)
  expect(outlet.value).toBe(el.shadowRoot!.querySelector('slot'))
  expect(outlet.value!.assignedElements()).toEqual([button])
  el.remove()
  await nextTick()
  expect(outlet.value).toBeNull()
})

test('static ref follows a slot outlet when its name changes', async () => {
  const data = ref('first')
  let outlet!: ShallowRef<Element | null>
  const Child = compile(
    `<script setup vapor>
      import { useTemplateRef } from 'vue'
      const name = _data
      const outlet = useTemplateRef('outlet')
      _components.capture(outlet)
    </script>
    <template><slot :name="name" ref="outlet" /></template>`,
    data,
    { capture: (r: typeof outlet) => (outlet = r) },
  )
  const App = compile(
    `<template>
      <components.Child>
        <template #first><button /></template>
        <template #second><input /></template>
      </components.Child>
    </template>`,
    data,
    { Child },
  )

  const { host, app } = define(App).render()
  expect(outlet.value).toBeInstanceOf(HTMLButtonElement)
  expect(outlet.value).toBe(host.querySelector('button'))
  data.value = 'second'
  await nextTick()
  expect(outlet.value).toBeInstanceOf(HTMLInputElement)
  expect(outlet.value).toBe(host.querySelector('input'))
  app.unmount()
  expect(outlet.value).toBeNull()
})

test('function ref follows a hydrated slot outlet and clears the previous target', async () => {
  const capture = vi.fn()
  const data = ref({ name: 'first', capture })
  const { app, container } = await testHydration(
    `<template>
      <components.Child>
        <template #first><button /></template>
        <template #second><input /></template>
      </components.Child>
    </template>`,
    {
      Child: `<template><slot :name="data.name" :ref="data.capture" /></template>`,
    },
    data,
  )

  const button = container.querySelector('button')
  data.value.name = 'second'
  await nextTick()
  const input = container.querySelector('input')
  app.unmount()
  container.remove()
  expect(capture.mock.calls.map(([el]) => el)).toEqual([
    button,
    null,
    input,
    null,
  ])
})

test('a slot outlet ref follows switches between content and fallback', async () => {
  const data = ref({ name: 'default' })
  const capture = vi.fn()
  const Child = compile(
    `<template>
      <slot :name="data.name" :ref="components.capture"><span /></slot>
    </template>`,
    data,
    { capture },
  )
  const App = compile(
    `<template><components.Child><button /></components.Child></template>`,
    data,
    { Child },
  )
  const { host, app } = define(App).render()
  const button = host.querySelector('button')
  data.value.name = 'missing'
  await nextTick()
  const fallback = host.querySelector('span')
  expect(fallback).toBeInstanceOf(HTMLSpanElement)
  data.value.name = 'default'
  await nextTick()
  const next = host.querySelector('button')
  app.unmount()
  expect(capture.mock.calls.map(([el]) => el)).toEqual([
    button,
    null,
    fallback,
    null,
    next,
    null,
  ])
})
