import { nextTick, reactive, ref } from '@vue/runtime-dom'
import { formatHtml, setupHydrationTest, testHydration } from './_helpers'

setupHydrationTest()

describe('Vapor Mode hydration', () => {
  describe('for', () => {
    test('basic v-for', async () => {
      const { container, data } = await testHydration(
        `<template>
          <span v-for="item in data" :key="item">{{ item }}</span>
        </template>`,
        undefined,
        ref(['a', 'b', 'c']),
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><span>a</span><span>b</span><span>c</span><!--]-->
        "
      `,
      )

      data.value.push('d')
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><span>a</span><span>b</span><span>c</span><span>d</span><!--]-->
        "
      `,
      )
    })

    test('v-for with type-annotated aliases', async () => {
      const { container, data } = await testHydration(
        `<template>
          <span v-for="(item: string, index: number) in data">{{ item }}{{ index }}</span>
        </template>`,
        undefined,
        ref(['a', 'b']),
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><span>a0</span><span>b1</span><!--]-->
        "
      `,
      )

      data.value.push('c')
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><span>a0</span><span>b1</span><span>c2</span><!--]-->
        "
      `,
      )
    })

    test('empty v-for', async () => {
      const { container, data } = await testHydration(
        `<template>
          <span v-for="item in data" :key="item">{{ item }}</span>
        </template>`,
        undefined,
        ref([]),
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><!--]-->
        "
      `,
      )

      data.value.push('a')
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[--><span>a</span><!--]-->
        "
      `,
      )
    })

    test('v-for with insertion parent + sibling component', async () => {
      const { container, data } = await testHydration(
        `<template>
          <div>
            <span v-for="item in data" :key="item">{{ item }}</span>
          </div>
          <components.Child/>
        </template>`,
        {
          Child: `<template><div>{{data.length}}</div></template>`,
        },
        ref(['a', 'b', 'c']),
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[$--><div>
        <!--[--><span>a</span><span>b</span><span>c</span><!--]-->
        </div><div>3</div><!--]-->
        "
      `,
      )

      data.value.push('d')
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[$--><div>
        <!--[--><span>a</span><span>b</span><span>c</span><span>d</span><!--]-->
        </div><div>4</div><!--]-->
        "
      `,
      )
    })

    test('v-for with static sibling + root sibling component', async () => {
      const { container, data } = await testHydration(
        `<template>
          <div>
            <span v-for="item in data" :key="item">{{ item }}</span>
            <div>1</div>
          </div>
          <components.Child/>
        </template>`,
        {
          Child: `<template><div>{{data.length}}</div></template>`,
        },
        ref(['a', 'b', 'c']),
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[$--><div>
        <!--[--><span>a</span><span>b</span><span>c</span><!--]-->
        <div>1</div></div><div>3</div><!--]-->
        "
      `,
      )

      data.value.push('d')
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "
        <!--[$--><div>
        <!--[--><span>a</span><span>b</span><span>c</span><span>d</span><!--]-->
        <div>1</div></div><div>4</div><!--]-->
        "
      `,
      )
    })

    test('v-for with insertion anchor', async () => {
      const { container, data } = await testHydration(
        `<template>
          <div>
            <span/>
            <span v-for="item in data" :key="item">{{ item }}</span>
            <span/>
          </div>
        </template>`,
        undefined,
        ref(['a', 'b', 'c']),
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<div><span></span>
        <!--[--><span>a</span><span>b</span><span>c</span><!--]-->
        <span></span></div>"
      `,
      )

      data.value.push('d')
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<div><span></span>
        <!--[--><span>a</span><span>b</span><span>c</span><span>d</span><!--]-->
        <span></span></div>"
      `,
      )

      data.value.splice(0, 1)
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<div><span></span>
        <!--[--><span>b</span><span>c</span><span>d</span><!--]-->
        <span></span></div>"
      `,
      )
    })

    test('consecutive v-for with insertion anchor', async () => {
      const { container, data } = await testHydration(
        `<template>
          <div>
            <span/>
            <span v-for="item in data" :key="item">{{ item }}</span>
            <span v-for="item in data" :key="item">{{ item }}</span>
            <span/>
          </div>
        </template>`,
        undefined,
        ref(['a', 'b', 'c']),
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<div><span></span>
        <!--[--><span>a</span><span>b</span><span>c</span><!--]-->
        <!--[--><span>a</span><span>b</span><span>c</span><!--]-->
        <span></span></div>"
      `,
      )

      data.value.push('d')
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<div><span></span>
        <!--[--><span>a</span><span>b</span><span>c</span><span>d</span><!--]-->
        <!--[--><span>a</span><span>b</span><span>c</span><span>d</span><!--]-->
        <span></span></div>"
      `,
      )

      data.value.splice(0, 2)
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<div><span></span>
        <!--[--><span>c</span><span>d</span><!--]-->
        <!--[--><span>c</span><span>d</span><!--]-->
        <span></span></div>"
      `,
      )
    })

    test('v-for on component', async () => {
      const { container, data } = await testHydration(
        `<template>
          <div>
            <components.Child v-for="item in data" :key="item"/>
          </div>
        </template>`,
        {
          Child: `<template><div>comp</div></template>`,
        },
        ref(['a', 'b', 'c']),
      )

      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<div>
        <!--[--><div>comp</div><div>comp</div><div>comp</div><!--]-->
        </div>"
      `,
      )

      data.value.push('d')
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<div>
        <!--[--><div>comp</div><div>comp</div><div>comp</div><div>comp</div><!--]-->
        </div>"
      `,
      )
    })

    test('v-for on component with slots', async () => {
      const { container, data } = await testHydration(
        `<template>
          <div>
            <components.Child v-for="item in data" :key="item">
              <span>{{ item }}</span>
            </components.Child>
          </div>
        </template>`,
        {
          Child: `<template><slot/></template>`,
        },
        ref(['a', 'b', 'c']),
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<div>
        <!--[-->
        <!--[--><span>a</span><!--]-->
        <!--[--><span>b</span><!--]-->
        <!--[--><span>c</span><!--]-->
        <!--]-->
        </div>"
      `,
      )

      data.value.push('d')
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<div>
        <!--[-->
        <!--[--><span>a</span><!--]-->
        <!--[--><span>b</span><!--]-->
        <!--[--><span>c</span><!--]-->
        <span>d</span><!--]-->
        </div>"
      `,
      )
    })

    test('on fragment component', async () => {
      const { container, data } = await testHydration(
        `<template>
          <div>
            <components.Child v-for="item in data" :key="item"/>
          </div>
        </template>`,
        {
          Child: `<template><div>foo</div>-bar-</template>`,
        },
        ref(['a', 'b', 'c']),
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<div>
        <!--[-->
        <!--[$--><div>foo</div>-bar-<!--]-->
        <!--[$--><div>foo</div>-bar-<!--]-->
        <!--[$--><div>foo</div>-bar-<!--]-->
        <!--]-->
        </div>"
      `,
      )

      data.value.push('d')
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<div>
        <!--[-->
        <!--[$--><div>foo</div>-bar-<!--]-->
        <!--[$--><div>foo</div>-bar-<!--]-->
        <!--[$--><div>foo</div>-bar-<!--]-->
        <div>foo</div>-bar-<!--]-->
        </div>"
      `,
      )
    })

    test('on component with non-hydration node', async () => {
      const data = ref({ show: true, msg: 'foo' })
      const { container } = await testHydration(
        `<template>
          <div>
            <components.Child v-for="item in 2" :key="item"/>
          </div>
        </template>`,
        {
          Child: `<template>
            <div>
              <div>
                <div v-if="data.show">{{ data.msg }}</div>
              </div>
              <span>non-hydration node</span>
            </div>
          </template>`,
        },
        data,
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<div>
        <!--[--><div><div><div>foo</div></div><span>non-hydration node</span></div><div><div><div>foo</div></div><span>non-hydration node</span></div><!--]-->
        </div>"
      `,
      )

      data.value.msg = 'bar'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<div>
        <!--[--><div><div><div>bar</div></div><span>non-hydration node</span></div><div><div><div>bar</div></div><span>non-hydration node</span></div><!--]-->
        </div>"
      `,
      )

      data.value.show = false
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`
        "<div>
        <!--[--><div><div><!--if--></div><span>non-hydration node</span></div><div><div><!--if--></div><span>non-hydration node</span></div><!--]-->
        </div>"
      `)

      data.value.show = true
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`
        "<div>
        <!--[--><div><div><div>bar</div><!--if--></div><span>non-hydration node</span></div><div><div><div>bar</div><!--if--></div><span>non-hydration node</span></div><!--]-->
        </div>"
      `)
    })

    test('multi-root v-if as a keyed template row', async () => {
      const data = ref({ items: [1, 2], show: true })
      const { container } = await testHydration(
        `<template>
          <ul>
            <template v-for="item in data.items" :key="item">
              <template v-if="data.show">
                <li>{{ item }}a</li>
                <li>{{ item }}b</li>
              </template>
            </template>
          </ul>
        </template>`,
        {},
        data,
      )
      const ul = container.querySelector('ul')!
      expect(ul.innerHTML).toBe(
        `<!--[--><!--[--><!--[--><li>1a</li><li>1b</li><!--]--><!--]--><!--[--><!--[--><li>2a</li><li>2b</li><!--]--><!--]--><!--]-->`,
      )
      data.value.show = false
      await nextTick()
      expect(ul.innerHTML).toBe(
        `<!--[--><!--[--><!--[--><!--]--><!--]--><!--[--><!--[--><!--]--><!--]--><!--]-->`,
      )
      expect(`Hydration children mismatch`).not.toHaveBeenWarned()
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()
    })

    test('rows that are nested lists', async () => {
      const data = ref({ groups: [[1, 2], [3]] })
      const { container } = await testHydration(
        `<template>
          <ul>
            <template v-for="group in data.groups" :key="group[0]">
              <li v-for="item in group" :key="item">{{ item }}</li>
            </template>
          </ul>
        </template>`,
        {},
        data,
      )
      const ul = container.querySelector('ul')!
      expect(ul.innerHTML).toBe(
        `<!--[--><!--[--><!--[--><li>1</li><li>2</li><!--]--><!--]--><!--[--><!--[--><li>3</li><!--]--><!--]--><!--]-->`,
      )
      data.value.groups[0].push(9)
      data.value.groups.push([4])
      await nextTick()
      expect(ul.innerHTML).toBe(
        `<!--[--><!--[--><!--[--><li>1</li><li>2</li><li>9</li><!--]--><!--]--><!--[--><!--[--><li>3</li><!--]--><!--]--><li>4</li><!--for--><!--]-->`,
      )
      expect(`Hydration children mismatch`).not.toHaveBeenWarned()
      expect(
        `Hydration completed but contains mismatches.`,
      ).not.toHaveBeenWarned()
    })

    test('with non-hydration node', async () => {
      const data = ref({ show: true, msg: 'foo' })
      const { container } = await testHydration(
        `<template>
          <div>
            <div v-for="item in 2">
              <div>
                <div v-if="data.show">{{ data.msg }}</div>
              </div>
              <span>non-hydration node</span>
            </div>
          </div>
        </template>`,
        {},
        data,
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<div>
        <!--[--><div><div><div>foo</div></div><span>non-hydration node</span></div><div><div><div>foo</div></div><span>non-hydration node</span></div><!--]-->
        </div>"
      `,
      )

      data.value.msg = 'bar'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<div>
        <!--[--><div><div><div>bar</div></div><span>non-hydration node</span></div><div><div><div>bar</div></div><span>non-hydration node</span></div><!--]-->
        </div>"
      `,
      )

      data.value.show = false
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`
        "<div>
        <!--[--><div><div><!--if--></div><span>non-hydration node</span></div><div><div><!--if--></div><span>non-hydration node</span></div><!--]-->
        </div>"
      `)

      data.value.show = true
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`
        "<div>
        <!--[--><div><div><div>bar</div><!--if--></div><span>non-hydration node</span></div><div><div><div>bar</div><!--if--></div><span>non-hydration node</span></div><!--]-->
        </div>"
      `)
    })

    test('empty interpolation row keeps the rest of its row', async () => {
      const data = reactive({
        lines: [
          { id: 1, v: 'a' },
          { id: 2, v: '' },
          { id: 3, v: 'b' },
        ],
      })
      const { container } = await testHydration(
        `<template>
          <p><template v-for="l in data.lines" :key="l.id">{{ l.v }}<br></template></p>
        </template>`,
        undefined,
        data,
      )
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<p>
        <!--[-->
        <!--[-->a<br><!--]-->
        <!--[--><br><!--]-->
        <!--[-->b<br><!--]-->
        <!--]-->
        </p>"
      `,
      )
      expect(`Hydration node mismatch`).not.toHaveBeenWarned()

      data.lines[1].v = 'M'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(
        `
        "<p>
        <!--[-->
        <!--[-->a<br><!--]-->
        <!--[-->M<br><!--]-->
        <!--[-->b<br><!--]-->
        <!--]-->
        </p>"
      `,
      )
    })

    test('state change in onMounted updates v-for class bindings', async () => {
      const data = ref({ items: ['a', 'b'], active: 'a' })
      const { container } = await testHydration(
        `<script setup vapor>
          import { onMounted } from 'vue'
          const data = _data
          onMounted(() => {
            data.value.active = 'b'
          })
        </script>
        <template>
          <span v-for="item in data.items" :key="item" :class="{ active: data.active === item }">{{ item }}</span>
        </template>`,
        undefined,
        data,
      )
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`
        "
        <!--[--><span class="">a</span><span class="active">b</span><!--]-->
        "
      `)
    })

    test('nested v-for in a conditional template row', async () => {
      const data = reactive({
        rows: [
          { id: 1, show: true, items: [1, 2] },
          { id: 2, show: true, items: [3] },
        ],
      })
      const { container } = await testHydration(
        `<template>
          <ul>
            <template v-for="r in data.rows" :key="r.id">
              <template v-if="r.show">
                <li v-for="j in r.items" :key="j">{{ j }}</li>
              </template>
            </template>
          </ul>
        </template>`,
        {},
        data,
      )

      expect(`Hydration children mismatch`).not.toHaveBeenWarned()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`
        "<ul>
        <!--[-->
        <!--[-->
        <!--[--><li>1</li><li>2</li><!--]-->
        <!--]-->
        <!--[-->
        <!--[--><li>3</li><!--]-->
        <!--]-->
        <!--]-->
        </ul>"
      `)

      data.rows[0].items.push(4)
      await nextTick()
      expect(
        [...container.querySelectorAll('li')].map(li => li.textContent),
      ).toEqual(['1', '2', '4', '3'])

      data.rows[0].show = false
      await nextTick()
      expect(
        [...container.querySelectorAll('li')].map(li => li.textContent),
      ).toEqual(['3'])
    })

    test('dynamic component that renders nothing, at the end of a row element', async () => {
      const { container, data } = await testHydration(
        `<template>
          <div v-for="i in 2" :key="i" class="card"><component :is="components[data]" /></div>
        </template>`,
        {
          empty: `<template><b v-if="false">empty</b></template>`,
          full: `<template><b>full</b></template>`,
        },
        ref('empty'),
      )
      data.value = 'full'
      await nextTick()
      expect(formatHtml(container.innerHTML)).toMatchInlineSnapshot(`
        "
        <!--[--><div class="card"><b>full</b><!--dynamic-component--></div><div class="card"><b>full</b><!--dynamic-component--></div><!--]-->
        "
      `)
    })

    test('shares scope and disposes hydrated and client-created rows in the same list', async () => {
      const { app, container, data } = await testHydration(
        `<template>
          <main><components.Child v-for="id in data.items" :key="id" :id="id" /></main>
        </template>`,
        {
          Child: `<script setup vapor>
            import { onUnmounted } from 'vue'
            const props = defineProps(['id'])
            onUnmounted(() => _data.value.unmounted.push(props.id))
          </script>
          <template><i>{{props.id}}</i></template>`,
        },
        ref({ items: [1, 2], unmounted: [] }),
      )
      const first = container.querySelector('i')
      data.value.items = [3, 1]
      await nextTick()
      expect(container.textContent).toBe('31')
      expect(container.querySelectorAll('i')[1]).toBe(first)
      expect(data.value.unmounted).toEqual([2])
      app.unmount()
      await nextTick()
      expect(data.value.unmounted).toEqual([2, 3, 1])
    })
  })
})
