import { BindingTypes, compile as compileDOM } from '@vue/compiler-dom'
import { compile as compileVapor } from '@vue/compiler-vapor'
import type { ComponentPropsOptions } from 'vue'
import * as Vue from 'vue'

/**
 * Realistic user-scenario hydration fixtures shared by `hydration.bench.ts`
 * and `packages-private/benchmark-vdom-vapor/__tests__/hydration.bench.ts`.
 *
 * The markup strings reproduce real SSR output shapes (captured from the
 * `compile(..., { ssr: true })` + `renderToString` pipeline the hydration specs
 * use). They are written out rather than produced by the SSR compiler so the
 * bench can run in a browser, where `@vue/compiler-sfc` is unavailable.
 *
 * Because a wrong shape would silently send the bench through mismatch
 * recovery instead of the adoption path it means to measure,
 * `__tests__/hydration/benchFixtures.spec.ts` asserts every fixture's markup
 * is what the SSR compiler renders for both its Vapor and VDOM components
 * (compiled from `sources`) and that both hydrate with no mismatch.
 */

const N = 200

export interface FixtureSource {
  template: string
  setupState: Record<string, any>
  props?: ComponentPropsOptions
  scopeId?: string
}

export interface HydrationFixture {
  name: string
  count: number
  comp: any
  vdomComp: any
  html: string
}

export interface HydrationFixturesBundle {
  fixtures: HydrationFixture[]
  /** The template and setup state each Vapor fixture component was compiled from. */
  sources: Map<any, FixtureSource>
}

function compileToRender(
  runtime: Record<string, any>,
  isVapor: boolean,
  template: string,
  bindingMetadata?: Record<string, BindingTypes>,
  scopeId?: string,
): any {
  const compile = isVapor ? compileVapor : compileDOM
  const { code } = compile(template, {
    mode: 'module',
    prefixIdentifiers: true,
    hoistStatic: true,
    cacheHandlers: true,
    isProd: true,
    bindingMetadata,
    scopeId,
  })
  const transformed = code
    .replace(/\bimport {/g, 'const {')
    .replace(/ as _/g, ': _')
    .replace(/} from ['"]vue['"];?/g, '} = Vue;')
    .replace(/export function render/, 'function render')
  return new Function('Vue', `${transformed}\nreturn render`)(runtime)
}

const range = (count: number, fn: (i: number) => string) =>
  Array.from({ length: count }, (_, i) => fn(i)).join('')

const noop = () => {}

const docSections = range(
  N,
  i =>
    `<section class="doc-section"><h2 id="sec-${i}">Section ${i}: Hydration Guide</h2><p>Vapor adopts existing <code>DOM</code> nodes directly with <strong>minimal</strong> overhead and <a href="/guide/sec-${i}">read more</a>.</p><pre><code>const app = createVaporSSRApp(App)</code></pre></section>`,
)
const docTitle = 'Vue Vapor SSR & Hydration'
const docUpdated = '2026-12-26'

const cartItems = Array.from({ length: N }, (_, i) => ({
  id: i,
  name: `Product ${i}`,
  qty: (i % 4) + 1,
  price: `$${((i + 10) * ((i % 4) + 1)).toFixed(2)}`,
}))

const articles = Array.from({ length: N }, (_, i) => ({
  id: i,
  title: `Understanding Vapor Hydration #${i}`,
  author: `Author ${i % 12}`,
  date: '2026-12-26',
  summary: `Practical guide to SSR hydration performance and DOM adoption (${i}).`,
  href: `/articles/${i}`,
  target: i % 5 === 0 ? '_blank' : undefined,
  featured: i % 4 === 0,
}))

const features = Array.from({ length: N }, (_, i) => ({
  id: i,
  title:
    i % 2 === 0
      ? `Feature ${i}: Fast SSR & Hydration`
      : `Feature ${i}: Compile-Time Static Paths`,
  details: `Built on Vite and Vue 3.6 with direct DOM adoption and fine-grained reactivity (${i}).`,
  link: `/features/${i}`,
  linkText: 'Learn more',
}))

const settingsFields = Array.from({ length: N }, (_, i) => ({
  id: `field-${i}`,
  label: `Setting ${i}`,
  value: `value-${i}`,
  placeholder: `Enter setting ${i}`,
  role: i % 3 === 0 ? 'admin' : 'editor',
  visible: i % 4 !== 0,
}))

const navItems = Array.from({ length: N }, (_, i) => ({
  id: i,
  text: i % 3 === 0 ? `API & Reference ${i}` : `Guide Topic ${i}`,
  link: i % 2 === 0 ? `/guide/topic-${i}` : undefined,
  active: i === 3,
  badge: i % 5 === 0 ? 'new' : undefined,
}))

const orders = Array.from({ length: N }, (_, i) => ({
  id: 1000 + i,
  title: `Order #${1000 + i}`,
  customer: `Customer ${i % 25}`,
  status: i % 3,
  pinned: i % 4 === 0,
  url: `/orders/${1000 + i}`,
}))

const panels = Array.from({ length: N }, (_, i) => ({
  id: i,
  title: `Panel ${i}`,
  body: `Summary metrics and recent activity for panel ${i}.`,
  hasBadge: i % 2 === 0,
  badge: `v${(i % 3) + 1}.0`,
}))

const faqs = Array.from({ length: N }, (_, i) => ({
  id: i,
  term: `Question ${i}: How does hydration work?`,
  summary: `Existing server-rendered elements are adopted in place without rebuilding the DOM (${i}).`,
  doc: `/faq/${i}`,
}))

const feedEntries = Array.from({ length: N }, (_, i) => ({
  id: i,
  isPost: i % 2 === 0,
  title: i % 2 === 0 ? `Release Notes ${i}` : `Community Quote ${i}`,
  meta: i % 2 === 0 ? `5 min read · #${i}` : `— Maintainer ${i % 10}`,
  body: `Real-world feed entry content for item ${i}.`,
}))

export function createHydrationFixtures(
  runtime: Record<string, any> = Vue,
): HydrationFixturesBundle {
  const sources = new Map<any, FixtureSource>()
  const vdomTwins = new Map<any, any>()

  function buildComponent(
    isVapor: boolean,
    template: string,
    setupState: Record<string, any> = {},
    props?: ComponentPropsOptions,
    scopeId?: string,
  ): any {
    const resolvedState: Record<string, any> = {}
    const bindingMetadata: Record<string, BindingTypes> = {}
    if (props) {
      for (const key of Array.isArray(props) ? props : Object.keys(props)) {
        bindingMetadata[key] = BindingTypes.PROPS
      }
    }
    for (const key in setupState) {
      const val = setupState[key]
      resolvedState[key] =
        !isVapor && vdomTwins.has(val) ? vdomTwins.get(val) : val
      bindingMetadata[key] = BindingTypes.SETUP_CONST
    }
    const comp: any = {
      __vapor: isVapor,
      props,
      render: compileToRender(
        runtime,
        isVapor,
        template,
        bindingMetadata,
        scopeId,
      ),
      setup: () => resolvedState,
    }
    if (scopeId) comp.__scopeId = scopeId
    return comp
  }

  function component(
    template: string,
    setupState: Record<string, any> = {},
    props?: ComponentPropsOptions,
    scopeId?: string,
  ): any {
    const vaporComp = buildComponent(true, template, setupState, props, scopeId)
    const vdomComp = buildComponent(false, template, setupState, props, scopeId)
    sources.set(vaporComp, { template, setupState, props, scopeId })
    vdomTwins.set(vaporComp, vdomComp)
    return vaporComp
  }

  function makeFixture(
    name: string,
    comp: any,
    html: string,
  ): HydrationFixture {
    return {
      name,
      count: N,
      comp,
      vdomComp: vdomTwins.get(comp),
      html,
    }
  }

  const PriceTag = component(`<output class="price">{{ price }}</output>`, {}, [
    'price',
  ])
  const CartRow = component(
    `<li class="cart-row"><span class="name">{{ name }}</span><button class="inc" @click="onInc">{{ qty }} +</button><PriceTag :price="price" /><button class="rm" @click="onRm">Remove</button></li>`,
    { PriceTag },
    ['name', 'qty', 'price', 'onInc', 'onRm'],
  )
  const ArticleCard = component(
    `<article class="card" :class="{ featured }"><h3><a :href="href" :title="title" :target="target" :aria-label="title">{{ title }}</a></h3><p class="meta"><span>{{ author }}</span><time>{{ date }}</time></p><p class="summary">{{ summary }}</p></article>`,
    {},
    ['title', 'author', 'date', 'summary', 'href', 'target', 'featured'],
    'data-v-art-c',
  )
  const PanelCard = component(
    `<section class="panel"><header class="panel-head"><h3>{{ title }}</h3><span class="panel-badge"><slot name="badge"><span class="default-badge">Default</span></slot></span></header><div class="panel-body"><slot /></div></section>`,
    {},
    ['title'],
  )
  const PostCard = component(
    `<article class="post"><h3>{{ title }}</h3><p class="meta">{{ meta }}</p><p>{{ body }}</p></article>`,
    {},
    ['title', 'meta', 'body'],
  )
  const QuoteCard = component(
    `<blockquote class="quote"><p>{{ body }}</p><footer><strong>{{ title }}</strong><span>{{ meta }}</span></footer></blockquote>`,
    {},
    ['title', 'meta', 'body'],
  )

  const fixtures: HydrationFixture[] = [
    // 1. Static-heavy documentation article with dynamic header metadata.
    makeFixture(
      'docs article',
      component(
        `<article class="vp-doc"><header><h1>{{ docTitle }}</h1><time>{{ docUpdated }}</time></header><div class="content">${docSections}</div></article>`,
        { docTitle, docUpdated },
      ),
      `<article class="vp-doc"><header><h1>Vue Vapor SSR &amp; Hydration</h1><time>${docUpdated}</time></header><div class="content">${docSections}</div></article>`,
    ),

    // 2. E-commerce shopping cart with nested child components & event listeners.
    makeFixture(
      'shopping cart',
      component(
        `<section class="cart"><h2>Shopping Cart</h2><ul><CartRow v-for="item in cartItems" :key="item.id" :name="item.name" :qty="item.qty" :price="item.price" :on-inc="noop" :on-rm="noop" /></ul></section>`,
        { cartItems, CartRow, noop },
      ),
      `<section class="cart"><h2>Shopping Cart</h2><ul><!--[-->${range(
        N,
        i =>
          `<li class="cart-row"><span class="name">${cartItems[i].name}</span><button class="inc">${cartItems[i].qty} +</button><output class="price">${cartItems[i].price}</output><button class="rm">Remove</button></li>`,
      )}<!--]--></ul></section>`,
    ),

    // 3. Scoped blog/article feed with dynamic classes, reflected DOM props & attrs.
    makeFixture(
      'article feed (scoped)',
      component(
        `<main class="feed"><ArticleCard v-for="a in articles" :key="a.id" :title="a.title" :author="a.author" :date="a.date" :summary="a.summary" :href="a.href" :target="a.target" :featured="a.featured" /></main>`,
        { articles, ArticleCard },
        undefined,
        'data-v-art-p',
      ),
      `<main class="feed" data-v-art-p><!--[-->${range(N, i => {
        const a = articles[i]
        const cls = a.featured ? 'card featured' : 'card'
        const target = a.target ? ` target="${a.target}"` : ''
        return `<article class="${cls}" data-v-art-p data-v-art-c><h3 data-v-art-c><a href="${a.href}" title="${a.title}"${target} aria-label="${a.title}" data-v-art-c>${a.title}</a></h3><p class="meta" data-v-art-c><span data-v-art-c>${a.author}</span><time data-v-art-c>${a.date}</time></p><p class="summary" data-v-art-c>${a.summary}</p></article>`
      })}<!--]--></main>`,
    ),

    // 4. Landing page feature grid using v-html for headings & descriptions (incl. bare `&`).
    makeFixture(
      'feature grid (v-html)',
      component(
        `<section class="features"><div v-for="f in features" :key="f.id" class="feature"><h2 class="title"><bdi v-html="f.title"></bdi></h2><p class="details"><bdi v-html="f.details"></bdi></p><a class="more" :href="f.link"><bdi v-html="f.linkText"></bdi></a></div></section>`,
        { features },
      ),
      `<section class="features"><!--[-->${range(N, i => {
        const f = features[i]
        return `<div class="feature"><h2 class="title"><bdi>${f.title}</bdi></h2><p class="details"><bdi>${f.details}</bdi></p><a class="more" href="${f.link}"><bdi>${f.linkText}</bdi></a></div>`
      })}<!--]--></section>`,
    ),

    // 5. Settings form with inputs, selects/options, and v-show conditional fields.
    makeFixture(
      'settings form',
      component(
        `<form class="settings"><div v-for="f in settingsFields" :key="f.id" class="field" v-show="f.visible"><label :for="f.id">{{ f.label }}</label><input :id="f.id" :value="f.value" :placeholder="f.placeholder"><select :value="f.role"><option :value="f.role">{{ f.role }}</option><option value="viewer">viewer</option></select></div></form>`,
        { settingsFields },
      ),
      `<form class="settings"><!--[-->${range(N, i => {
        const f = settingsFields[i]
        const style = f.visible ? '' : 'display:none;'
        return `<div class="field" style="${style}"><label for="${f.id}">${f.label}</label><input id="${f.id}" value="${f.value}" placeholder="${f.placeholder}"><select value="${f.role}"><option value="${f.role}">${f.role}</option><option value="viewer">viewer</option></select></div>`
      })}<!--]--></form>`,
    ),

    // 6. Data table with v-if / v-else-if / v-else status badges and optional flag.
    makeFixture(
      'order table (v-if)',
      component(
        `<table class="orders"><tbody><tr v-for="o in orders" :key="o.id"><td>{{ o.title }}</td><td>{{ o.customer }}</td><td><span v-if="o.status === 0" class="ok">Active</span><em v-else-if="o.status === 1" class="warn">Pending</em><strong v-else class="err">Closed</strong></td><td><small v-if="o.pinned" class="pin">Pinned</small><a :href="o.url">Details</a></td></tr></tbody></table>`,
        { orders },
      ),
      `<table class="orders"><tbody><!--[-->${range(N, i => {
        const o = orders[i]
        const status =
          o.status === 0
            ? `<span class="ok">Active</span>`
            : o.status === 1
              ? `<em class="warn">Pending</em>`
              : `<strong class="err">Closed</strong>`
        const pin = o.pinned ? `<small class="pin">Pinned</small>` : `<!---->`
        return `<tr><td>${o.title}</td><td>${o.customer}</td><td>${status}</td><td>${pin}<a href="${o.url}">Details</a></td></tr>`
      })}<!--]--></tbody></table>`,
    ),

    // 7. Slotted dashboard panels exercising both provided slot content and fallback slots.
    makeFixture(
      'slotted panels',
      component(
        `<div class="dashboard"><PanelCard v-for="p in panels" :key="p.id" :title="p.title"><template v-if="p.hasBadge" #badge><span class="custom-badge">{{ p.badge }}</span></template><p>{{ p.body }}</p></PanelCard></div>`,
        { panels, PanelCard },
      ),
      `<div class="dashboard"><!--[-->${range(N, i => {
        const p = panels[i]
        const badge = p.hasBadge
          ? `<!--[--><span class="custom-badge">${p.badge}</span><!--]-->`
          : `<!--[!--><span class="default-badge">Default</span><!--]-->`
        return `<section class="panel"><header class="panel-head"><h3>${p.title}</h3><span class="panel-badge">${badge}</span></header><div class="panel-body"><!--[--><p>${p.body}</p><!--]--></div></section>`
      })}<!--]--></div>`,
    ),

    // 8. FAQ definition list with multi-root <template v-for> entries (<dt> + <dd>).
    makeFixture(
      'faq list (multi-root)',
      component(
        `<dl class="faq"><template v-for="q in faqs" :key="q.id"><dt class="term">{{ q.term }}</dt><dd class="desc"><span>{{ q.summary }}</span><a :href="q.doc">Docs</a></dd></template></dl>`,
        { faqs },
      ),
      `<dl class="faq"><!--[-->${range(N, i => {
        const q = faqs[i]
        return `<!--[--><dt class="term">${q.term}</dt><dd class="desc"><span>${q.summary}</span><a href="${q.doc}">Docs</a></dd><!--]-->`
      })}<!--]--></dl>`,
    ),

    // 9. Docs sidebar navigation (<component :is="tag">, v-html label, optional badge).
    // Keep dynamic-component fixtures last so fragmentRefState stays isolated.
    makeFixture(
      'sidebar navigation',
      component(
        `<nav class="sidebar"><ul><li v-for="item in navItems" :key="item.id" class="nav-item" :class="{ active: item.active }"><component :is="item.link ? 'a' : 'span'" class="nav-link" :href="item.link" :aria-current="item.active ? 'page' : undefined"><bdi v-html="item.text"></bdi></component><span v-if="item.badge" class="badge">{{ item.badge }}</span></li></ul></nav>`,
        { navItems },
      ),
      `<nav class="sidebar"><ul><!--[-->${range(N, i => {
        const it = navItems[i]
        const cls = it.active ? 'active nav-item' : 'nav-item'
        const tag = it.link ? 'a' : 'span'
        const href = it.link ? ` href="${it.link}"` : ''
        const cur = it.active ? ` aria-current="page"` : ''
        const badge = it.badge
          ? `<span class="badge">${it.badge}</span>`
          : `<!---->`
        return `<li class="${cls}"><${tag} class="nav-link"${href}${cur}><bdi>${it.text}</bdi></${tag}>${badge}</li>`
      })}<!--]--></ul></nav>`,
    ),

    // 10. Polymorphic feed switching between PostCard and QuoteCard via <component :is>.
    makeFixture(
      'polymorphic feed',
      component(
        `<div class="stream"><component v-for="e in feedEntries" :key="e.id" :is="e.isPost ? PostCard : QuoteCard" :title="e.title" :meta="e.meta" :body="e.body" /></div>`,
        { feedEntries, PostCard, QuoteCard },
      ),
      `<div class="stream"><!--[-->${range(N, i => {
        const e = feedEntries[i]
        return e.isPost
          ? `<article class="post"><h3>${e.title}</h3><p class="meta">${e.meta}</p><p>${e.body}</p></article>`
          : `<blockquote class="quote"><p>${e.body}</p><footer><strong>${e.title}</strong><span>${e.meta}</span></footer></blockquote>`
      })}<!--]--></div>`,
    ),
  ]

  return { fixtures, sources }
}
