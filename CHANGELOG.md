# [3.6.0-rc.21](https://github.com/vuejs/core/compare/v3.6.0-rc.20...v3.6.0-rc.21) (2026-12-25)

### Bug Fixes

* **compiler-vapor:** map v-for selector getters to their template position ([1d52b83](https://github.com/vuejs/core/commit/1d52b8332976b9e75683e8b8774586b0d470ce43))
* **compiler-vapor:** preserve the order of lifted v-for bindings ([#16767](https://github.com/vuejs/core/issues/16767)) ([b2cff70](https://github.com/vuejs/core/commit/b2cff70082106610efa964612de76cce4b2ed843))
* **reactivity:** check the skip flag before unwrapping in traverse ([#16845](https://github.com/vuejs/core/issues/16845)) ([e3f801e](https://github.com/vuejs/core/commit/e3f801ed43bc149da4fa0160138e213c80c4f81d))
* **runtime-core:** reactivate kept-alive vdom content during its leave ([#16829](https://github.com/vuejs/core/issues/16829)) ([47c07f8](https://github.com/vuejs/core/commit/47c07f8bf08c5a96dc5a873341048568d459aae7))
* **runtime-vapor:** animate the rows of a vdom slot in TransitionGroup ([#16834](https://github.com/vuejs/core/issues/16834)) ([0b2d4b8](https://github.com/vuejs/core/commit/0b2d4b8edae1bb454770545089a7050633737efb))
* **runtime-vapor:** call onActivated on first page visit in production ([#16819](https://github.com/vuejs/core/issues/16819)) ([6b1c02c](https://github.com/vuejs/core/commit/6b1c02c0679b3b1e9bff941290d0b4fffb6c7494))
* **runtime-vapor:** don't crash when a vdom component with a slot root leaves ([#16830](https://github.com/vuejs/core/issues/16830)) ([7754a78](https://github.com/vuejs/core/commit/7754a787ff55e30f9e277c1a6bf965f73662faff))
* **runtime-vapor:** finish the leave of a component with a slot root ([f8b565f](https://github.com/vuejs/core/commit/f8b565f8fff57c9c23fe5e5827740d917084004a))
* **runtime-vapor:** hydrate select value from v-bind and attrs ([#16824](https://github.com/vuejs/core/issues/16824)) ([e2d0d44](https://github.com/vuejs/core/commit/e2d0d44b22ef614a10990940ba513a2d6465adb8))
* **runtime-vapor:** keep the fallback of a hydrated slot root leaving as content arrives ([93954e3](https://github.com/vuejs/core/commit/93954e30bf3723bb52d5f9a12a1ea3753fc85064))
* **runtime-vapor:** re-arm a fired once listener after its handler is removed ([3980fa1](https://github.com/vuejs/core/commit/3980fa1d9ba24657171b28251fbef9d77a06b525))
* **runtime-vapor:** read slot props on use again ([#16747](https://github.com/vuejs/core/issues/16747)) ([a23e26c](https://github.com/vuejs/core/commit/a23e26c5418fb5ec1a8f4b0789c0ea4590f49103))
* **runtime-vapor:** render deferred branches after a vdom slot leave ([#16826](https://github.com/vuejs/core/issues/16826)) ([f94af95](https://github.com/vuejs/core/commit/f94af95d891c2c540dfedbda02b9b460b8a9ee6d))
* **runtime-vapor:** select a disabled placeholder option for an empty value ([#16789](https://github.com/vuejs/core/issues/16789)) ([f7966b5](https://github.com/vuejs/core/commit/f7966b57cb0699d1857ed5820851175b6dcdbe5f))
* **runtime-vapor:** sync Transition props before its content updates ([#16791](https://github.com/vuejs/core/issues/16791)) ([9301c6f](https://github.com/vuejs/core/commit/9301c6f99a0dc67413730e88a89f319c4df8f881))
* **runtime-vapor:** transition the fallback of a slot root under a vdom Transition ([196730a](https://github.com/vuejs/core/commit/196730a1312cb76f5bd0849f39b6541a7ec0eb1d))
* **suspense:** set template refs before mounted hooks and post effects ([#16792](https://github.com/vuejs/core/issues/16792)) ([4e0e92e](https://github.com/vuejs/core/commit/4e0e92e745e5b87c69928dfdef565d120ec5a180))
* **transition:** keep a vapor slot mounted during its own out-in leave ([#16823](https://github.com/vuejs/core/issues/16823)) ([4c86a9c](https://github.com/vuejs/core/commit/4c86a9cd5589efbca485c0ebdeca404d5adc559d))
* **watch:** keep post watchers alive after a discarded suspense branch ([#16793](https://github.com/vuejs/core/issues/16793)) ([577196c](https://github.com/vuejs/core/commit/577196c48055cc7151dc71d6ec89ce8ca87d1fe4))

### Features

* **runtime-vapor:** expose slot outlet and for fragment predicates ([#16811](https://github.com/vuejs/core/issues/16811)) ([fca1335](https://github.com/vuejs/core/commit/fca1335d7a4c679e8700a5a67e31a8bd94e36020))
* **vue:** add a runtime build without vapor for server bundles ([#16822](https://github.com/vuejs/core/issues/16822)) ([d701f19](https://github.com/vuejs/core/commit/d701f192278aab7baeb108c3e31c8a99893c2ec7))

### Performance Improvements

* **compiler-vapor:** cache repeated v-for ref reads in props factories ([a7a04b9](https://github.com/vuejs/core/commit/a7a04b9d717a7ebb32a4383770d3142f356f6e7b))
* **reactivity:** avoid proxy type and enumeration traps in traverse ([#16831](https://github.com/vuejs/core/issues/16831)) ([c2108a2](https://github.com/vuejs/core/commit/c2108a247ab945f9f721959923b779698541a722))
* **reactivity:** store Dep.subs as a plain field and clean up in unlink ([a3e5bc5](https://github.com/vuejs/core/commit/a3e5bc5c441ecaa3eb87d793874fad1412556a05))
* **runtime-core:** call SSR setters directly for a single runtime ([75554fb](https://github.com/vuejs/core/commit/75554fb0faf56e85135a669f4750772631797dad))
* **runtime-core:** keep vapor interop branches and flags out of non-vapor builds ([4b21412](https://github.com/vuejs/core/commit/4b2141274475b871e79854a5c84f5f35c48e9aa5))
* **runtime-core:** queue post jobs with a negative id apart from the rest ([#16750](https://github.com/vuejs/core/issues/16750)) ([bb97ab8](https://github.com/vuejs/core/commit/bb97ab809d489c22cd52b481455094597e332dc4))
* **runtime-vapor:** add fast path for static-key collectProps ([f25e294](https://github.com/vuejs/core/commit/f25e294547a4531fb9e0f2ce452a197a5102dc28))
* **runtime-vapor:** avoid array and context allocations during component setup ([616da5f](https://github.com/vuejs/core/commit/616da5fb725d6916d15d49bd10a0f7f14a599875))
* **runtime-vapor:** bind emit and expose on first use ([4d9eee1](https://github.com/vuejs/core/commit/4d9eee1b48356009391b567213dcdf1a8480f120))
* **runtime-vapor:** cache wrapped reactive items during createFor key scan ([17fef80](https://github.com/vuejs/core/commit/17fef808af3fd5d8a54b23e61b62eb372e49b5e5))
* **runtime-vapor:** create propsValues on the first delivery that needs it ([4f8ac17](https://github.com/vuejs/core/commit/4f8ac17dc5bbdd9ac12eb826143eedac74f2304b))
* **runtime-vapor:** defer batching for fixed-key slot props ([9bcfb54](https://github.com/vuejs/core/commit/9bcfb54ed6b99552b09ac5d878c2ae5e78a5fba0))
* **runtime-vapor:** drop the deep traverse from the checkbox model ([e1bc887](https://github.com/vuejs/core/commit/e1bc887436629efc9e579690b590655fde819aab))
* **runtime-vapor:** fast-path initial renderEffect in prod ([562bee3](https://github.com/vuejs/core/commit/562bee38b07f6bd03386dba9d2b918f083643587))
* **runtime-vapor:** fix tree-shaking of unused async components and optional paths ([030e187](https://github.com/vuejs/core/commit/030e187dbf8f782c4fdf72188e7f18bee9d0fcbd))
* **runtime-vapor:** keep v-show and custom element prop paths out of plain interop bundles ([93ab3c1](https://github.com/vuejs/core/commit/93ab3c121ce7ba6d5723d48901b0c8fc2bdc95ce))
* **runtime-vapor:** merge initial fallthrough detection into props delivery ([8f7789f](https://github.com/vuejs/core/commit/8f7789fdece0eb60b9402c3ad02abebb226f7dd3))
* **runtime-vapor:** pass static props with a string class straight through ([dd852c3](https://github.com/vuejs/core/commit/dd852c3b9489d7f8c0a265d4842a4d4827ce86b5))
* **runtime-vapor:** place createFor anchor upfront for initial mounts ([5209c50](https://github.com/vuejs/core/commit/5209c504a5118f81a4a6e6b0ebf91e323ccaac57))
* **runtime-vapor:** reuse unchanged component props ([6128601](https://github.com/vuejs/core/commit/61286016f9709a43fa788697f109bf74626545b9))
* **runtime-vapor:** share initial propsValues with rawValues and iterate records directly ([0f0fac3](https://github.com/vuejs/core/commit/0f0fac3bd295c44f1a59e05bdf434c02b84ff9fa))
* **runtime-vapor:** skip $root metadata stamping when component has no fallthrough ([66eb588](https://github.com/vuejs/core/commit/66eb588e01dfc41e5178a5bf541802a6b6611573))
* **runtime-vapor:** skip batching in deliverInputs when no subscribers exist ([ba187a5](https://github.com/vuejs/core/commit/ba187a529554388322d6486fc786f5b43036ca84))
* **runtime-vapor:** skip the root chain walk when v-show targets an element ([85b8521](https://github.com/vuejs/core/commit/85b852179b526526491043f5a61adfa59764956b))
* **runtime-vapor:** store rawValues and propsValues in plain objects ([2994514](https://github.com/vuejs/core/commit/2994514e8692b531c9a72d7179de8c417ea227a4))
* **runtime:** precompute prop cast flags and avoid dictionary rawCastValues ([#16786](https://github.com/vuejs/core/issues/16786)) ([10549d0](https://github.com/vuejs/core/commit/10549d0a480aa849b5e7b6231d06767e75ce3b00))
* **vapor:** avoid fallthrough attrs copies and prop patch allocations ([8055023](https://github.com/vuejs/core/commit/8055023233b3f85a250de2c8009f85c9fcf219d7))
* **vapor:** avoid mergeProps copy for single v-bind and v-on ([58271ef](https://github.com/vuejs/core/commit/58271ef8e139d747987d2dd82c5ad97972ca7f13))
* **vapor:** avoid redundant checks in componentProps hot paths ([db83a6f](https://github.com/vuejs/core/commit/db83a6fd74173f6802d52ba48cea8184fdcce57a))
* **vapor:** lift key-only component props in v-for to once ([177527e](https://github.com/vuejs/core/commit/177527e1eaf08ae5795edb2c4b8aae1b2826c2dd))
* **vapor:** optimize component props passing and async delivery ([#16797](https://github.com/vuejs/core/issues/16797)) ([808ac71](https://github.com/vuejs/core/commit/808ac710d288ced6c6950b5df7d1ea04944df3a5))
* **vapor:** schedule render effects directly and fast-path fixed prop updates ([e550d4b](https://github.com/vuejs/core/commit/e550d4b9bd7ec033a11c7fb6bd777e2e77a96a6f))
* **vapor:** share row scope and fast-clear component v-for lists ([7a325ff](https://github.com/vuejs/core/commit/7a325ffd6d38e65053725534cf4fa44b6f55fb4e))

### Reverts

* perf(vapor): pass static component listeners directly on rawProps ([#16703](https://github.com/vuejs/core/issues/16703)) ([#16743](https://github.com/vuejs/core/issues/16743)) ([1c9159b](https://github.com/vuejs/core/commit/1c9159b974a5ffa629e17e02fad13fef9b137f94))
* refactor(vapor): share reactive store primitives across props and slot props ([#16697](https://github.com/vuejs/core/issues/16697)) ([#16745](https://github.com/vuejs/core/issues/16745)) ([413e29a](https://github.com/vuejs/core/commit/413e29a36b570ce5590f749631021fde40498234))

### BREAKING CHANGES

#### Vapor root props now follow the same conventions as `createApp()`

`createVaporApp()` and `createVaporSSRApp()` now accept plain prop values, just like `createApp()` and `createSSRApp()` in VDOM Mode. Functions passed as root props are no longer invoked as getters. ([#16797](https://github.com/vuejs/core/pull/16797))

```diff
 createVaporApp(App, {
-  count: () => 1,
-  format: () => formatValue,
+  count: 1,
+  format: formatValue,
   onSave: handleSave,
 })
```

If you previously relied on getters to keep root props reactive, use a wrapper component to pass reactive props to the root component instead.

#### Vapor compiler and runtime compatibility

To reduce memory usage and improve rendering performance, Vapor now uses the same internal format for component props ([#16797](https://github.com/vuejs/core/pull/16797)) and slot props ([#16798](https://github.com/vuejs/core/pull/16798)). The compiler passes static props as plain objects and groups dynamic bindings into a single function that returns the props object.

**No source changes are required for standard Vue templates.** However, `@vue/compiler-vapor` and `@vue/runtime-vapor` must be upgraded together. Libraries shipping pre-compiled Vapor components must rebuild them with the new compiler.

The runtime no longer exports `createSlotProps()` or `createDynamicSlotProps()`. If you call `createComponent()` or `createSlot()` directly, pass dynamic props as a single function.

```diff
-createComponent(Comp, { count: () => state.count, onClick: inc })
+createComponent(Comp, () => ({ count: state.count, onClick: inc }))

-createSlot('default', { count: () => state.count })
+createSlot('default', () => ({ count: state.count }))
```

If the set of slot prop keys can change, include `VaporSlotFlags.DYNAMIC_PROPS` (from `@vue/shared`) in the fourth argument to `createSlot()`.

# [3.6.0-rc.20](https://github.com/vuejs/core/compare/3.6.0-rc.19...v3.6.0-rc.20) (2026-12-18)

### Bug Fixes

* **compiler-vapor:** avoid shadowing setup bindings in v-model setters ([#16672](https://github.com/vuejs/core/issues/16672)) ([05e1cb9](https://github.com/vuejs/core/commit/05e1cb94dfee87c2a78a33c1e7cff109d4f70c36))
* **compiler-vapor:** run transformTransition unconditionally in compile() ([c4e5a7f](https://github.com/vuejs/core/commit/c4e5a7ffaa367a82d398aec86a5c54abff88b55f))
* **runtime-dom:** sample TransitionGroup children by element for interop rows ([fc8b039](https://github.com/vuejs/core/commit/fc8b0393f92dcbad88ae308577f33eebd3f13afb))
* **runtime-vapor:** compare plain html in setHtml so trusted types don't force re-renders ([#16728](https://github.com/vuejs/core/issues/16728)) ([a76fff8](https://github.com/vuejs/core/commit/a76fff8ec780da0d2aa86bfb83360e7dc724290f))
* **runtime-vapor:** deliver evaluated slot props and remove legacy pull prop helpers ([#16669](https://github.com/vuejs/core/issues/16669)) ([8cc3d86](https://github.com/vuejs/core/commit/8cc3d86e22872db4b78b3fe5bf3ee5ec4fbbbdb3))
* **runtime-vapor:** enable dynamic fragment flag for dynamic TransitionGroup ([#16732](https://github.com/vuejs/core/issues/16732)) ([cf5c9e9](https://github.com/vuejs/core/commit/cf5c9e9a42836cf6583209aa34ddb2b21dd4bdd5))
* **runtime-vapor:** evaluate slot prop getters under outlet instance and scope ([7138821](https://github.com/vuejs/core/commit/7138821bf08b95b010621877218d9dfd1eae4c28))
* **runtime-vapor:** handle null hydration cursor and restore Teleport hydration parent ([a2ad785](https://github.com/vuejs/core/commit/a2ad7858e6f9f89fd619d195ea0a86a868bbec09))
* **runtime-vapor:** hydrate native <slot> and fallback in SSR custom elements ([f6dceaf](https://github.com/vuejs/core/commit/f6dceaf66ef0b872b31f2d2916cef7f2287c7879))
* **runtime-vapor:** keep component start anchor ahead of leading block nodes ([7deb6c1](https://github.com/vuejs/core/commit/7deb6c1fb881e22e3d63abbfb06f93da20e2b382))
* **runtime-vapor:** move interop end anchor before block across containers ([c524568](https://github.com/vuejs/core/commit/c5245689a8ed8e9dbaa894570a5d308620c9e8b4))
* **runtime-vapor:** restore select value after a v-model rollback ([28cd5c8](https://github.com/vuejs/core/commit/28cd5c8738e24d3b72b456f8cbbc0748525ba7a1))
* **runtime-vapor:** skip scope unmount registration for managed mounts ([#16692](https://github.com/vuejs/core/issues/16692)) ([ac98467](https://github.com/vuejs/core/commit/ac9846733223e884db9467186589a0888051dd97)), closes [#16691](https://github.com/vuejs/core/issues/16691)
* **runtime-vapor:** unwind hydration cursor stack on uncaught errors ([4424576](https://github.com/vuejs/core/commit/44245766d88572dc9b6e2e53a3c55cbfc38fbfea))
* **runtime-vapor:** unwrap setup refs in separate production render functions ([#16690](https://github.com/vuejs/core/issues/16690)) ([8c8cfbe](https://github.com/vuejs/core/commit/8c8cfbe9e2d40b7c35571c991ba708d8798879f7))
* **runtime-vapor:** wait for async loaders in a hydrating Suspense ([#16674](https://github.com/vuejs/core/issues/16674)) ([7a497f3](https://github.com/vuejs/core/commit/7a497f3d6baeae182ea190a341cf196dcba51f82))

### Performance Improvements

* **compiler-vapor:** clone empty class attribute and emit setClass for single class toggles in v-for ([#16688](https://github.com/vuejs/core/issues/16688)) ([6e8c645](https://github.com/vuejs/core/commit/6e8c645cfd734003b16d8c4501563fa6f969569a))
* **compiler-vapor:** omit end tags for standalone template roots and reset block close state ([#16701](https://github.com/vuejs/core/issues/16701)) ([9370fb0](https://github.com/vuejs/core/commit/9370fb077938efdaecbf16d9f3ad45a698601f41))
* **compiler-vapor:** omit markNonStableSlot for built-in component slots ([#16705](https://github.com/vuejs/core/issues/16705)) ([c9e30e6](https://github.com/vuejs/core/commit/c9e30e6490a8b9beec3e0c41f77b363b3603f036))
* **compiler-vapor:** pass bare template factory for pure static blocks ([#16702](https://github.com/vuejs/core/issues/16702)) ([b4c2210](https://github.com/vuejs/core/commit/b4c2210f6e59befa3530cd593493a095523654d1))
* **compiler-vapor:** skip redundant render effects for literal v-for sources ([#16712](https://github.com/vuejs/core/issues/16712)) ([2ea906d](https://github.com/vuejs/core/commit/2ea906d87493fc62d04e7287791be810cfc23ce6))
* **reactivity:** optimize EffectScope and ReactiveEffect hot paths ([#16675](https://github.com/vuejs/core/issues/16675)) ([3d0b2de](https://github.com/vuejs/core/commit/3d0b2de27ad9d5464a06c54955727642cc9b98fd))
* **reactivity:** split ShallowRefImpl and add internal createShallowRef ([ab43710](https://github.com/vuejs/core/commit/ab43710a612710f2ae18228ff0f52d3beb5fdd4e))
* **runtime-vapor:** add fast cloneNode path in template ([#16678](https://github.com/vuejs/core/issues/16678)) ([6a81223](https://github.com/vuejs/core/commit/6a812233ea327f3f07044046329c6e479ebb3ba5))
* **runtime-vapor:** avoid quadratic boundary traversal for nested lazy hydration fragments ([470348f](https://github.com/vuejs/core/commit/470348f715703d6d42f7f6ca3d9edb3852e48c59))
* **runtime-vapor:** avoid unnecessary select updates ([#16706](https://github.com/vuejs/core/issues/16706)) ([3ceff79](https://github.com/vuejs/core/commit/3ceff79ff3ba6552e0e87d7d08b1bdc8f7ec6bee))
* **runtime-vapor:** extract unmountAll fast path and release newKeys after renderList ([1ee5eee](https://github.com/vuejs/core/commit/1ee5eee616b437aeb91998568cce6076ac8253c3))
* **runtime-vapor:** fast-path first-child lookup and move hydration flag to hydrationState ([9bc6a73](https://github.com/vuejs/core/commit/9bc6a738caedcb7d645b14c24220861b6394dbde))
* **runtime-vapor:** inline direct DOM traversal in txt, child, and next ([#16677](https://github.com/vuejs/core/issues/16677)) ([581c56f](https://github.com/vuejs/core/commit/581c56ff2e689d4e8d8df9778a256b3163688a0c))
* **runtime-vapor:** keep select updates off component instances ([43384a3](https://github.com/vuejs/core/commit/43384a3452969cb8cd5cb2080a9d5bee1d0d42fc))
* **runtime-vapor:** make ForBlock extend EffectScope ([7e0f617](https://github.com/vuejs/core/commit/7e0f617ae08b2b0ebdfb6f8dfdc105057a153ad1))
* **runtime-vapor:** move getAsyncWrapperInner to asyncComponentState for tree-shaking ([e5f067d](https://github.com/vuejs/core/commit/e5f067dc10cc7976a5a96094064382e03ab32668))
* **runtime-vapor:** optimize component props mount and update hot paths ([#16670](https://github.com/vuejs/core/issues/16670)) ([285ed6b](https://github.com/vuejs/core/commit/285ed6ba3cf75799fdc6011a6db6f30ba89a6972))
* **runtime-vapor:** optimize delegatedEventHandler dispatch hot path ([#16683](https://github.com/vuejs/core/issues/16683)) ([8c4e0b0](https://github.com/vuejs/core/commit/8c4e0b073f2049c6273803811e4b6588f26d883b))
* **runtime-vapor:** optimize RenderEffect.fn fast path and avoid per-run allocations ([#16682](https://github.com/vuejs/core/issues/16682)) ([dd68e02](https://github.com/vuejs/core/commit/dd68e022bdd38037072b848cede1f117288cb3c3))
* **runtime-vapor:** reduce allocations for keyed v-for updates ([a31f486](https://github.com/vuejs/core/commit/a31f486be31d70f0eaaab1676ac3a3c779207c30))
* **runtime-vapor:** streamline createFor updateAt, getItemValue, and getArrayKeys ([811d2e9](https://github.com/vuejs/core/commit/811d2e9ef0fe558823ddecf7121209e9ae83a007))
* **runtime-vapor:** tree-shake v-show hydration and fast-path setClassName in prod ([8987bee](https://github.com/vuejs/core/commit/8987bee493a7ceffc5e70f31ae3917b6afb6bf53))
* **runtime-vapor:** trim setListener allocations ([#16715](https://github.com/vuejs/core/issues/16715)) ([60c2208](https://github.com/vuejs/core/commit/60c2208945a8129cd5e570c56ba026439b2b37a6))
* **runtime-vapor:** use createShallowRef for v-for item, key, and index refs ([a18e18c](https://github.com/vuejs/core/commit/a18e18cefd6658b34dd52ac1255c17d6f2a03f00))
* **runtime-vapor:** use Map in createForSlots and align keyed rename with VDOM ([0832489](https://github.com/vuejs/core/commit/0832489fb29186377f69cc903f582ac2ba56f196))
* **runtime-vapor:** use Text.data and extract hydrateText in setText ([#16679](https://github.com/vuejs/core/issues/16679)) ([3041fb1](https://github.com/vuejs/core/commit/3041fb179f39a2710fa1417924fc72852b22261d))
* **shared:** optimize toDisplayString fast paths for primitives ([#16673](https://github.com/vuejs/core/issues/16673)) ([dcf3e89](https://github.com/vuejs/core/commit/dcf3e89b160b7a1810a38f7324ab5a68fd3aa59e))
* **vapor:** avoid createInvoker wrapper for simple delegated events ([#16684](https://github.com/vuejs/core/issues/16684)) ([ca57821](https://github.com/vuejs/core/commit/ca578217ba3821bd3451b0fa8c17287c86a7194b))
* **vapor:** emit setTextOnce for v-for key-only text bindings ([#16681](https://github.com/vuejs/core/issues/16681)) ([1a663f2](https://github.com/vuejs/core/commit/1a663f2ea1916a9931e4a8ca274828befbaa510f))
* **vapor:** emit single-key dynamic classes through setClass ternary fast path ([#16704](https://github.com/vuejs/core/issues/16704)) ([598e7af](https://github.com/vuejs/core/commit/598e7afdc2e658de0a913559ff0c5b1bfa984bc9))
* **vapor:** flatten v-if chains and defer DOM anchor creation ([#16718](https://github.com/vuejs/core/issues/16718)) ([70b1fdd](https://github.com/vuejs/core/commit/70b1fdd25bebf6fe8a805478f6fca5316618075b)), closes [#16713](https://github.com/vuejs/core/issues/16713)
* **vapor:** make setStaticTemplateRef lightweight and tree-shakable ([#16694](https://github.com/vuejs/core/issues/16694)) ([9223e2c](https://github.com/vuejs/core/commit/9223e2c4df71e236b9dd33e4bb8272a524f32df1))
* **vapor:** pass static component listeners directly on rawProps ([#16703](https://github.com/vuejs/core/issues/16703)) ([dbd8f69](https://github.com/vuejs/core/commit/dbd8f697f2f432c28d38a50d8f866d3e9b633a81))
* **vapor:** tree-shake dynamic Teleport and optional runtime paths ([#16721](https://github.com/vuejs/core/issues/16721)) ([c81601f](https://github.com/vuejs/core/commit/c81601f3601fee746581afbe5d972dc39059759a))
* **vapor:** tree-shake dynamic TransitionGroup path and single-Transition guards ([#16700](https://github.com/vuejs/core/issues/16700)) ([b536e5a](https://github.com/vuejs/core/commit/b536e5a11652e20c05c0f49adb97611b50a6955a))
* **vapor:** tree-shake KeepAlive filter matching and optional runtime paths ([#16719](https://github.com/vuejs/core/issues/16719)) ([c5459ea](https://github.com/vuejs/core/commit/c5459ea0a673278ed4cdf66f947c26de38612a8f))
* **vapor:** tree-shake SlotFragment and dynamic slot runtime when unused ([#16695](https://github.com/vuejs/core/issues/16695)) ([be1081a](https://github.com/vuejs/core/commit/be1081a1ae4dae8311ca613db854645dcbec26df))
* **vapor:** tree-shake Transition mode sequencing and optional runtime paths ([#16716](https://github.com/vuejs/core/issues/16716)) ([53a5c68](https://github.com/vuejs/core/commit/53a5c68e95f9b6ae8dfbbf0255909f1a7d58f8f8))



# [3.6.0-rc.19](https://github.com/vuejs/core/compare/v3.6.0-rc.18...v3.6.0-rc.19) (2026-12-11)

### Bug Fixes

* **compiler-vapor:** create the TransitionGroup wrapper in its namespace ([#16613](https://github.com/vuejs/core/issues/16613)) ([03ea360](https://github.com/vuejs/core/commit/03ea3607e46f92e9b9b336f18051128b4954b5de))
* **compiler-vapor:** key trailing v-else-if branch without v-else ([222b6b6](https://github.com/vuejs/core/commit/222b6b6869d51363ac56b787dba184d327faca15))
* **compiler-vapor:** map template statements for coverage ([#16659](https://github.com/vuejs/core/issues/16659)) ([e99d5ac](https://github.com/vuejs/core/commit/e99d5ac6f3f2b5cb81bb6783ac4a0ab9ee3fd3ce))
* **hydration:** skip re-assigning unchanged innerHTML / textContent ([#16584](https://github.com/vuejs/core/issues/16584)) ([836af0e](https://github.com/vuejs/core/commit/836af0e536da43b1ba093a99c99c54674830e970)), closes [#16583](https://github.com/vuejs/core/issues/16583)
* **reactivity:** release computeds read in the cleanups of a stopping scope ([#16595](https://github.com/vuejs/core/issues/16595)) ([934220e](https://github.com/vuejs/core/commit/934220e5bc18ad48ac1241455c1e67354f88f8a6)), closes [#16590](https://github.com/vuejs/core/issues/16590)
* **runtime-vapor:** apply css vars through a root Suspense ([#16616](https://github.com/vuejs/core/issues/16616)) ([2065b53](https://github.com/vuejs/core/commit/2065b53068861f7d5947dae093594f89588f651d))
* **runtime-vapor:** avoid tracking template ref cleanup in vdom parent ([#16596](https://github.com/vuejs/core/issues/16596)) ([2a52cc5](https://github.com/vuejs/core/commit/2a52cc522fccd55eea54e6bfb43c2865a03adf4d))
* **runtime-vapor:** bind directives once on a cached component rendered again ([#16644](https://github.com/vuejs/core/issues/16644)) ([00ce827](https://github.com/vuejs/core/commit/00ce82784b334eb24a5b6958c9a05a895d53b2b2))
* **runtime-vapor:** call a function ref once when its dynamic component switches ([#16634](https://github.com/vuejs/core/issues/16634)) ([2b040de](https://github.com/vuejs/core/commit/2b040de3862d688ef8ad7e94cfe7784d39e0ccd9))
* **runtime-vapor:** call function refs after their target is inserted ([#16614](https://github.com/vuejs/core/issues/16614)) ([769df76](https://github.com/vuejs/core/commit/769df76a3cb8174bfb48e2eaf33f906afbf69cc3)), closes [#16602](https://github.com/vuejs/core/issues/16602)
* **runtime-vapor:** call function refs on a kept-alive component after it is moved back ([#16617](https://github.com/vuejs/core/issues/16617)) ([c9dbe89](https://github.com/vuejs/core/commit/c9dbe8915d086222f624b5d92c1eadf7f3699896))
* **runtime-vapor:** call function refs on a kept-alive vdom component after it is moved back ([#16619](https://github.com/vuejs/core/issues/16619)) ([2a04217](https://github.com/vuejs/core/commit/2a04217c3bf4a134cc19e617dd83ffbf34c8e8b9))
* **runtime-vapor:** deliver events emitted from onUnmounted ([#16623](https://github.com/vuejs/core/issues/16623)) ([1c085b7](https://github.com/vuejs/core/commit/1c085b7cd04d8074dcb531e335fafaac23d0147d))
* **runtime-vapor:** do not cache slot outlets in KeepAlive ([#16650](https://github.com/vuejs/core/issues/16650)) ([f486091](https://github.com/vuejs/core/commit/f48609132e773e176489d72f0f3cff0a7299d19e))
* **runtime-vapor:** do not cache slot outlets in KeepAlive ([#16651](https://github.com/vuejs/core/issues/16651)) ([708b76d](https://github.com/vuejs/core/commit/708b76dd01873032ab2195b4f878428bbf571adf))
* **runtime-vapor:** do not cache slot outlets in KeepAlive ([#16653](https://github.com/vuejs/core/issues/16653)) ([073ad36](https://github.com/vuejs/core/commit/073ad36f934409d610ffa65e5b83067c54e5c74f))
* **runtime-vapor:** fix KeepAlive cache identity, key resolution, and pruning edge cases ([006e695](https://github.com/vuejs/core/commit/006e69574d7d037516173896ceb73e4679577e04))
* **runtime-vapor:** inherit enclosing branch key in KeepAlive ([603f597](https://github.com/vuejs/core/commit/603f597200f07c8b041085d457e41a03b607fd9e))
* **runtime-vapor:** keep matching v-html content during hydration ([#16601](https://github.com/vuejs/core/issues/16601)) ([10e3fd1](https://github.com/vuejs/core/commit/10e3fd1e31faf06c29b02f135462fa2aec99e7c5))
* **runtime-vapor:** keep text typed before hydration in v-model ([#16604](https://github.com/vuejs/core/issues/16604)) ([9cc4496](https://github.com/vuejs/core/commit/9cc4496631b35dab53396ae6c24f653c3ac2371e))
* **runtime-vapor:** move the start anchor of a multi-root vnode component with KeepAlive ([#16646](https://github.com/vuejs/core/issues/16646)) ([fe2c0da](https://github.com/vuejs/core/commit/fe2c0daa2ba69eb7653c81a42ec484f1f5787d69))
* **runtime-vapor:** parse templates through the trusted types policy ([#16615](https://github.com/vuejs/core/issues/16615)) ([9255320](https://github.com/vuejs/core/commit/9255320a0e46e6a3fd1d751d190ad9d06b3f22da))
* **runtime-vapor:** prune superseded KeepAlive cache entry ([1655396](https://github.com/vuejs/core/commit/16553964155eb7de943bd05191342f5cea8fd175))
* **runtime-vapor:** reactivate a cached component re-entered before its leave ends ([#16638](https://github.com/vuejs/core/issues/16638)) ([abf9fcb](https://github.com/vuejs/core/commit/abf9fcb4dc465a6e5cacee41b77ccab5de0788b9))
* **runtime-vapor:** reactivate a cached component reused by another slot ([#16636](https://github.com/vuejs/core/issues/16636)) ([f18dbf7](https://github.com/vuejs/core/commit/f18dbf77ffd38ec22d17b42c30164e02a642be78))
* **runtime-vapor:** run leave hooks for a pending hydrated component ([#16620](https://github.com/vuejs/core/issues/16620)) ([5ed6eb7](https://github.com/vuejs/core/commit/5ed6eb7bacbd956bd65461d6dd31e380ade7480d))
* **runtime-vapor:** skip KeepAlive cache for excluded components ([9df279b](https://github.com/vuejs/core/commit/9df279b535dae3bb6a02c05c63141b6a27def841))
* **runtime-vapor:** track function refs on a vdom component in an effect of their own ([#16631](https://github.com/vuejs/core/issues/16631)) ([ac664c2](https://github.com/vuejs/core/commit/ac664c2fdb3863d17e6052c910ac1a85b1094c09))
* **suspense:** don't warn when the default slot is a null dynamic component ([#16580](https://github.com/vuejs/core/issues/16580)) ([9d46f01](https://github.com/vuejs/core/commit/9d46f01312586067436db4344279d54e02fc1356))
* **suspense:** release the dep of an async child unmounted by a timeout fallback ([#16621](https://github.com/vuejs/core/issues/16621)) ([13c67bd](https://github.com/vuejs/core/commit/13c67bd85bc1c8205a7c03ac4f2d25d226326596))
* **vapor:** separate setupState from dev render proxy ([#16658](https://github.com/vuejs/core/issues/16658)) ([174b259](https://github.com/vuejs/core/commit/174b259f11b5e8229c2775d228825d2ec1a65e65)), closes [#16655](https://github.com/vuejs/core/issues/16655)

### Features

* **runtime-vapor:** allow per-app component substitution in development ([#16572](https://github.com/vuejs/core/issues/16572)) ([3040b03](https://github.com/vuejs/core/commit/3040b030ac30b13bec9e40ae22c91489b128c8f8))
* **runtime-vapor:** pass scope owner to dev component transforms ([#16611](https://github.com/vuejs/core/issues/16611)) ([b6737d2](https://github.com/vuejs/core/commit/b6737d24f32a8646ce518c85141f2fb12969eb32))

### Performance Improvements

* **compiler-core:** hoist lowercase tag name out of close-tag stack scan ([#16562](https://github.com/vuejs/core/issues/16562)) ([ad81e54](https://github.com/vuejs/core/commit/ad81e5497830228a152df858a5b0516a2e7fc42b))
* **runtime-vapor:** keep the attr and prop cache in one object per element ([#16630](https://github.com/vuejs/core/issues/16630)) ([3ff6d38](https://github.com/vuejs/core/commit/3ff6d388b7392de205e5d0793e2f8ee2e303c968))
* **runtime-vapor:** read each raw prop once in collectProps to avoid a V8 deopt loop ([068b7c2](https://github.com/vuejs/core/commit/068b7c266af62dbceaceff8e9f9c7982995aae3a))
* **runtime-vapor:** share slot scope id arrays across outlets ([fdcd84a](https://github.com/vuejs/core/commit/fdcd84a31eb961a40101a17a9e7d960a5f1bf719))
* **runtime-vapor:** skip the anchor of a static slot outlet ([#16632](https://github.com/vuejs/core/issues/16632)) ([952e740](https://github.com/vuejs/core/commit/952e7409dc1192f4373ffc105710f34411a839e0))

# [3.6.0-rc.18](https://github.com/vuejs/core/compare/v3.6.0-rc.17...v3.6.0-rc.18) (2026-12-04)

### Bug Fixes

* **compiler-sfc:** return an empty block for vapor script setup without template ([#16535](https://github.com/vuejs/core/issues/16535)) ([fc1e326](https://github.com/vuejs/core/commit/fc1e3264642d6373a4c3217a827455abf5c4fa15))
* **compiler-vapor:** avoid function and class expression names for cached expressions ([7978501](https://github.com/vuejs/core/commit/7978501dca9ef892bfae1c8b7b8ad11d71516bfb))
* **compiler-vapor:** avoid inlining foster-parented literal text into templates ([#16560](https://github.com/vuejs/core/issues/16560)) ([33586c6](https://github.com/vuejs/core/commit/33586c66311b894e9cb9f17261885939fa9eeb34))
* **compiler-vapor:** avoid local binding names for cached expressions ([19851e9](https://github.com/vuejs/core/commit/19851e9621803e77a1b59e4d50106618e5d0d31b))
* **compiler-vapor:** do not lift dynamic event bindings in v-for ([#16559](https://github.com/vuejs/core/issues/16559)) ([988de1e](https://github.com/vuejs/core/commit/988de1ebcbe37a3b607f0b79b201a0b3d2524f0a))
* **compiler-vapor:** emit onBinding only for events bound inside an effect ([#16523](https://github.com/vuejs/core/issues/16523)) ([7d15e27](https://github.com/vuejs/core/commit/7d15e277d16d7f24951613480cabea13f70b5f0e))
* **compiler-vapor:** handle empty interpolation in slot content ([#16533](https://github.com/vuejs/core/issues/16533)) ([73e9fb9](https://github.com/vuejs/core/commit/73e9fb9f6607259e3fb3848f764b0e3691388d00))
* **compiler-vapor:** ignore ref on `<template>` v-if, v-for and slots ([#16547](https://github.com/vuejs/core/issues/16547)) ([7f33f4f](https://github.com/vuejs/core/commit/7f33f4f9342bd93dfcfddbf29f5f5f529005af89))
* **compiler-vapor:** ignore v-text children on element enter ([#16527](https://github.com/vuejs/core/issues/16527)) ([c09607b](https://github.com/vuejs/core/commit/c09607bd90db817b3e29def31e8710d25f593925))
* **compiler-vapor:** resolve namespaced component tags from props and refs ([#16536](https://github.com/vuejs/core/issues/16536)) ([dca15a0](https://github.com/vuejs/core/commit/dca15a03f0347816ea447ba00feec09e1465bdc7))
* **compiler-vapor:** respect local knownIds in expression analysis ([2f92397](https://github.com/vuejs/core/commit/2f92397466b8d374a21d4ecc5d68405b21646d22))
* **compiler-vapor:** skip v-for binding lifting for a static key ([#16518](https://github.com/vuejs/core/issues/16518)) ([c74561f](https://github.com/vuejs/core/commit/c74561fde6de1cc4740b4fd98c4b7da0ae0b827a))
* **reactivity:** keep effect scopes out of reactive proxies ([#16509](https://github.com/vuejs/core/issues/16509)) ([ce5fb06](https://github.com/vuejs/core/commit/ce5fb0699d99e6abe6e5cdfd360a13be881d5876))
* **reactivity:** link a computed read in effect scopes only once ([#16507](https://github.com/vuejs/core/issues/16507)) ([1ed64b1](https://github.com/vuejs/core/commit/1ed64b15b127616fcc04b21d5a83bf1571147acc))
* **runtime-dom:** restore v-show display after hydration ([#16548](https://github.com/vuejs/core/issues/16548)) ([ce70d74](https://github.com/vuejs/core/commit/ce70d74e973e9a0e48af3d828955d592a0dfb979)), closes [#16544](https://github.com/vuejs/core/issues/16544)
* **runtime-dom:** support ShadowRoot in tagless TransitionGroup ([#16528](https://github.com/vuejs/core/issues/16528)) ([47ea098](https://github.com/vuejs/core/commit/47ea098428cbf687b80135759e72ead62b856bcc))
* **runtime-vapor:** apply the initial v-model value before mounted hooks ([#16545](https://github.com/vuejs/core/issues/16545)) ([670bfe0](https://github.com/vuejs/core/commit/670bfe0d97f81739ac9640d9dfb3e7d9d76c164a))
* **runtime-vapor:** clean up dynamic template refs via unsetRef ([#16521](https://github.com/vuejs/core/issues/16521)) ([bfb5f09](https://github.com/vuejs/core/commit/bfb5f0909afabba2cc203770347caa45f9be7161))
* **runtime-vapor:** count useId with the component whose template calls it ([#16506](https://github.com/vuejs/core/issues/16506)) ([b98fdad](https://github.com/vuejs/core/commit/b98fdad447fd633056ac010b06f369c819c1a340))
* **runtime-vapor:** do not skip initial undefined write in setAttr ([#16561](https://github.com/vuejs/core/issues/16561)) ([779c94e](https://github.com/vuejs/core/commit/779c94e0344968de5ad49c236ce07c7edba3704e))
* **runtime-vapor:** hand over the component unit when hydrating an appearing Transition ([#16530](https://github.com/vuejs/core/issues/16530)) ([6d21474](https://github.com/vuejs/core/commit/6d21474caf6ee75f9631733e4eaac0f0ff2bd526))
* **runtime-vapor:** hand transition hooks to a vdom child after hydration ([#16552](https://github.com/vuejs/core/issues/16552)) ([532b881](https://github.com/vuejs/core/commit/532b8818f26163fbd888807d73fae7550ea9af05))
* **runtime-vapor:** hold back owner updates until the pending root settles ([#16472](https://github.com/vuejs/core/issues/16472)) ([5736a05](https://github.com/vuejs/core/commit/5736a05f2861b88aad0a45ff2fe20f2a5021d749))
* **runtime-vapor:** hydrate v-show bound to a vdom component root ([#16566](https://github.com/vuejs/core/issues/16566)) ([1cc8d98](https://github.com/vuejs/core/commit/1cc8d9800591cbfcc4ab7dff3ab2c65559427652))
* **runtime-vapor:** keep the bound style when hydrating a hidden v-show ([#16546](https://github.com/vuejs/core/issues/16546)) ([8e2a6df](https://github.com/vuejs/core/commit/8e2a6df867a5f0868e6a494d1a99210b68fe4501))
* **runtime-vapor:** keep the warning context for css vars deferred style mismatch checks ([#16553](https://github.com/vuejs/core/issues/16553)) ([951b73d](https://github.com/vuejs/core/commit/951b73d389d3637cf0ff353db4e8a007720422da))
* **runtime-vapor:** keep TransitionGroup applyGroup across branches ([#16529](https://github.com/vuejs/core/issues/16529)) ([835107c](https://github.com/vuejs/core/commit/835107c7aa759f19809ff0d6ecc862ca29f2d5e6))
* **runtime-vapor:** key TransitionGroup list rows under their owner ([#16531](https://github.com/vuejs/core/issues/16531)) ([0ac7a8a](https://github.com/vuejs/core/commit/0ac7a8a2813874507de33adcb795cfdd376721f2))
* **runtime-vapor:** mark the useId boundary of an async component at creation ([#16541](https://github.com/vuejs/core/issues/16541)) ([1810fec](https://github.com/vuejs/core/commit/1810fecf6df625cd9b9200c170203a40ae19256a)), closes [#16537](https://github.com/vuejs/core/issues/16537)
* **runtime-vapor:** only register function directive cleanups ([#16557](https://github.com/vuejs/core/issues/16557)) ([ba55aa2](https://github.com/vuejs/core/commit/ba55aa26a9078e930eb0ac4572c76cfa5f759229))
* **runtime-vapor:** pause tracking when invoking directives ([#16514](https://github.com/vuejs/core/issues/16514)) ([9f66bc9](https://github.com/vuejs/core/commit/9f66bc91ca7a8f7b321eaa9be14cb75285a3355c))
* **runtime-vapor:** pause tracking while a teleport renders its children ([#16524](https://github.com/vuejs/core/issues/16524)) ([a0aaa56](https://github.com/vuejs/core/commit/a0aaa56c747bfcbc037d0ece5e3478f80ff7f717))
* **runtime-vapor:** restore the literal style display when hydrating a hidden v-show ([#16565](https://github.com/vuejs/core/issues/16565)) ([f6fe526](https://github.com/vuejs/core/commit/f6fe5265ead264acb1663a4c92724bf66c10751f))
* **runtime-vapor:** run createSelector as a render effect ([#16520](https://github.com/vuejs/core/issues/16520)) ([6abc0eb](https://github.com/vuejs/core/commit/6abc0eb568d91a9f872a16c342be5db69fe669c0))
* **runtime-vapor:** skip hydration appear for a transition root hidden by v-show ([#16564](https://github.com/vuejs/core/issues/16564)) ([3076e31](https://github.com/vuejs/core/commit/3076e3125afc9d371e9aaed66d7a89b52994cf8d))
* **runtime-vapor:** start teleport hydration cursor after targetStart ([#16556](https://github.com/vuejs/core/issues/16556)) ([83ccc96](https://github.com/vuejs/core/commit/83ccc96ff1f83a073b86fe9d6771b68a7a157cdd))
* **runtime-vapor:** treat a teleport as valid slot content ([#16511](https://github.com/vuejs/core/issues/16511)) ([72c85a7](https://github.com/vuejs/core/commit/72c85a748733afc3cdce20577e6cc291c68abc19))
* **runtime-vapor:** treat post-empty fragment updates as updates ([#16558](https://github.com/vuejs/core/issues/16558)) ([8a9a0b6](https://github.com/vuejs/core/commit/8a9a0b699a4a7f47642c9c5b35110cf29daf0410))
* **runtime-vapor:** untrack initial source read in createSelector ([#16508](https://github.com/vuejs/core/issues/16508)) ([5fcfbd4](https://github.com/vuejs/core/commit/5fcfbd4079ad1f894a7a7c30c514a64aa79dd513))
* **runtime-vapor:** validate text child and trim tail in txt() ([#16526](https://github.com/vuejs/core/issues/16526)) ([b1c8944](https://github.com/vuejs/core/commit/b1c8944ab145dd67a432aa2c716ca3c6fa9661c3))
* **server-renderer:** call getSSRProps of a function directive ([#16555](https://github.com/vuejs/core/issues/16555)) ([b44bdbb](https://github.com/vuejs/core/commit/b44bdbb7a83deb2daa49a88614291148b2d34ecf)), closes [#16554](https://github.com/vuejs/core/issues/16554)
* **vapor:** bind a dynamic event name once under v-once ([#16522](https://github.com/vuejs/core/issues/16522)) ([00a104a](https://github.com/vuejs/core/commit/00a104a5cddc36fa1b0a07ec6ee03bdb16493110))

### Performance Improvements

* **reactivity:** allocate the first cleanup array at its exact size ([#16499](https://github.com/vuejs/core/issues/16499)) ([9830115](https://github.com/vuejs/core/commit/9830115cedaab60467fa9c803b86530366757e66))
* **runtime-vapor:** guard interop and suspense branches with the flag itself ([#16497](https://github.com/vuejs/core/issues/16497)) ([69bb585](https://github.com/vuejs/core/commit/69bb585c26f66d12417e41fa25ace6912af390a4))
* **runtime-vapor:** render static slots in an outlet without the owner wrapper ([#16501](https://github.com/vuejs/core/issues/16501)) ([e0f3a4d](https://github.com/vuejs/core/commit/e0f3a4dae2d36cd1ee6ca141260e860938edc32f))
* **runtime-vapor:** store a single selector oper without a list ([#16498](https://github.com/vuejs/core/issues/16498)) ([2425ebd](https://github.com/vuejs/core/commit/2425ebd956ac235caadd068ef898c33d6ea16dfb))

# [3.6.0-rc.17](https://github.com/vuejs/core/compare/v3.6.0-rc.16...v3.6.0-rc.17) (2026-11-27)

### Bug Fixes

* **build:** retain SSR branches in esm-browser builds ([#16373](https://github.com/vuejs/core/issues/16373)) ([2656925](https://github.com/vuejs/core/commit/2656925687c9309cd1109d99d368d51c15211a2d)), closes [#16371](https://github.com/vuejs/core/issues/16371)
* **compiler-vapor:** ignore side effect tags in templates like vdom ([6c96dd7](https://github.com/vuejs/core/commit/6c96dd7ded46b9e694acb584812cf33cd318492c))
* **reactivity:** release computeds read outside of their scope on stop ([#16429](https://github.com/vuejs/core/issues/16429)) ([8717fb0](https://github.com/vuejs/core/commit/8717fb0b5ce0fc08aadbe3f6284d6a5be7a28fce)), closes [#16390](https://github.com/vuejs/core/issues/16390)
* **runtime-core:** release the unmounted owner of a watcher in a longer-lived scope ([#16437](https://github.com/vuejs/core/issues/16437)) ([716c737](https://github.com/vuejs/core/commit/716c73755d096d130de64be77a0212b2a8b51bb9)), closes [#16436](https://github.com/vuejs/core/issues/16436)
* **runtime-vapor:** count useId called by slot content with the slot owner ([#16456](https://github.com/vuejs/core/issues/16456)) ([c5007e0](https://github.com/vuejs/core/commit/c5007e015b1121ea82632b62835edeebfc2218ef))
* **runtime-vapor:** don't reuse the hydrating component's close as a block anchor ([#16370](https://github.com/vuejs/core/issues/16370)) ([73d3ea5](https://github.com/vuejs/core/commit/73d3ea50f3323cb3622a175d79648cd92fcfa709)), closes [#16368](https://github.com/vuejs/core/issues/16368)
* **runtime-vapor:** hydrate deferred interop content in a vapor SSR app ([#16379](https://github.com/vuejs/core/issues/16379)) ([e3a8119](https://github.com/vuejs/core/commit/e3a8119bfa7cff50a4d86408de98fb65750ba42e))
* **runtime-vapor:** hydrate vdom slot content of a vapor `<slot />` root ([#16375](https://github.com/vuejs/core/issues/16375)) ([836f13b](https://github.com/vuejs/core/commit/836f13b9110d56071d6b4dceb239c0725653967c))
* **runtime-vapor:** keep a pending cached child paused when it leaves again ([233c4af](https://github.com/vuejs/core/commit/233c4aff83891843af2087b439e836f3b99e1193))
* **runtime-vapor:** keep an omitted and an empty class apart in object bindings ([#16451](https://github.com/vuejs/core/issues/16451)) ([51efba9](https://github.com/vuejs/core/commit/51efba9e6485d63954f2f2b6cbd87a623247d769)), closes [#16422](https://github.com/vuejs/core/issues/16422)
* **runtime-vapor:** keep the slot close after a v-if teleport in hydration ([#16381](https://github.com/vuejs/core/issues/16381)) ([d5eb003](https://github.com/vuejs/core/commit/d5eb003e637da705b1395cf1234a56aa096036f6))
* **runtime-vapor:** mark the useId boundary before vdom children and slot content ([14306fe](https://github.com/vuejs/core/commit/14306fe354bf3e659b21ac39946ffbbeced72873))
* **runtime-vapor:** match useId below a component with onServerPrefetch ([4b75624](https://github.com/vuejs/core/commit/4b756245bc1cd8537b33069c6d7f8117d9045cec))
* **runtime-vapor:** resolve a static is name in the slot owner ([#16461](https://github.com/vuejs/core/issues/16461)) ([30d3cdd](https://github.com/vuejs/core/commit/30d3cdd49877cad959ee848c1e9f848b41579cd6))
* **runtime-vapor:** resume the input scope of a cached pending child on re-entry ([eb51e7f](https://github.com/vuejs/core/commit/eb51e7ff6e87733bbf2b42370dbe7fa54587b0eb))
* **runtime-vapor:** set fallthrough attrs on an svg root as attributes ([#16450](https://github.com/vuejs/core/issues/16450)) ([f5e9e04](https://github.com/vuejs/core/commit/f5e9e0485dc3e6b388121e4726d463cd4fc9ee12)), closes [#16420](https://github.com/vuejs/core/issues/16420) [#16423](https://github.com/vuejs/core/issues/16423)
* **scheduler:** keep vapor effect order exact in long-running apps ([#16465](https://github.com/vuejs/core/issues/16465)) ([9d61481](https://github.com/vuejs/core/commit/9d614818352d42f050be02d088424ebfd368183f))
* **server-renderer:** isolate block tracking during component rendering ([#16409](https://github.com/vuejs/core/issues/16409)) ([ee62d49](https://github.com/vuejs/core/commit/ee62d49809d4c9b4e9efd68d95ed6aa443cbb6f1)), closes [#16256](https://github.com/vuejs/core/issues/16256)
* **server-renderer:** keep block tracking in a slot that an SSR outlet renders ([#16412](https://github.com/vuejs/core/issues/16412)) ([1f0c614](https://github.com/vuejs/core/commit/1f0c6141ed1d65326ddbd9c512e31294ff1a9535)), closes [#16411](https://github.com/vuejs/core/issues/16411)

### Features

* getCurrentApp ([#16446](https://github.com/vuejs/core/issues/16446)) ([ea64f9c](https://github.com/vuejs/core/commit/ea64f9cd6eda65ac4119dec96fe731c12f6613c9))
* **runtime-core:** add useInstanceInfo and remove useInstanceOption ([6e33846](https://github.com/vuejs/core/commit/6e338464236c6040b86939a227bef98635251255)), closes [#16305](https://github.com/vuejs/core/issues/16305) [#2016](https://github.com/vuejs/core/issues/2016)

### Performance Improvements

* **reactivity:** allocate effect and scope cleanups lazily ([#16413](https://github.com/vuejs/core/issues/16413)) ([329d788](https://github.com/vuejs/core/commit/329d78883f3f1fd11941d7929f53e6883b6bc733))

# [3.6.0-rc.16](https://github.com/vuejs/core/compare/v3.6.0-rc.15...v3.6.0-rc.16) (2026-11-20)

### Bug Fixes

* **compiler-vapor:** keep static camelCase dom props out of the template ([#16259](https://github.com/vuejs/core/issues/16259)) ([822ee29](https://github.com/vuejs/core/commit/822ee299c711c758d547343d1e64ac0b9b82da0e))
* **runtime-core:** fall through attrs to vapor slot content rendered as a component root- [#16265](https://github.com/vuejs/core/issues/16265)⁠ ([3f19e42](https://github.com/vuejs/core/commit/3f19e4287b0df4aac1563eec0e9b89f36a355032))
* **runtime-core:** notify vapor of a vdom root replaced by a nested update ([#16283](https://github.com/vuejs/core/issues/16283)) ([19f31d0](https://github.com/vuejs/core/commit/19f31d03bd43a3157039a581a39bf8449b4f7185))
* **runtime-vapor:** apply custom directives through a Transition wrapping a slot ([#16280](https://github.com/vuejs/core/issues/16280)) ([93980fe](https://github.com/vuejs/core/commit/93980fe0b353d311c2b3a80c35993fa50b582379))
* **runtime-vapor:** apply vdom directives through a Transition wrapping a vdom-fed slot ([#16293](https://github.com/vuejs/core/issues/16293)) ([fdd87bf](https://github.com/vuejs/core/commit/fdd87bf8b19a68423deb81d8637bf7f8d86fa4eb))
* **runtime-vapor:** cache KeepAlive branches rendered after an out-in leave ([#16352](https://github.com/vuejs/core/issues/16352)) ([3b3ced0](https://github.com/vuejs/core/commit/3b3ced0b1130ab68d45a08a0619644995b2458c8))
* **runtime-vapor:** create the app root without a parent instance ([#16325](https://github.com/vuejs/core/issues/16325)) ([69790e8](https://github.com/vuejs/core/commit/69790e8fcea90373f4fc4913811466a344fa45ce)), closes [#16318](https://github.com/vuejs/core/issues/16318)
* **runtime-vapor:** enter the next out-in branch before afterLeave for vdom slot content ([296ac5f](https://github.com/vuejs/core/commit/296ac5f2af22d50323eec5dc6e0a20156ec6596f))
* **runtime-vapor:** expect css vars on teleport roots when hydrating ([#16366](https://github.com/vuejs/core/issues/16366)) ([4928996](https://github.com/vuejs/core/commit/49289966d3826bc260a625a367de08aff3a8743f))
* **runtime-vapor:** expect one setup error from a loaded component ([#16338](https://github.com/vuejs/core/issues/16338)) ([e9310d6](https://github.com/vuejs/core/commit/e9310d60199b6410cf69cfea87958c69ad1bbcf1))
* **runtime-vapor:** expose $props, $attrs and $slots to css v-bind ([#16257](https://github.com/vuejs/core/issues/16257)) ([507f3bd](https://github.com/vuejs/core/commit/507f3bdfd04522c0dcf2c4165efcc53a10779336))
* **runtime-vapor:** handle a vdom fragment without children when looking for a vapor slot ([#16255](https://github.com/vuejs/core/issues/16255)) ([5ccfb5c](https://github.com/vuejs/core/commit/5ccfb5cd6798ddecd37e742a4ab1c1f4dd0b9088))
* **runtime-vapor:** handle errors from nested calls once ([#16315](https://github.com/vuejs/core/issues/16315)) ([828ec02](https://github.com/vuejs/core/commit/828ec020808d2af9310df9b511675d0f99d85f01)), closes [#16309](https://github.com/vuejs/core/issues/16309)
* **runtime-vapor:** handle only loader rejections as loader errors ([#16322](https://github.com/vuejs/core/issues/16322)) ([f4b250f](https://github.com/vuejs/core/commit/f4b250fe301027a55e0014813511653a46e3b77f)), closes [#16316](https://github.com/vuejs/core/issues/16316)
* **runtime-vapor:** hide a hydrated Transition child only while its appear hook runs ([980b035](https://github.com/vuejs/core/commit/980b0356ed0657f37518eb5573e612627e8f6ed8))
* **runtime-vapor:** inherit root scope ids through a Transition wrapping a slot ([#16290](https://github.com/vuejs/core/issues/16290)) ([5711bb6](https://github.com/vuejs/core/commit/5711bb60826b0a3015a6b94bd64ae4e8c683a6b0))
* **runtime-vapor:** keep a v-show element shown until its leave finishes ([#16274](https://github.com/vuejs/core/issues/16274)) ([6a6c8df](https://github.com/vuejs/core/commit/6a6c8df8b96432c35b0cc4410b26c97f854a0ec7)), closes [#16273](https://github.com/vuejs/core/issues/16273)
* **runtime-vapor:** keep creation order of teleports to the same target ([7cfdfed](https://github.com/vuejs/core/commit/7cfdfedc8727b299dd30e6641ef304da1dd7eb04))
* **runtime-vapor:** keep dynamic listeners when their effect is stopped ([#16336](https://github.com/vuejs/core/issues/16336)) ([6e35f76](https://github.com/vuejs/core/commit/6e35f76252f7058d009ccf654964721d1889acd2)), closes [#16286](https://github.com/vuejs/core/issues/16286)
* **runtime-vapor:** keep hydration anchors in their parent ([#16323](https://github.com/vuejs/core/issues/16323)) ([01a7b02](https://github.com/vuejs/core/commit/01a7b02c1cdfab96c13377f74f63638fca7d69ab)), closes [#16317](https://github.com/vuejs/core/issues/16317)
* **runtime-vapor:** keep order of teleports to a target rendered by the same template ([#16364](https://github.com/vuejs/core/issues/16364)) ([cec72f2](https://github.com/vuejs/core/commit/cec72f29b354def51d7698bd32866efe74e3440a))
* **runtime-vapor:** keep slot props readable after the consumer scope stops ([#16289](https://github.com/vuejs/core/issues/16289)) ([f5e9a1d](https://github.com/vuejs/core/commit/f5e9a1d25ea89dc477e4607775381b5bd15675a6))
* **runtime-vapor:** keep Transition fallthrough attrs off components nested below its child ([43fb1c6](https://github.com/vuejs/core/commit/43fb1c697ba6f73fb1cdf6882f9b20f29a9cf69a))
* **runtime-vapor:** make hydrated vdom slot content the child of a Transition wrapping the slot ([#16346](https://github.com/vuejs/core/issues/16346)) ([18e30d9](https://github.com/vuejs/core/commit/18e30d9d802f7494d6d8d9e2d66a5b17bed2b155))
* **runtime-vapor:** make vdom wrappers follow the vapor root element ([#16319](https://github.com/vuejs/core/issues/16319)) ([b3c37b3](https://github.com/vuejs/core/commit/b3c37b379fa602208c047b3cdfc96a73dc16c3af)), closes [#16313](https://github.com/vuejs/core/issues/16313)
* **runtime-vapor:** mount teleport content before its children's mounted hooks ([846d006](https://github.com/vuejs/core/commit/846d00661810cae2a1b11d835ce8a18802b42cae))
* **runtime-vapor:** pass Transition fallthrough attrs through slot outlets ([b48f42f](https://github.com/vuejs/core/commit/b48f42f4c9bf5ed6f8fb65fc11354543e1f6a3d3))
* **runtime-vapor:** pass Transition fallthrough attrs to vdom slot content ([#16291](https://github.com/vuejs/core/issues/16291)) ([8ba8fc4](https://github.com/vuejs/core/commit/8ba8fc4a2afc9424612c25a10453036db45d6d3d))
* **runtime-vapor:** point a template ref on Teleport at its start node ([#16311](https://github.com/vuejs/core/issues/16311)) ([dbdbdd8](https://github.com/vuejs/core/commit/dbdbdd8f4135046e698a2600e3304659b0911539)), closes [#16306](https://github.com/vuejs/core/issues/16306)
* **runtime-vapor:** recover hydration that misses a server range ([#16330](https://github.com/vuejs/core/issues/16330)) ([ac7464c](https://github.com/vuejs/core/commit/ac7464cbfebc0e025b035b1c44f051f6deadab44)), closes [#16326](https://github.com/vuejs/core/issues/16326) [#16327](https://github.com/vuejs/core/issues/16327)
* **runtime-vapor:** render slot content the server folded as on the client ([#16341](https://github.com/vuejs/core/issues/16341)) ([b6d699b](https://github.com/vuejs/core/commit/b6d699b9b7dd66c3b45b05324382b659a2491add))
* **runtime-vapor:** resume a synchronous out-in leave in a job for vdom slot content ([e63e11e](https://github.com/vuejs/core/commit/e63e11ecafb3434555ff3da1f8a86a484621ee2f))
* **runtime-vapor:** run vdom directives of a vapor slot vnode on its content root ([#16261](https://github.com/vuejs/core/issues/16261)) ([05e337a](https://github.com/vuejs/core/commit/05e337a2ac80424df9f7f938080b7b4854a484b8))
* **runtime-vapor:** set the rendering instance for vdom slots without ctx ([#16303](https://github.com/vuejs/core/issues/16303)) ([a62c7c5](https://github.com/vuejs/core/commit/a62c7c594f372c17e407e09ccd96de0eb4ca7d8c)), closes [#16301](https://github.com/vuejs/core/issues/16301)
* **runtime-vapor:** set up attrs fallthrough only for keys that can be attrs ([#16296](https://github.com/vuejs/core/issues/16296)) ([dca7787](https://github.com/vuejs/core/commit/dca778785b04cf7fe28d889361cf72f67f935f4d))
* **runtime-vapor:** skip ref cleanup for unchanged dynamic component ([#16310](https://github.com/vuejs/core/issues/16310)) ([d77c9d3](https://github.com/vuejs/core/commit/d77c9d3c3b55990a04434ccfbba223a4f1910ccb)), closes [#16308](https://github.com/vuejs/core/issues/16308)
* **runtime-vapor:** start a multi-root component vnode on its own node ([#16314](https://github.com/vuejs/core/issues/16314)) ([9b39bd6](https://github.com/vuejs/core/commit/9b39bd6aad990f69e370617dadb54af8d76c4d28)), closes [#16307](https://github.com/vuejs/core/issues/16307)
* **runtime-vapor:** sync vdom refs with vapor slot content roots- [#16298](https://github.com/vuejs/core/issues/16298)⁠ ([7f19e9e](https://github.com/vuejs/core/commit/7f19e9e942594f4a1a231e08eaabc80ab82fb77c))
* **runtime-vapor:** unmount root vdom components with their vapor parent ([#16279](https://github.com/vuejs/core/issues/16279)) ([17bfec2](https://github.com/vuejs/core/commit/17bfec22dfc81b9b21ea1be0c3fcd355c604bf38))
* **server-renderer:** render cloneVNode attrs on the root of vapor slot content ([#16340](https://github.com/vuejs/core/issues/16340)) ([363583d](https://github.com/vuejs/core/commit/363583d485d8e68ae0f55c8c5b495de7d8dc003a)), closes [#16269](https://github.com/vuejs/core/issues/16269)
* **vapor:** hydrate `<slot v-if>` in `<template v-for>` ([#16320](https://github.com/vuejs/core/issues/16320)) ([d6a5797](https://github.com/vuejs/core/commit/d6a5797729bd229199c6de71bb4492a25e2e0bd6)), closes [#16312](https://github.com/vuejs/core/issues/16312)
* **vapor:** keep cloneVNode extras off a forwarded vapor slot cloned unflattened ([#16256](https://github.com/vuejs/core/issues/16256)) ([320503d](https://github.com/vuejs/core/commit/320503dceb6a027c41efd3ffb655c4493ceb98d0))

### Features

* **runtime-vapor:** support `@vue:xxx` lifecycle events on components ([#16254](https://github.com/vuejs/core/issues/16254)) ([6fe1607](https://github.com/vuejs/core/commit/6fe1607d4b7347b1a34d8a162bbf1d017c698776))

### Performance Improvements

* **runtime-vapor:** keep slot owner and wrapper cache on the slots object instead of WeakMaps ([#16331](https://github.com/vuejs/core/issues/16331)) ([21094b7](https://github.com/vuejs/core/commit/21094b779052963a61e1fb80505580540f6f89f6))
* **runtime-vapor:** keep the instance out of the props and attrs proxy targets ([8e02bdf](https://github.com/vuejs/core/commit/8e02bdfa9c3767073c633dbef65bf73397098bcf))
* **runtime-vapor:** keep the slot wrapper cache on the slots object instead of a WeakMap- [#16335](https://github.com/vuejs/core/issues/16335)⁠ ([5c26104](https://github.com/vuejs/core/commit/5c2610463ba3baf5b5c8bee9db522e7eba67e4d5))
* **runtime-vapor:** read fallthrough attrs without enumerating the attrs proxy ([e2dbf6d](https://github.com/vuejs/core/commit/e2dbf6dba5da5bbe0ecb6780ab41f02f8092396e))
* **runtime-vapor:** stop rescanning vdom slot content for each patched element ([#16297](https://github.com/vuejs/core/issues/16297)) ([293eaea](https://github.com/vuejs/core/commit/293eaeacb9b33a018677f03aa2aa66e0eb37e59e))

# [3.6.0-rc.15](https://github.com/vuejs/core/compare/v3.6.0-rc.14...v3.6.0-rc.15) (2026-11-12)

### Bug Fixes

* **compiler-vapor:** keep a dynamic argument named key like vdom ([#16077](https://github.com/vuejs/core/issues/16077)) ([6b7e9ab](https://github.com/vuejs/core/commit/6b7e9abb3798f1be01b7bc8282ebcbfa2512d433))
* **compiler-vapor:** keep locals in the right side of a setup let assignment ([#16230](https://github.com/vuejs/core/issues/16230)) ([5a5b15a](https://github.com/vuejs/core/commit/5a5b15ab6512de5f846228267ad2f74931fa5076))
* **compiler-vapor:** only treat html whitespace as empty slot content ([#16161](https://github.com/vuejs/core/issues/16161)) ([65f7e3a](https://github.com/vuejs/core/commit/65f7e3ab69feb2b66abfa2321cb93bcaae4a953e))
* **compiler-vapor:** report invalid KeepAlive children ([#16215](https://github.com/vuejs/core/issues/16215)) ([eefe284](https://github.com/vuejs/core/commit/eefe28407c05d6b816334070744992471abfbf7d))
* **compiler-vapor:** treat an omitted slotted option as true like vdom ([#16097](https://github.com/vuejs/core/issues/16097)) ([b30a008](https://github.com/vuejs/core/commit/b30a0089e65baa4734a97c7a9a25543946aa07ef))
* **hmr:** reload the root component of a mounted vapor custom element ([#16233](https://github.com/vuejs/core/issues/16233)) ([57b17b9](https://github.com/vuejs/core/commit/57b17b903946f809b9be5e0f770c9fc1cf7c832e))
* **hmr:** update the reloaded definitions of vapor components before rerendering their parents ([#16232](https://github.com/vuejs/core/issues/16232)) ([062074f](https://github.com/vuejs/core/commit/062074fd137b18ce235bb7c0b0c84d4af9e6d805))
* **reactivity:** do not mutate the options object passed to effect() ([#16105](https://github.com/vuejs/core/issues/16105)) ([747e8d6](https://github.com/vuejs/core/commit/747e8d668c4a64ae6bd9dcc74c173364f1c1490b))
* **reactivity:** do not notify readers of a computed invalidated by its own run ([#16220](https://github.com/vuejs/core/issues/16220)) ([63d00a1](https://github.com/vuejs/core/commit/63d00a1efe3c53b74bdfc30abc678c9d0ae9b2d0))
* **reactivity:** don't call the scheduler of an effect stopped before the flush ([#16214](https://github.com/vuejs/core/issues/16214)) ([a7f245e](https://github.com/vuejs/core/commit/a7f245ee9d8603f7a02db4a9970905f546e451a1))
* **reactivity:** don't keep a computed read in a stopped effect scope subscribed ([#16114](https://github.com/vuejs/core/issues/16114)) ([1260159](https://github.com/vuejs/core/commit/12601598e66e67ce4307d17050c67860067ad2f2)), closes [#16112](https://github.com/vuejs/core/issues/16112)
* **reactivity:** end the dirty check on computeds that read themselves or each other ([#16218](https://github.com/vuejs/core/issues/16218)) ([8f946dc](https://github.com/vuejs/core/commit/8f946dc4a2f0bb515a1a8070388b9b865a2a2b9d))
* **reactivity:** keep an effect stopped by a computed getter during its dirty check ([#16212](https://github.com/vuejs/core/issues/16212)) ([5c0b9bb](https://github.com/vuejs/core/commit/5c0b9bb972045deef6eb5f3c64e659adfbfc0771))
* **reactivity:** keep notifying a subscriber invalidated by its own run ([#16210](https://github.com/vuejs/core/issues/16210)) ([f13db7e](https://github.com/vuejs/core/commit/f13db7e2b6ed22c1f8195973ba147df38974f248)), closes [#16174](https://github.com/vuejs/core/issues/16174)
* **reactivity:** keep notifying subscribers after a computed throws ([ce28d57](https://github.com/vuejs/core/commit/ce28d57acb6ca5c00819b378197c2e6ff9061b9f))
* **reactivity:** re-evaluate readers of a computed that threw once it recovers ([dc92688](https://github.com/vuejs/core/commit/dc9268883e531d09b04ff2b08fc8c7935a6c2bbc))
* **reactivity:** release computeds created during SSR setup ([#16013](https://github.com/vuejs/core/issues/16013)) ([0727aa0](https://github.com/vuejs/core/commit/0727aa02abe544ae0ca538adf9df23ea5a03c25d))
* **reactivity:** run onTrigger hooks after the trigger has propagated ([#16213](https://github.com/vuejs/core/issues/16213)) ([cc26aab](https://github.com/vuejs/core/commit/cc26aab9946cc2d77ae7bb0c643926e3a98721cd))
* **reactivity:** stop removed links from keeping younger effects alive across scavenges ([#16211](https://github.com/vuejs/core/issues/16211)) ([0722e67](https://github.com/vuejs/core/commit/0722e673d2bbcaad174463c414177999733e29f2)), closes [#16176](https://github.com/vuejs/core/issues/16176)
* **runtime-core:** hydrate a lazy async component deactivated by KeepAlive before it resolved ([#16199](https://github.com/vuejs/core/issues/16199)) ([9f4cccf](https://github.com/vuejs/core/commit/9f4cccf81edf064513798eda23303fde70354a41))
* **runtime-vapor:** avoid writing `_ctx` into forwarded slots of vdom components ([#16096](https://github.com/vuejs/core/issues/16096)) ([97cbe2e](https://github.com/vuejs/core/commit/97cbe2ed8c7482fa60a2b6cccf533b1f17c0dc91))
* **runtime-vapor:** do not activate an active kept-alive interop child again when it moves ([#16228](https://github.com/vuejs/core/issues/16228)) ([6555ea6](https://github.com/vuejs/core/commit/6555ea6c172c264529feae0a693d4e3c9c986adb))
* **runtime-vapor:** do not register a slots owner for the shared empty object ([#16234](https://github.com/vuejs/core/issues/16234)) ([819b15b](https://github.com/vuejs/core/commit/819b15b98c01d24ec9549d81f75ade50076aa110))
* **runtime-vapor:** don't leak the dev-rendering parent into child setup ([#16095](https://github.com/vuejs/core/issues/16095)) ([21fec4e](https://github.com/vuejs/core/commit/21fec4e1a48c2f37721d72639249ad76f89079b1))
* **runtime-vapor:** enter transitions nested in the pending branch on suspense reveal ([#16158](https://github.com/vuejs/core/issues/16158)) ([1a5397a](https://github.com/vuejs/core/commit/1a5397ae173335b3cb9b03e7fff6ace145b6f041)), closes [#16121](https://github.com/vuejs/core/issues/16121)
* **runtime-vapor:** fall through cloneVNode extras to the fallback of a forwarded vapor slot ([#16222](https://github.com/vuejs/core/issues/16222)) ([d6caca2](https://github.com/vuejs/core/commit/d6caca292ba47324783bc77740f3ce2c53bb8043))
* **runtime-vapor:** handle a block without nodes when locating its boundary ([#16229](https://github.com/vuejs/core/issues/16229)) ([7d33bab](https://github.com/vuejs/core/commit/7d33bab7036dd4df69c923b4aa0507fac63de7db))
* **runtime-vapor:** ignore a ref in a v-bind object on a vdom component ([#16217](https://github.com/vuejs/core/issues/16217)) ([6390f6c](https://github.com/vuejs/core/commit/6390f6c060a8890b2c861331c92bb7ac272c5fe8))
* **runtime-vapor:** keep pending directive mounted hooks on their own interop root ([#16156](https://github.com/vuejs/core/issues/16156)) ([d74d8b2](https://github.com/vuejs/core/commit/d74d8b293a4b581db1d4e3505441fb997a6253c5)), closes [#16120](https://github.com/vuejs/core/issues/16120)
* **runtime-vapor:** keep the attribute cache out of internal element slots ([#16216](https://github.com/vuejs/core/issues/16216)) ([0c952f2](https://github.com/vuejs/core/commit/0c952f2d190299d1b2483075fecdb5015fb5691f))
* **runtime-vapor:** keep the instance out of template refs to components without expose ([#16227](https://github.com/vuejs/core/issues/16227)) ([051b5ad](https://github.com/vuejs/core/commit/051b5ad9dd18d42a31d246525a6d69ccbf60a45d))
* **runtime-vapor:** limit VaporKeepAlive marking and cache hits to its root position ([#16192](https://github.com/vuejs/core/issues/16192)) ([8d28271](https://github.com/vuejs/core/commit/8d28271a007766f6fc778cc46cb9d2517522a2be))
* **runtime-vapor:** locate an empty slot range's close before its content hydrates ([#16073](https://github.com/vuejs/core/issues/16073)) ([d57a77f](https://github.com/vuejs/core/commit/d57a77f0ca74d79a34c3aa1450a679f9913c77e4))
* **runtime-vapor:** patch the props of a Vue custom element together ([#16223](https://github.com/vuejs/core/issues/16223)) ([8ea589d](https://github.com/vuejs/core/commit/8ea589d5e51b6015952cc79737e4b02ff910f499))
* **runtime-vapor:** re-resolve transition hooks of a vnode fragment whose content changes type ([513a802](https://github.com/vuejs/core/commit/513a80243bf1a1de765916f9642ad45eb5bd7c4e))
* **runtime-vapor:** release hydration state held by the effects of if, for and Transition ([#16140](https://github.com/vuejs/core/issues/16140)) ([cf300f8](https://github.com/vuejs/core/commit/cf300f8e8177d76f49e7535bfcf6021f2fd71331))
* **runtime-vapor:** release removed TransitionGroup rows rendered as fragments ([c7c7043](https://github.com/vuejs/core/commit/c7c7043f99b05b7f34deb46dce44614df3a8c53e))
* **runtime-vapor:** resolve a vdom component's root fragment live when it holds a vapor slot ([#16137](https://github.com/vuejs/core/issues/16137)) ([ea1ca22](https://github.com/vuejs/core/commit/ea1ca2263ea47fadb32b57824e65ec949c5324ea))
* **runtime-vapor:** resolve slot props prototype lazily ([#16071](https://github.com/vuejs/core/issues/16071)) ([2829da7](https://github.com/vuejs/core/commit/2829da73b5bfef5af6c84eaa56849fbcb4194e2e))
* **runtime-vapor:** resolve transition hooks without holding the block they are for ([2c7e22e](https://github.com/vuejs/core/commit/2c7e22ed4eddc306507b1397f01e18d1edb00714))
* **runtime-vapor:** retire a disposed binding's v-show and directive hooks on a kept-alive root chain ([832da99](https://github.com/vuejs/core/commit/832da995dc6b46fec3f5337c4ed0915121ee1cb1))
* **runtime-vapor:** run no update hooks when a native v-model mounts ([#16226](https://github.com/vuejs/core/issues/16226)) ([46cecf9](https://github.com/vuejs/core/commit/46cecf990fa4744d87a2a067f7e2b176da4bc306))
* **runtime-vapor:** stop the stale branch scope on KeepAlive re-entry ([#16200](https://github.com/vuejs/core/issues/16200)) ([2204ecf](https://github.com/vuejs/core/commit/2204ecf2d12bfc160078c5b37da4a16d955e44c2))
* **runtime-vapor:** sync radio v-model on mount when the model is undefined ([#16094](https://github.com/vuejs/core/issues/16094)) ([63c6379](https://github.com/vuejs/core/commit/63c6379319d228a06810b330b62b67a58fd685cf))
* **vapor:** fall through cloneVNode extras to the content of a forwarded vapor slot ([#16219](https://github.com/vuejs/core/issues/16219)) ([1e9fc5f](https://github.com/vuejs/core/commit/1e9fc5f71ba0a40796283d965c68b0eefab9d785))

### Features

* **runtime-vapor:** track rendered teleports on instances for devtools ([7194823](https://github.com/vuejs/core/commit/719482350c8f2d63bd873942c23f9c7cf790881a))

### Performance Improvements

* **compiler-sfc:** skip tsconfig include enumeration ([#16136](https://github.com/vuejs/core/issues/16136)) ([24a9d7f](https://github.com/vuejs/core/commit/24a9d7f23a402949602956d90b1f0f7f0c529851))
* **compiler-vapor:** keep the handler of a component v-model stable across updates ([#16231](https://github.com/vuejs/core/issues/16231)) ([e435252](https://github.com/vuejs/core/commit/e435252d6b05ea63da18168ba7854fedd531eb66))
* **runtime-core,server-renderer:** render compiled slots of element vnodes in push mode ([#16153](https://github.com/vuejs/core/issues/16153)) ([ff48aa5](https://github.com/vuejs/core/commit/ff48aa567b7bae56872c2e5e8ef21ab9e5e22460))

# [3.6.0-rc.14](https://github.com/vuejs/core/compare/v3.6.0-rc.13...v3.6.0-rc.14) (2026-10-30)

### Bug Fixes

* **compiler-vapor:** avoid fragment flags for v-once dynamic components ([47d0ec9](https://github.com/vuejs/core/commit/47d0ec90aedc2082d44fce098eca830abec978a1))
* **compiler-vapor:** mark the root node as transformed ([#16003](https://github.com/vuejs/core/issues/16003)) ([0b96ce2](https://github.com/vuejs/core/commit/0b96ce2ba8fbe41901f7c6b3e33cd988bc3e95cc))
* **compiler-vapor:** pass the key of <slot> as a slot prop like vdom ([#16045](https://github.com/vuejs/core/issues/16045)) ([1bc7715](https://github.com/vuejs/core/commit/1bc77158d67a4c21813475c9510524fe8ce71176))
* **compiler-vapor:** reserve binding names ending in multi-digit numbers for generated vars ([#16025](https://github.com/vuejs/core/issues/16025)) ([58652b7](https://github.com/vuejs/core/commit/58652b74f511895d97ad9ccef847978d125f43ef))
* **compiler-vapor:** skip inline asset resolve for removed components ([#16046](https://github.com/vuejs/core/issues/16046)) ([fc16cc7](https://github.com/vuejs/core/commit/fc16cc734056540847ec33983c09347bc0201851))
* **compiler-vapor:** update slot prop component tags when the slot prop changes ([8809141](https://github.com/vuejs/core/commit/88091419838470fb90dd41043e2e95d3c769241f))
* **runtime-vapor:** finish a block as a client render after a hydration root mismatch ([#16044](https://github.com/vuejs/core/issues/16044)) ([d21a40e](https://github.com/vuejs/core/commit/d21a40e139033051f61c1c61096d4e5047d9d955))
* **runtime-vapor:** hydrate a v-if chain by the branch the server rendered ([#16067](https://github.com/vuejs/core/issues/16067)) ([d86ea3e](https://github.com/vuejs/core/commit/d86ea3eec299cfb6656b13ec1af94fd23baf0ac5))
* **runtime-vapor:** recover a mismatched static template root during hydration ([#16049](https://github.com/vuejs/core/issues/16049)) ([a3e94c5](https://github.com/vuejs/core/commit/a3e94c59b39147d56660ffd7ad83a5b59eaddc81))
* **runtime-vapor:** treat a server range as one unit during hydration mismatch recovery ([#16052](https://github.com/vuejs/core/issues/16052)) ([2495354](https://github.com/vuejs/core/commit/2495354080267ab3162fa1e5389df12f1f6e6c47))
* **vapor:** normalize slot props at compile time ([#16059](https://github.com/vuejs/core/issues/16059)) ([84d04aa](https://github.com/vuejs/core/commit/84d04aac699ec3780747a0a41b34582bcf81d224))

### Features

* **runtime-vapor:** add devtools component hooks ([#16027](https://github.com/vuejs/core/issues/16027)) ([f3714a5](https://github.com/vuejs/core/commit/f3714a5f1c3c22fefa481b2eedb10417248d928a))

### Performance Improvements

* **compiler-core:** skip re-parsing simple identifiers in isMemberExpression / isFnExpression ([#16005](https://github.com/vuejs/core/issues/16005)) ([4dc8fe4](https://github.com/vuejs/core/commit/4dc8fe46522b988c881d64234d11fa32b6e1d506))
* **compiler-vapor:** bind effect ids once per reactive effect group ([#16022](https://github.com/vuejs/core/issues/16022)) ([e4da4e8](https://github.com/vuejs/core/commit/e4da4e8091b2a95cc363aa6be0ae9061b3509ae0))
* **compiler-vapor:** cache the v-if chain head and tail while transforming ([#16008](https://github.com/vuejs/core/issues/16008)) ([5807240](https://github.com/vuejs/core/commit/5807240e8109a47463639cbd665dae0e301e000c))
* **compiler-vapor:** construct child transform contexts instead of copying the parent ([#16002](https://github.com/vuejs/core/issues/16002)) ([bc0aabf](https://github.com/vuejs/core/commit/bc0aabfe13ee6d2ad1a7c2a5d6a4d0648e886e68))
* **compiler-vapor:** index returned roots per block ([#16021](https://github.com/vuejs/core/issues/16021)) ([b086140](https://github.com/vuejs/core/commit/b086140b0de64c8df36a3d2e957a79c7c7e02587))
* **compiler-vapor:** misc transform and codegen allocation trims ([#16024](https://github.com/vuejs/core/issues/16024)) ([de7a4dc](https://github.com/vuejs/core/commit/de7a4dcd34cc916224767712718e0f82ba79d37b))
* **compiler-vapor:** nest code fragments instead of spreading them ([#16032](https://github.com/vuejs/core/issues/16032)) ([e29122c](https://github.com/vuejs/core/commit/e29122c1053097d9aadb2c78591ebd05a3bda381))
* **compiler-vapor:** resolve object v-bind props once per directive ([#16020](https://github.com/vuejs/core/issues/16020)) ([ce9411f](https://github.com/vuejs/core/commit/ce9411f12166cbcc6ce1c113babc899aab713d79))
* **compiler-vapor:** short-circuit v-for selector matching on non-key operands ([#16007](https://github.com/vuejs/core/issues/16007)) ([dad5c13](https://github.com/vuejs/core/commit/dad5c131cd5cf3af1c788ccf93a3a815703ac09c))
* **runtime-vapor:** locate a slot boundary's close lazily during hydration ([#16039](https://github.com/vuejs/core/issues/16039)) ([9297155](https://github.com/vuejs/core/commit/92971551dc81bbff6db3f3e14d2a83458ac4e0de))
* **runtime-vapor:** locate wrapped v-for row closes lazily during hydration ([#16038](https://github.com/vuejs/core/issues/16038)) ([2100ef9](https://github.com/vuejs/core/commit/2100ef9d7c012cd7679ed20379e73c13e8b325b7))
* **runtime-vapor:** read nodeType and comment data once in hydration traversal ([#16034](https://github.com/vuejs/core/issues/16034)) ([177e72b](https://github.com/vuejs/core/commit/177e72b5fe749f2cbcbecf015cb3aa1f71784847))

# [3.6.0-rc.13](https://github.com/vuejs/core/compare/v3.6.0-rc.12...v3.6.0-rc.13) (2026-10-23)

### Bug Fixes

* **compiler-vapor:** add key to object shorthand of aliases with default or computed key ([#15953](https://github.com/vuejs/core/issues/15953)) ([af9b86c](https://github.com/vuejs/core/commit/af9b86c870e58edfae77def786b1a456a5909b2c))
* **compiler-vapor:** align v-once on v-else-if chains with vdom ([#15966](https://github.com/vuejs/core/issues/15966)) ([072e5f0](https://github.com/vuejs/core/commit/072e5f0259e1ce1daa13175e0b29a407568ca2d9))
* **compiler-vapor:** compile long v-else-if chains to a flat createIfChain ([#15965](https://github.com/vuejs/core/issues/15965)) ([7fad6c5](https://github.com/vuejs/core/commit/7fad6c5ee1e518635535d15e1801c8b97ccb61f0))
* **compiler-vapor:** create breakout elements in foreign content and text in table parts imperatively ([fd157a6](https://github.com/vuejs/core/commit/fd157a6edd55718d0e3e215824419feb67acddeb))
* **compiler-vapor:** give a template of its own to a descendant the parser would close an ancestor at ([e489f2b](https://github.com/vuejs/core/commit/e489f2b268b61975e37418fe0bd46f5e20adf90c))
* **compiler-vapor:** keep the end tag of a special element under a parent whose end tag cannot close it ([d38ed24](https://github.com/vuejs/core/commit/d38ed248cb9889d912bc52bf6c1e9aeb586816ab))
* **compiler-vapor:** mark the child of a non-root Transition / KeepAlive as single root ([#15988](https://github.com/vuejs/core/issues/15988)) ([2f366ae](https://github.com/vuejs/core/commit/2f366ae83607caad86b7ee4e1711c151f0fb5276))
* **runtime-core:** restore the default 200ms delay of async loading components ([#15950](https://github.com/vuejs/core/issues/15950)) ([0096402](https://github.com/vuejs/core/commit/00964028736de5e3810d1b8894f53b751b5f8cae))
* **runtime-core:** skip the out-in re-render of a transition unmounted mid-leave ([#15919](https://github.com/vuejs/core/issues/15919)) ([37c03b0](https://github.com/vuejs/core/commit/37c03b0443397ab28322215dd23aa21eabb6186b))
* **runtime-vapor:** apply transition hooks to a child's root rendered after its async setup ([#15907](https://github.com/vuejs/core/issues/15907)) ([2e9d110](https://github.com/vuejs/core/commit/2e9d110d8ce90d38f2fd45e2c9648ffb01644997))
* **runtime-vapor:** don't make out-in wait for a branch that left to nothing ([#15913](https://github.com/vuejs/core/issues/15913)) ([b6efd2b](https://github.com/vuejs/core/commit/b6efd2b45588326cb793cbf21542feb40ed20687))
* **runtime-vapor:** enter a kept-alive vdom child under the hooks of the switch ([#15954](https://github.com/vuejs/core/issues/15954)) ([e30bd46](https://github.com/vuejs/core/commit/e30bd46472de4f0490f0f985105ff046a28aece7))
* **runtime-vapor:** flush custom element component creation with its mount ([#15991](https://github.com/vuejs/core/issues/15991)) ([953933a](https://github.com/vuejs/core/commit/953933a01c8d3faee943c8fd0b24e97a0cb5e804))
* **runtime-vapor:** format number inputs on change ([#15974](https://github.com/vuejs/core/issues/15974)) ([9453008](https://github.com/vuejs/core/commit/9453008ad16be164a6841404cc8bb372d4218a1c))
* **runtime-vapor:** hold back the updates of a hydrated root chain over pending async setup ([#15927](https://github.com/vuejs/core/issues/15927)) ([68ef3e9](https://github.com/vuejs/core/commit/68ef3e9214ae41d93888f2a4117db74d8bba388d))
* **runtime-vapor:** hold back updates of a component whose root is pending async setup ([#15925](https://github.com/vuejs/core/issues/15925)) ([35a439e](https://github.com/vuejs/core/commit/35a439e154db05b5965ea10b17fd24c096c9d499))
* **runtime-vapor:** keep a slot branch leaving under a vdom transition's relayed hooks ([#15916](https://github.com/vuejs/core/issues/15916)) ([9c88792](https://github.com/vuejs/core/commit/9c8879236d1ba6dafd3fe4f6e11974833ca43bad))
* **runtime-vapor:** keep a v-show hidden root hidden through its structural leave ([#15951](https://github.com/vuejs/core/issues/15951)) ([7c1a29f](https://github.com/vuejs/core/commit/7c1a29f4cf63e16e79867f85cbe068349a8feacb))
* **runtime-vapor:** keep an out-in leave running when its transition unmounts ([#15923](https://github.com/vuejs/core/issues/15923)) ([549ea4c](https://github.com/vuejs/core/commit/549ea4cde8478cb60786e26c8955d689632be5e1))
* **runtime-vapor:** keep refs in a v-for source as row items ([df4e86c](https://github.com/vuejs/core/commit/df4e86cedf5d04bf0ebbb6cb1b7af1babb1f6008))
* **runtime-vapor:** keep the in-out leave a slot fallback's pending enter holds ([#15949](https://github.com/vuejs/core/issues/15949)) ([ee63b75](https://github.com/vuejs/core/commit/ee63b75b5a0bad5a3b91b437e7e6442ef19db4f6))
* **runtime-vapor:** key the roots of a keyed v-for row the same way on collect and branch re-render ([#15968](https://github.com/vuejs/core/issues/15968)) ([e195bf4](https://github.com/vuejs/core/commit/e195bf4f6a8624986021195ead441ed6139809d5))
* **runtime-vapor:** leave held slot content unmounted when its outlet moves ([#15901](https://github.com/vuejs/core/issues/15901)) ([f19af6c](https://github.com/vuejs/core/commit/f19af6c5dde87e3330c5dc220288a29b6d8a1cce))
* **runtime-vapor:** measure only the outermost render effect run of a component ([#15993](https://github.com/vuejs/core/issues/15993)) ([3bdbdd3](https://github.com/vuejs/core/commit/3bdbdd306e24090f93cc570e4788042f9fba71a0))
* **runtime-vapor:** normalize line breaks when hydrating text ([#15906](https://github.com/vuejs/core/issues/15906)) ([4c5ff02](https://github.com/vuejs/core/commit/4c5ff022a41ae91223d3cd5cdaaca25361037043))
* **runtime-vapor:** relay vdom transition hooks to a child's root rendered after its async setup ([#15908](https://github.com/vuejs/core/issues/15908)) ([1f867d9](https://github.com/vuejs/core/commit/1f867d9c6bdd7666b9b21a1488a0d79d9fa9a1d6))
* **runtime-vapor:** report errors of an out-in branch rendered from the leave to the error handler ([#15941](https://github.com/vuejs/core/issues/15941)) ([d040e4a](https://github.com/vuejs/core/commit/d040e4ad1f53bcc18c1771aa62193890487d7e74))
* **runtime-vapor:** resolve interop fallback transition hooks for the vnode that mounts ([#15903](https://github.com/vuejs/core/issues/15903)) ([931497f](https://github.com/vuejs/core/commit/931497fa830291c5897e3088d3ed38c734e589f1))
* **runtime-vapor:** settle the enclosing outlet after an out-in branch resumes from its leave ([#15942](https://github.com/vuejs/core/issues/15942)) ([5a53efc](https://github.com/vuejs/core/commit/5a53efce7c5eba458f34a8ec121fb1443ffe07e2))
* **runtime-vapor:** skip the hydration appear of a Transition child rendering its root later ([#15911](https://github.com/vuejs/core/issues/15911)) ([e291103](https://github.com/vuejs/core/commit/e291103616de6ad7984f57bbb72cdaed3c5249a0))
* **runtime-vapor:** switch sibling v-if roots of slot content as one transition child ([#15945](https://github.com/vuejs/core/issues/15945)) ([bc4c50f](https://github.com/vuejs/core/commit/bc4c50ff5e39c85835a824fda20870149d62c3c3))
* **runtime-vapor:** warn when a component was made reactive ([0c2ad89](https://github.com/vuejs/core/commit/0c2ad895267b46a0fd6dfbb6eff884683399dac0))
* **vapor:** fall through cloneVNode extras to the vapor slot content root ([#15989](https://github.com/vuejs/core/issues/15989)) ([fb1fb19](https://github.com/vuejs/core/commit/fb1fb193648da671d00cad31fd2d95bf654be106)), closes [#15881](https://github.com/vuejs/core/issues/15881)
* **vapor:** keep the branch key of vdom conditional slots ([#15992](https://github.com/vuejs/core/issues/15992)) ([d940919](https://github.com/vuejs/core/commit/d940919c7021a9ce55e4b8911a0ab1c6a66005ed))

### Features

* **runtime-vapor:** transition the rows of a vapor slot as children of a vdom TransitionGroup ([#15963](https://github.com/vuejs/core/issues/15963)) ([b426b34](https://github.com/vuejs/core/commit/b426b34a35db7e017ba3e6c7a3b98cb6da464c67))

### Performance Improvements

* **runtime-core:** tree-shake vapor interop code when vaporInteropPlugin is not used ([#15990](https://github.com/vuejs/core/issues/15990)) ([9f97cb6](https://github.com/vuejs/core/commit/9f97cb6cde4ab5508ccfcb1865d2880fb4a0c221))
* **runtime-vapor:** avoid redundant ref checks for v-for items ([ce9b91b](https://github.com/vuejs/core/commit/ce9b91bda372e118f8af3e05ef2ba9ac6f8bf0d6))
* **runtime-vapor:** tree-shake Transition, KeepAlive and Suspense interop code when the components are not use ([#15994](https://github.com/vuejs/core/issues/15994)) ([abab35f](https://github.com/vuejs/core/commit/abab35fe5d5455deb50e302342ba83c385bc3152))

# [3.6.0-rc.12](https://github.com/vuejs/core/compare/v3.6.0-rc.11...v3.6.0-rc.12) (2026-10-16)

### Bug Fixes

* **reactivity:** preserve watcher cleanups until callback reruns ([#15766](https://github.com/vuejs/core/issues/15766)) ([14cfe0f](https://github.com/vuejs/core/commit/14cfe0f1833eac08e9ec126d676ab67d1e6ff1e8)), closes [#15765](https://github.com/vuejs/core/issues/15765)
* **runtime-vapor:** account for ancestor movement in nested transition groups ([#15865](https://github.com/vuejs/core/issues/15865)) ([44c2cc7](https://github.com/vuejs/core/commit/44c2cc7a1bff152b45fa4b2d2cc6b0339a707dda))
* **runtime-vapor:** defer interop fragment removal until leave completes ([#15866](https://github.com/vuejs/core/issues/15866)) ([ca2896a](https://github.com/vuejs/core/commit/ca2896aa5524a0b0a983e216480ec7d486f4babc))
* **runtime-vapor:** finish a deactivation leave where the element is after a KeepAlive move ([#15846](https://github.com/vuejs/core/issues/15846)) ([e5a56b0](https://github.com/vuejs/core/commit/e5a56b066c9b034815745867ec5d2546b808cbbe))
* **runtime-vapor:** push warning context during render effect updates ([#15874](https://github.com/vuejs/core/issues/15874)) ([34b6f08](https://github.com/vuejs/core/commit/34b6f089b7cefba5ab1589f21fa54acae495cb0a))
* **runtime-vapor:** remove block node from its actual parentNode on unmount ([#15867](https://github.com/vuejs/core/issues/15867)) ([8d0e8bd](https://github.com/vuejs/core/commit/8d0e8bd0f121e5900065989231b5e880e52653ae)), closes [#15861](https://github.com/vuejs/core/issues/15861)
* **runtime-vapor:** render nothing for an invalid v-for range in production ([#15863](https://github.com/vuejs/core/issues/15863)) ([6af5d97](https://github.com/vuejs/core/commit/6af5d972f034be32c77c75940557b37751280335))
* **runtime-vapor:** render the deferred out-in branch where the fragment is after a KeepAlive move ([#15844](https://github.com/vuejs/core/issues/15844)) ([ae68315](https://github.com/vuejs/core/commit/ae683152bee03c7991b2aa43f31fe777b7e45d15))
* **runtime-vapor:** resolve a slot fallback at once when its content leaves empty under out-in ([#15890](https://github.com/vuejs/core/issues/15890)) ([c1091d4](https://github.com/vuejs/core/commit/c1091d4b317ac2fc2a8bc556ac7b0fb10e5a18e5))
* **runtime-vapor:** run an in-out leave that no entering element claims ([#15849](https://github.com/vuejs/core/issues/15849)) ([e3843e5](https://github.com/vuejs/core/commit/e3843e5f80b56d69c9029154b0eb91194ad3b287))
* **runtime-vapor:** start a vapor slot vnode in a vdom outlet on a node of its own ([#15850](https://github.com/vuejs/core/issues/15850)) ([2d1282a](https://github.com/vuejs/core/commit/2d1282ad1955727edb65ce795997e8f8b51faf09))
* **runtime-vapor:** start the in-out leave of a kept-alive branch after the incoming enter ([#15895](https://github.com/vuejs/core/issues/15895)) ([18837d1](https://github.com/vuejs/core/commit/18837d11eacdebbe84c376bed721459c78c7a30e))
* **runtime-vapor:** support hasOwnProperty on props, attrs and slot props ([#15841](https://github.com/vuejs/core/issues/15841)) ([d47d313](https://github.com/vuejs/core/commit/d47d31301f56e65fded4bb7417a307098b595ffa)), closes [#15840](https://github.com/vuejs/core/issues/15840)
* **runtime-vapor:** treat slot outlet branch switches under Transition as structural ([#15897](https://github.com/vuejs/core/issues/15897)) ([b5a5a1c](https://github.com/vuejs/core/commit/b5a5a1c0bca978040a7f45e46652e42ca9425183))
* **vapor:** apply destructure defaults at their own level ([#15860](https://github.com/vuejs/core/issues/15860)) ([6a04898](https://github.com/vuejs/core/commit/6a04898fc8ff332f444ff11553dba54e0021194c))
* **vapor:** preserve keyed slot outlet identity ([d7c0ab5](https://github.com/vuejs/core/commit/d7c0ab5a1029f87c535f0887897058d522c34757))
* **vapor:** render the children of a dynamic native element like a static one in ssr ([#15852](https://github.com/vuejs/core/issues/15852)) ([08b441e](https://github.com/vuejs/core/commit/08b441ef59405182873ca7e9922649683d716c54)), closes [#15845](https://github.com/vuejs/core/issues/15845)
* **vapor:** return bindings for render in normal script in vapor inline mode ([#15780](https://github.com/vuejs/core/issues/15780)) ([0434cd4](https://github.com/vuejs/core/commit/0434cd463c98de187bff41058aeae03366daa1da))

### Performance Improvements

* **runtime-vapor:** tree-shake hydration lookups of dom node helpers in client bundles ([#15875](https://github.com/vuejs/core/issues/15875)) ([9af0ab8](https://github.com/vuejs/core/commit/9af0ab887168a698f47116dcb15073b72c604ca2))

# [3.6.0-rc.11](https://github.com/vuejs/core/compare/v3.6.0-rc.10...v3.6.0-rc.11) (2026-10-10)

### Bug Fixes

* **compiler-sfc:** reject vapor scripts without script setup ([#15790](https://github.com/vuejs/core/issues/15790)) ([fedca24](https://github.com/vuejs/core/commit/fedca247c5509bb679370f4a6cbbc00765f1181b))
* **compiler-vapor:** align setup component lookup order with vdom ([#15786](https://github.com/vuejs/core/issues/15786)) ([7457d2b](https://github.com/vuejs/core/commit/7457d2b3e9ad9f3e40cb478461a49c3588723d59))
* **compiler-vapor:** assign to the member target when v-model object has a TS wrapper ([#15744](https://github.com/vuejs/core/issues/15744)) ([fe53ea4](https://github.com/vuejs/core/commit/fe53ea438b28ad0a1f103af78f853e1c456ab6ea))
* **compiler-vapor:** avoid shadowing _ctx with a cached identifier ([#15763](https://github.com/vuejs/core/issues/15763)) ([44e5092](https://github.com/vuejs/core/commit/44e5092c89a31f4a64b0ca683ec9795c92f12787))
* **compiler-vapor:** declare merged listeners ahead of the render effect ([#15729](https://github.com/vuejs/core/issues/15729)) ([6924e98](https://github.com/vuejs/core/commit/6924e98a1fee7542838b7d0c745facab40d8b046)), closes [#15725](https://github.com/vuejs/core/issues/15725)
* **compiler-vapor:** drop whitespace between v-if branches ([0767ba1](https://github.com/vuejs/core/commit/0767ba1e0af5465134366d059ad340a0f012d981))
* **compiler-vapor:** generate valid code for an empty directive expression ([#15771](https://github.com/vuejs/core/issues/15771)) ([7a20552](https://github.com/vuejs/core/commit/7a20552eb59b2c6141d98917a47adf37494ccc51))
* **compiler-vapor:** handle asset url imports in component props and v-bind objects ([#15799](https://github.com/vuejs/core/issues/15799)) ([c9626f2](https://github.com/vuejs/core/commit/c9626f2b1ff410f626ced4e334be262ce4f83d4c))
* **compiler-vapor:** ignore cached member expressions nested in another one ([#15751](https://github.com/vuejs/core/issues/15751)) ([92cedd9](https://github.com/vuejs/core/commit/92cedd90bd478af893cb973b57669b346d818cce))
* **compiler-vapor:** isolate parent slots for a plain `<template>` inside a component ([#15772](https://github.com/vuejs/core/issues/15772)) ([296ec5e](https://github.com/vuejs/core/commit/296ec5e3d54c8c574bae48e9afe777985382a445))
* **compiler-vapor:** let setup bindings shadow known globals ([3c7a396](https://github.com/vuejs/core/commit/3c7a39674d394102f7a1e69d9c64a5d3124ca6f0))
* **compiler-vapor:** map only declared identifiers in destructured aliases ([#15826](https://github.com/vuejs/core/issues/15826)) ([8f9323b](https://github.com/vuejs/core/commit/8f9323ba07422c1ef8255775b26558cc38d598ce))
* **compiler-vapor:** parse await expressions in module mode ([#15808](https://github.com/vuejs/core/issues/15808)) ([66c6a7c](https://github.com/vuejs/core/commit/66c6a7c93daf71709dbe03f53b6fd84187c45acf))
* **compiler-vapor:** pass a static style to components as an object like vdom ([#15745](https://github.com/vuejs/core/issues/15745)) ([435ee84](https://github.com/vuejs/core/commit/435ee84406624a5e96c88bc1c97e79ad4ab0803f))
* **compiler-vapor:** prefix cached expression names that start with a digit ([#15828](https://github.com/vuejs/core/issues/15828)) ([c0fdcc7](https://github.com/vuejs/core/commit/c0fdcc7568843254d5c6353d499f0fa5e778c087))
* **compiler-vapor:** preserve whitespace between conditional slots ([8b32aa8](https://github.com/vuejs/core/commit/8b32aa8e25e2a4dde7f77e6fe8a9ed8041c98d76))
* **compiler-vapor:** report v-model on const bindings ([#15779](https://github.com/vuejs/core/issues/15779)) ([d42ee34](https://github.com/vuejs/core/commit/d42ee34ed51ae247c154ab67082d4a7e9603cab6))
* **compiler-vapor:** report v-model on v-for and v-slot scope variables ([#15810](https://github.com/vuejs/core/issues/15810)) ([a82f67f](https://github.com/vuejs/core/commit/a82f67f71f3557ec93ebb1d33b059b0b403124fd))
* **compiler-vapor:** resolve component tags from slot scope ([#15787](https://github.com/vuejs/core/issues/15787)) ([078c26c](https://github.com/vuejs/core/commit/078c26c9d83e4d98dd848589105a7cfd550244f9))
* **compiler-vapor:** respect shadowed globals in compound v-text expressions ([d2d895e](https://github.com/vuejs/core/commit/d2d895e995b478770974688250b00dfa5aa41765))
* **compiler-vapor:** set string native on* bindings of html elements as attributes ([6c35308](https://github.com/vuejs/core/commit/6c35308a72e1537478c203e005d91c7fcdfed1c9))
* **compiler-vapor:** set the value of an input after its other props ([#15722](https://github.com/vuejs/core/issues/15722)) ([80159a0](https://github.com/vuejs/core/commit/80159a08a4c556db8ba2de647ed1c5c2b9139c18))
* **compiler-vapor:** warn when `@vue:*` hooks on elements are ignored ([#15807](https://github.com/vuejs/core/issues/15807)) ([6e37045](https://github.com/vuejs/core/commit/6e37045f0af708325b48de4bde5c8113454f670b))
* **compiler-vapor:** warn when v-memo is ignored ([#15788](https://github.com/vuejs/core/issues/15788)) ([13e14e2](https://github.com/vuejs/core/commit/13e14e270e1a21cf9e82ded4434f9d23d1a4fa14))
* **compiler-vapor:** wrap unref in parentheses for new expressions ([#15834](https://github.com/vuejs/core/issues/15834)) ([a7e225e](https://github.com/vuejs/core/commit/a7e225ecc1f64e8c6cc9f2ef6f1643c9fffeef01))
* **runtime-vapor:** align interop v-show with element mount lifecycle ([#15806](https://github.com/vuejs/core/issues/15806)) ([df19198](https://github.com/vuejs/core/commit/df191983980a6ad49171c980ee4b237534d43403))
* **runtime-vapor:** align root fallthrough merging with vdom ([f67532f](https://github.com/vuejs/core/commit/f67532fe3febf3eb0ba22bab777b7d384bc5ef7d))
* **runtime-vapor:** apply v-show through a Transition wrapping a slot ([98d5b90](https://github.com/vuejs/core/commit/98d5b90195d19d2b0f3697e00bc131d84f65090e))
* **runtime-vapor:** create svg and math dynamic component roots in their own namespace ([#15797](https://github.com/vuejs/core/issues/15797)) ([cb78b9a](https://github.com/vuejs/core/commit/cb78b9a0e075fd45e39c56ba02673717318e17a7))
* **runtime-vapor:** enter a hidden v-show root on mount for its shown outer v-show ([6082d4e](https://github.com/vuejs/core/commit/6082d4ee2e002077efb9602f88981e757b1afb6a))
* **runtime-vapor:** forward changed inputs to deferred async components ([#15809](https://github.com/vuejs/core/issues/15809)) ([d5b1c30](https://github.com/vuejs/core/commit/d5b1c306e85220aed49ae4ec0e3c41e032efe855))
* **runtime-vapor:** hydrate empty once branch anchors ([#15821](https://github.com/vuejs/core/issues/15821)) ([ecc3adc](https://github.com/vuejs/core/commit/ecc3adc88564c7c9744bd590f3e700591f58d707))
* **runtime-vapor:** hydrate forwarded slots below transition roots ([#15812](https://github.com/vuejs/core/issues/15812)) ([55af3ec](https://github.com/vuejs/core/commit/55af3eccfa26c0e372a97895eb66ba37c98f7d0e))
* **runtime-vapor:** keep interop anchor out of hydration positions ([ee6d7ad](https://github.com/vuejs/core/commit/ee6d7ad82e132766a9d718606895fc397d355d12)), closes [#15814](https://github.com/vuejs/core/issues/15814)
* **runtime-vapor:** keep multi-root vdom slot content forwarded below a vapor transition root ([#15754](https://github.com/vuejs/core/issues/15754)) ([1de1372](https://github.com/vuejs/core/commit/1de13721e13ce3140454e8214a818e7b78953ad6))
* **runtime-vapor:** keep only component vnodes of a vdom slot alive ([#15761](https://github.com/vuejs/core/issues/15761)) ([829a533](https://github.com/vuejs/core/commit/829a53368a6cb9d45aaf388b62bde6d01213f794))
* **runtime-vapor:** mount vdom slot content under the component rendering the outlet ([#15747](https://github.com/vuejs/core/issues/15747)) ([4215e50](https://github.com/vuejs/core/commit/4215e509bf8e848d5f3a68d32ffff471c7fd002d))
* **runtime-vapor:** only merge fallthrough attrs into a root component's props when there are some ([b7e3a6f](https://github.com/vuejs/core/commit/b7e3a6f799f31085f2aaddd32923fdbc9f1047dc))
* **runtime-vapor:** pass vdom components plain object vnode props ([#15738](https://github.com/vuejs/core/issues/15738)) ([a7c44b6](https://github.com/vuejs/core/commit/a7c44b6499ae3a663d9fc99a24e0965145ddd1b7))
* **runtime-vapor:** preserve deferred hydration boundaries and interop slot validity ([3753e06](https://github.com/vuejs/core/commit/3753e06c74415ef9d9a05665498c70fe86e0adf3))
* **runtime-vapor:** preserve deferred hydration boundaries through wrappers ([1ff3973](https://github.com/vuejs/core/commit/1ff3973c071d342b044ac923dfd753b1bf3835ea))
* **runtime-vapor:** preserve v-model branch scopes during mount ([#15822](https://github.com/vuejs/core/issues/15822)) ([274fd7b](https://github.com/vuejs/core/commit/274fd7bccd0fbeaeded9c982f69c210c82ec53a4))
* **runtime-vapor:** re-apply root chain state after hmr rerender ([#15750](https://github.com/vuejs/core/issues/15750)) ([e6f6225](https://github.com/vuejs/core/commit/e6f62259003bbd27b74993585a0c0b13fbbf331f))
* **runtime-vapor:** re-render a vdom host when its vapor slot content updates ([#15816](https://github.com/vuejs/core/issues/15816)) ([cea73ec](https://github.com/vuejs/core/commit/cea73ec521f9cc2e63b3756514866e9cfe0f82a3))
* **runtime-vapor:** refresh interop refs before post watchers ([d927a34](https://github.com/vuejs/core/commit/d927a348fdc4dab468752172e837679e7d95ef58))
* **runtime-vapor:** register every inherited v-show on a pending async root ([92e8884](https://github.com/vuejs/core/commit/92e88841b09908f9b674486c24f00ab3fb850156))
* **runtime-vapor:** render the latest transition child after an out-in leave ([#15749](https://github.com/vuejs/core/issues/15749)) ([13b50fb](https://github.com/vuejs/core/commit/13b50fba8be8e43f58872a36b04e35058ff6e581))
* **runtime-vapor:** run app mounted hooks after hydration ends ([#15753](https://github.com/vuejs/core/issues/15753)) ([7484f44](https://github.com/vuejs/core/commit/7484f44afde101f5854ca4600ca97540ad9a5bdc))
* **runtime-vapor:** settle a v-show root shown over its own hide when transition hooks attach ([ddbbaeb](https://github.com/vuejs/core/commit/ddbbaeb13e30815ec93e9fc4b50237b31fb26453))
* **runtime-vapor:** stringify symbol input values like vdom ([#15830](https://github.com/vuejs/core/issues/15830)) ([d2a396b](https://github.com/vuejs/core/commit/d2a396b0e629d652d45af40b7368c0635d9b066a))
* **runtime-vapor:** support hasOwnProperty on the slots object like vdom ([#15835](https://github.com/vuejs/core/issues/15835)) ([4dbbf31](https://github.com/vuejs/core/commit/4dbbf310ff05ec8a78c202be4fdaec522586c2f4))
* **runtime-vapor:** sync select values after option updates ([#15827](https://github.com/vuejs/core/issues/15827)) ([db5ab78](https://github.com/vuejs/core/commit/db5ab78a1a38db409bce31b7e3596b44878bf268))
* **runtime-vapor:** track checkbox value changes in model effects ([#15815](https://github.com/vuejs/core/issues/15815)) ([3d69bec](https://github.com/vuejs/core/commit/3d69bec08abdf65878d69320a7db69eeca581e42))
* **runtime-vapor:** unmount vdom roots of nested vapor components when vdom owns the removal ([#15733](https://github.com/vuejs/core/issues/15733)) ([daf7004](https://github.com/vuejs/core/commit/daf7004ea47145a949bf84c525e6cfdc1e935838))
* **runtime-vapor:** warn when templates access global properties ([#15789](https://github.com/vuejs/core/issues/15789)) ([66317c3](https://github.com/vuejs/core/commit/66317c3770c9be0515052c28cefd7020fb43c582))
* **vapor:** render a vapor slot called directly by a render function as its outlet ([#15743](https://github.com/vuejs/core/issues/15743)) ([dccc57c](https://github.com/vuejs/core/commit/dccc57cc12d0fe20b2238c8cbdd6a4da1368745a))
* **vapor:** preserve native event bindings and model ordering ([7d5e39e](https://github.com/vuejs/core/commit/7d5e39e4935431ba43d77ced3101fc0fc414707d))
* **vapor:** read unknown identifiers from props in templates and css vars ([#15839](https://github.com/vuejs/core/issues/15839)) ([7d0928b](https://github.com/vuejs/core/commit/7d0928be7db2e0fbea20bfb6e3cf1037ec6f08a7))

### Features

* **runtime-vapor:** transition vapor slot content inside a vdom Transition ([#15758](https://github.com/vuejs/core/issues/15758)) ([e656425](https://github.com/vuejs/core/commit/e656425ebff4724776a93c66c0113a902e91c200))

### Performance Improvements

* **compiler-sfc:** cache tsconfig glob matchers and keep private fields native in the cjs build ([#15784](https://github.com/vuejs/core/issues/15784)) ([b04da4f](https://github.com/vuejs/core/commit/b04da4f232f3b6d2a077ded8e31392acddff13f3))
* **runtime-vapor:** tree-shake unused slot source caching ([#15838](https://github.com/vuejs/core/issues/15838)) ([936d1d7](https://github.com/vuejs/core/commit/936d1d706592b274d870ef629b26cf148b4e2203))

# [3.6.0-rc.10](https://github.com/vuejs/core/compare/v3.6.0-rc.9...v3.6.0-rc.10) (2026-09-30)

### Bug Fixes

* **compiler-vapor:** bind on* keys of native elements as listeners like vdom ([#15695](https://github.com/vuejs/core/issues/15695)) ([86d4499](https://github.com/vuejs/core/commit/86d44991d94773e60c093b468e72a96dd1a0d234))
* **compiler-vapor:** detect svg elements by namespace in prop codegen ([#15656](https://github.com/vuejs/core/issues/15656)) ([374a4f2](https://github.com/vuejs/core/commit/374a4f2a26d65bbbd201b41ea0c24a67748451aa))
* **compiler-vapor:** do not decode static attribute values and comments twice ([#15563](https://github.com/vuejs/core/issues/15563)) ([1fdd809](https://github.com/vuejs/core/commit/1fdd8098659f9939f7462dc0a0172c54568a7c2e))
* **compiler-vapor:** do not fold a constant prop the template string cannot carry ([#15587](https://github.com/vuejs/core/issues/15587)) ([b68a37a](https://github.com/vuejs/core/commit/b68a37aa106ffdb568d83f02b91579954e05aa42))
* **compiler-vapor:** do not fold a constant prop with no content attribute ([#15606](https://github.com/vuejs/core/issues/15606)) ([24c9632](https://github.com/vuejs/core/commit/24c9632c635b3655d5a562cc387b9ed2d89d0f6a))
* **compiler-vapor:** do not hoist a member expression that is only read behind a guard ([#15689](https://github.com/vuejs/core/issues/15689)) ([bd6b9ca](https://github.com/vuejs/core/commit/bd6b9caac2472db7f57577acc73de71c216b88bf))
* **compiler-vapor:** drop nullish dynamic v-bind arguments like vdom ([#15620](https://github.com/vuejs/core/issues/15620)) ([79f749b](https://github.com/vuejs/core/commit/79f749b76f111d919d47c91352edb1b809858ee9))
* **compiler-vapor:** error when v-if branches share a key ([#15588](https://github.com/vuejs/core/issues/15588)) ([074501e](https://github.com/vuejs/core/commit/074501e2ede0516d7307b27adede309a26d710c3))
* **compiler-vapor:** handle same-name shorthand for v-for key ([#15666](https://github.com/vuejs/core/issues/15666)) ([0cfb662](https://github.com/vuejs/core/commit/0cfb662d683fc82b35115d7604dcd642c100f8a1))
* **compiler-vapor:** hydrate empty and lone nested v-if template branches as fragments ([#15707](https://github.com/vuejs/core/issues/15707)) ([cb5789b](https://github.com/vuejs/core/commit/cb5789b8c2427af07863c3898ced8f163c93c4a3))
* **compiler-vapor:** keep end tags at foreign scope boundaries ([#15657](https://github.com/vuejs/core/issues/15657)) ([13d0e4d](https://github.com/vuejs/core/commit/13d0e4d19971b26e089481e6f8a4a8b801cbaef0))
* **compiler-vapor:** keep end tags inside and around form elements ([#15693](https://github.com/vuejs/core/issues/15693)) ([65919d9](https://github.com/vuejs/core/commit/65919d9e942a93415a37b2004aec1cba0582f051)), closes [#15691](https://github.com/vuejs/core/issues/15691)
* **compiler-vapor:** keep end tags of lists nested in list items ([#15698](https://github.com/vuejs/core/issues/15698)) ([8304992](https://github.com/vuejs/core/commit/8304992414fc4e1a486e1fb305e06c01469bb497))
* **compiler-vapor:** keep the .prop and .attr modifier on static prop keys ([#15574](https://github.com/vuejs/core/issues/15574)) ([f1c66a9](https://github.com/vuejs/core/commit/f1c66a9701016e0fe7f04fb7a258906565a32ee3))
* **compiler-vapor:** let v-if and v-for slots override unconditional ones ([#15714](https://github.com/vuejs/core/issues/15714)) ([d73c2cb](https://github.com/vuejs/core/commit/d73c2cbf6958a0ca0663eb8c8320f0ae0c648b11))
* **compiler-vapor:** parenthesize loose conditions in the className fast path ([#15709](https://github.com/vuejs/core/issues/15709)) ([861e630](https://github.com/vuejs/core/commit/861e63096e7df751467109e9de44885623aaca46))
* **compiler-vapor:** preserve DOM prop initialization order ([#15613](https://github.com/vuejs/core/issues/15613)) ([d51f49a](https://github.com/vuejs/core/commit/d51f49a7a86ffcb37f4452efa9996ae173fed2ba))
* **compiler-vapor:** propagate component root through KeepAlive ([#15583](https://github.com/vuejs/core/issues/15583)) ([b6f25b0](https://github.com/vuejs/core/commit/b6f25b0624654f419d9f4b09b2b0e7c2ce257ce9))
* **compiler-vapor:** recognize a kebab-case keep-alive tag ([#15654](https://github.com/vuejs/core/issues/15654)) ([daca516](https://github.com/vuejs/core/commit/daca5169c3d96c30c04767de51f7bc1261005aeb))
* **compiler-vapor:** register same-element listeners after v-model ([#15646](https://github.com/vuejs/core/issues/15646)) ([19a7a43](https://github.com/vuejs/core/commit/19a7a43e718c311b14c4b4ab80e744d72866315e))
* **reactivity:** notify the rest of the batch when a subscriber throws ([#15676](https://github.com/vuejs/core/issues/15676)) ([ef5ff10](https://github.com/vuejs/core/commit/ef5ff106a78d9c8395c1fedcb7aa80493f44622b)), closes [#15674](https://github.com/vuejs/core/issues/15674)
* **runtime-core:** keep local useModel value when prop did not change ([#15672](https://github.com/vuejs/core/issues/15672)) ([1e44941](https://github.com/vuejs/core/commit/1e449418c674a314da0324dc574d5c34896db507)), closes [#15670](https://github.com/vuejs/core/issues/15670)
* **runtime-core:** skip vdom public properties on exposed vapor instances ([#15624](https://github.com/vuejs/core/issues/15624)) ([caf4a59](https://github.com/vuejs/core/commit/caf4a59c6780bad5669a971bff464dc45ec55bf6))
* **runtime-dom:** apply css vars to a vapor slot rendered in vdom ([#15575](https://github.com/vuejs/core/issues/15575)) ([a4bcb1d](https://github.com/vuejs/core/commit/a4bcb1d914c6df2aff02ffeff98dbe92e5796c0f))
* **runtime-dom:** keep injected css vars when style binding becomes nullish ([#15623](https://github.com/vuejs/core/issues/15623)) ([d9abcb8](https://github.com/vuejs/core/commit/d9abcb820acc0496794db1a71288e794be29ec59))
* **runtime-vapor:** also set checked and selected as attributes like vdom ([#15636](https://github.com/vuejs/core/issues/15636)) ([63d5263](https://github.com/vuejs/core/commit/63d5263f318cf2b75adbb3af7d8c5bb4c800c7c4))
* **runtime-vapor:** apply the outer key and transition hooks to patched vnodes ([9dd8cdb](https://github.com/vuejs/core/commit/9dd8cdbb46b7605be66be4444a411e191e57bb16))
* **runtime-vapor:** create the rows of a keyed insert in source order ([#15601](https://github.com/vuejs/core/issues/15601)) ([7d94c49](https://github.com/vuejs/core/commit/7d94c491aaf8e671ce1581e8daf97b3272d19d47))
* **runtime-vapor:** deliver evaluated props and dynamic slots to components ([#15708](https://github.com/vuejs/core/issues/15708)) ([506b333](https://github.com/vuejs/core/commit/506b333c733b0809087ef8b415d7b6282e2537b7)), closes [#15673](https://github.com/vuejs/core/issues/15673)
* **runtime-vapor:** do not resume a v-else-if chain branch under KeepAlive ([#15655](https://github.com/vuejs/core/issues/15655)) ([d8364a5](https://github.com/vuejs/core/commit/d8364a563f60e97630a9747697d944955a165648))
* **runtime-vapor:** escalate hmr rerender of render-less components past vdom parents ([#15681](https://github.com/vuejs/core/issues/15681)) ([3a952ef](https://github.com/vuejs/core/commit/3a952ef54afaf1bff2142d1da795783eae4d9d79))
* **runtime-vapor:** expose emits options to vdom parents in production ([#15664](https://github.com/vuejs/core/issues/15664)) ([e77444b](https://github.com/vuejs/core/commit/e77444ba3a46655c92f8ca6c44c3766efc719408))
* **runtime-vapor:** hand off each in-out leave to its own entering branch ([5592ea3](https://github.com/vuejs/core/commit/5592ea3eb765d689bbdbf882107346f6cfc8091b))
* **runtime-vapor:** hydrate an empty branch as the whole slot content ([#15713](https://github.com/vuejs/core/issues/15713)) ([a59a1e7](https://github.com/vuejs/core/commit/a59a1e7f1907bc630421fd3d2903f2011725acef))
* **runtime-vapor:** hydrate an empty trailing text in a dynamic element ([#15667](https://github.com/vuejs/core/issues/15667)) ([c65c716](https://github.com/vuejs/core/commit/c65c716b4d87b71946beb080b0c4a9a2d459103a))
* **runtime-vapor:** keep a root's own class when the fallthrough class changes ([364fc0f](https://github.com/vuejs/core/commit/364fc0f073bc1c130cee4a700f8ab6f4eb815b46))
* **runtime-vapor:** keep inherited root scope ids on patched vnodes ([6151faa](https://github.com/vuejs/core/commit/6151faa3af7debbd3dcd037dd7d8bcdd38af6b88))
* **runtime-vapor:** key dynamic component vnode branches by type and key ([87b4c7c](https://github.com/vuejs/core/commit/87b4c7c0ce268eb1771b5c90dce20f7715265bec))
* **runtime-vapor:** let vdom interop own directive and vnode hooks and follow the vapor child's root ([#15605](https://github.com/vuejs/core/issues/15605)) ([437abc2](https://github.com/vuejs/core/commit/437abc2ae2dbaa2bc88a899dc5b8ef87e2b039f5))
* **runtime-vapor:** merge a root's own listeners with the fallthrough ones ([#15688](https://github.com/vuejs/core/issues/15688)) ([51193cc](https://github.com/vuejs/core/commit/51193cc743b223420e3a5d80c8d6ded578876009)), closes [#15635](https://github.com/vuejs/core/issues/15635)
* **runtime-vapor:** merge a root's own style with the fallthrough style ([e9eef84](https://github.com/vuejs/core/commit/e9eef8463b1790429dbc7945139dbeacf64842e7))
* **runtime-vapor:** merge dynamic component props into vnodes like vdom ([#15682](https://github.com/vuejs/core/issues/15682)) ([20f46c1](https://github.com/vuejs/core/commit/20f46c1155d6f3ca61a528a1563374ff8439be3f))
* **runtime-vapor:** mount a vapor slot in place when the server rendered nothing for it in a vdom component ([#15576](https://github.com/vuejs/core/issues/15576)) ([3cbe4c9](https://github.com/vuejs/core/commit/3cbe4c952f2fea64d37283f13284efb103cc9980))
* **runtime-vapor:** mount hydrated custom elements once ([#15652](https://github.com/vuejs/core/issues/15652)) ([030f158](https://github.com/vuejs/core/commit/030f158d441ae2c5f74c36090d1c9cd4cadc8d43))
* **runtime-vapor:** mount interop directives on a nested root once its async setup resolves ([#15615](https://github.com/vuejs/core/issues/15615)) ([19c7990](https://github.com/vuejs/core/commit/19c79908677ef497daac759ed5bb6a8f34185e3c))
* **runtime-vapor:** never clone a hydrated static template node as the CSR prototype ([92ace1f](https://github.com/vuejs/core/commit/92ace1fafb4bd663b0d487f6f395ca1d92f6f1f8))
* **runtime-vapor:** parse root templates from html after hydration instead of cloning the hydrated node ([c1c0d30](https://github.com/vuejs/core/commit/c1c0d304902f48f294c4bc82ad7d968d84d358a6))
* **runtime-vapor:** pass the empty slots of vdom components on to child vnodes ([#15719](https://github.com/vuejs/core/issues/15719)) ([9b18c7f](https://github.com/vuejs/core/commit/9b18c7f1eb9ab02604f9adffeaad488262918282))
* **runtime-vapor:** pass the suspense boundary when hydrating vdom content ([#15720](https://github.com/vuejs/core/issues/15720)) ([ca8170b](https://github.com/vuejs/core/commit/ca8170b6856bcbaab52dc396dc2fefefa3f25b63))
* **runtime-vapor:** pass wrapper props and attrs to the async error component ([#15647](https://github.com/vuejs/core/issues/15647)) ([5685aee](https://github.com/vuejs/core/commit/5685aee12317e3dec35116a1ad82afaf6a066908))
* **runtime-vapor:** patch same-type vnodes passed to a dynamic component ([0cdb312](https://github.com/vuejs/core/commit/0cdb312b79f3678728f603f9fe4bc39a2470a209))
* **runtime-vapor:** patch vdom components in a vapor teleport instead of remounting ([#15706](https://github.com/vuejs/core/issues/15706)) ([e542cf7](https://github.com/vuejs/core/commit/e542cf7d3a59ab08a2ce315fd7742201a000215b))
* **runtime-vapor:** patch vdom slot fallbacks in place across owner re-renders ([#15568](https://github.com/vuejs/core/issues/15568)) ([080589c](https://github.com/vuejs/core/commit/080589c31890fd3c670a75f161df439aed9f585d))
* **runtime-vapor:** preserve pending leave when transition props update ([a4bb6fe](https://github.com/vuejs/core/commit/a4bb6feec32ccea5d6413f25caffa7ce4ea243f4))
* **runtime-vapor:** queue vnode mounted after the mount a pending async setup completes ([#15614](https://github.com/vuejs/core/issues/15614)) ([8d27253](https://github.com/vuejs/core/commit/8d2725365dbab8615fe17cdde2f028e801450973))
* **runtime-vapor:** re-sync select v-model from the owner's updated hooks ([#15697](https://github.com/vuejs/core/issues/15697)) ([d2311bb](https://github.com/vuejs/core/commit/d2311bb34c320ec2f8a48872bd5a0b20285b5bc3))
* **runtime-vapor:** release settled in-out transition branches ([7372680](https://github.com/vuejs/core/commit/7372680b43ebf4924fe9833fab58180911faec41))
* **runtime-vapor:** release the hydration locator cache when the pass ends ([#15603](https://github.com/vuejs/core/issues/15603)) ([5650042](https://github.com/vuejs/core/commit/56500421df0a6ff046b57342255997ea99dc2e86))
* **runtime-vapor:** render a vdom outlet fallback under its own slotted ids behind a forwarded vapor slot ([#15580](https://github.com/vuejs/core/issues/15580)) ([86ab796](https://github.com/vuejs/core/commit/86ab796f96a98cc02cebb004fd986f21550d7694))
* **runtime-vapor:** render an inherited slot fallback under its providing outlet's slotted ids ([#15579](https://github.com/vuejs/core/issues/15579)) ([c3d1106](https://github.com/vuejs/core/commit/c3d11062ca26f50569ccfeffd83b4d13c2c1ec8c))
* **runtime-vapor:** render vdom content with no current instance ([#15669](https://github.com/vuejs/core/issues/15669)) ([54a1742](https://github.com/vuejs/core/commit/54a17425bea9008c77c27bbddbec1a1e36bee2a6))
* **runtime-vapor:** render vdom slot fallbacks under their outlet owner ([#15567](https://github.com/vuejs/core/issues/15567)) ([6385494](https://github.com/vuejs/core/commit/6385494a14696bd2185f46fbefc7514e996050e9))
* **runtime-vapor:** resolve css vars of a vdom parent when hydrating a vapor root ([#15721](https://github.com/vuejs/core/issues/15721)) ([f765167](https://github.com/vuejs/core/commit/f76516717f8e2be454cb277666bc152edf0d47f4))
* **runtime-vapor:** restore KeepAlive components by explicit key ([#15582](https://github.com/vuejs/core/issues/15582)) ([8faa300](https://github.com/vuejs/core/commit/8faa3006c502a29ffd5633998cd9d417173422e5)), closes [#15578](https://github.com/vuejs/core/issues/15578)
* **runtime-vapor:** set template refs on vdom async components ([#15705](https://github.com/vuejs/core/issues/15705)) ([6433cca](https://github.com/vuejs/core/commit/6433cca5d061d70ed7fba72ab20adeaecbdcad9a))
* **runtime-vapor:** skip the KeepAlive cache lookup for managed mounts ([#15683](https://github.com/vuejs/core/issues/15683)) ([bba7ea6](https://github.com/vuejs/core/commit/bba7ea6e2aa57a24d5482a5a48b966ade885307a))
* **runtime-vapor:** stamp the owner scope id on a native slot outlet ([#15594](https://github.com/vuejs/core/issues/15594)) ([0f9d075](https://github.com/vuejs/core/commit/0f9d075861f9f371fb8b601322db694055542787))
* **runtime-vapor:** track interop directive bindings per root-chain component ([#15607](https://github.com/vuejs/core/issues/15607)) ([8cf0c49](https://github.com/vuejs/core/commit/8cf0c49c994c6e970109f405ce862a4ac18b4a48))
* **runtime-vapor:** track reactive object style keys during hydration ([#15663](https://github.com/vuejs/core/issues/15663)) ([8301eda](https://github.com/vuejs/core/commit/8301eda255edefd7b0efeabf08719a948d2f75be))
* **runtime-vapor:** update refs when dynamic async components resolve ([#15700](https://github.com/vuejs/core/issues/15700)) ([976638b](https://github.com/vuejs/core/commit/976638b41e8dbc18cb9d5b1122c2b79836bebc79))
* **runtime-vapor:** write .prop and value bindings during hydration ([#15608](https://github.com/vuejs/core/issues/15608)) ([36c277f](https://github.com/vuejs/core/commit/36c277f6d3b6af1aae2153e9f90b58e27a7417d1))
* **runtime-vapor:** write static key bindings during hydration like vdom ([#15611](https://github.com/vuejs/core/issues/15611)) ([f90f496](https://github.com/vuejs/core/commit/f90f4964a8e89d0573bbb14518ce6e963e3df994))
* **server-renderer:** keep the range of an empty vapor slot forwarded by vdom slots ([24b4e99](https://github.com/vuejs/core/commit/24b4e99be925a76b8bcd3e32978e9e02547ef855))
* **server-renderer:** render a vapor slot an outlet holds as a vnode like its outlet would ([adbed28](https://github.com/vuejs/core/commit/adbed283e16df285c73d73da77e9b343f1e05e46))
* **vapor:** hydrate custom element children ([#15595](https://github.com/vuejs/core/issues/15595)) ([a429b2a](https://github.com/vuejs/core/commit/a429b2a6fd43d9b7b4f22c873711776b0ec28d0b))
* **vapor:** resolve `<style module>` bindings in templates ([#15621](https://github.com/vuejs/core/issues/15621)) ([e5e75e9](https://github.com/vuejs/core/commit/e5e75e978b6f3294a3421a0b75d5ddc7ad6167d5))

### Performance Improvements

* **runtime-vapor:** resolve a root template's class and style on first use ([b5ce2ce](https://github.com/vuejs/core/commit/b5ce2cee932c5c6564bdf120d0657fb022637251))

# [3.6.0-rc.9](https://github.com/vuejs/core/compare/v3.6.0-rc.8...v3.6.0-rc.9) (2026-09-18)

### Bug Fixes

* **compiler-vapor:** do not cache member expressions with unsupported keys ([#15540](https://github.com/vuejs/core/issues/15540)) ([326671c](https://github.com/vuejs/core/commit/326671c5094a2c2d0051eacd3791a9b6426c9ea1))
* **compiler-vapor:** do not cache the prefix of an optional chain ([d767a4d](https://github.com/vuejs/core/commit/d767a4d828449d29e2eabb3a1314f36f09893840))
* **compiler-vapor:** do not count children that render nothing ([#15550](https://github.com/vuejs/core/issues/15550)) ([35b58b5](https://github.com/vuejs/core/commit/35b58b55427ddcc024126143eaecff333e96ff43))
* **compiler-vapor:** ignore key on `<template>` slots ([#15514](https://github.com/vuejs/core/issues/15514)) ([37b8573](https://github.com/vuejs/core/commit/37b85739900050c96986f168414fa19686f9e473))
* **compiler-vapor:** ignore key on `<template>` v-if branches ([#15509](https://github.com/vuejs/core/issues/15509)) ([01dba84](https://github.com/vuejs/core/commit/01dba84c186dcf41c3926dbee1869c11868db32e))
* **compiler-vapor:** keep number literals on slot outlet props ([#15539](https://github.com/vuejs/core/issues/15539)) ([2ff6735](https://github.com/vuejs/core/commit/2ff6735ab1c31713e26af76830db0555087901f4))
* **compiler-vapor:** keep raw values on v-model value props ([b3068e0](https://github.com/vuejs/core/commit/b3068e022e44a0cf603dde45f688c5f48445b75a))
* **compiler-vapor:** keep the leading newline of pre and textarea ([#15543](https://github.com/vuejs/core/issues/15543)) ([addc884](https://github.com/vuejs/core/commit/addc88453ade5de822057826f13534051a9456bd))
* **compiler-vapor:** only use v-for selector when comparing the key itself ([#15510](https://github.com/vuejs/core/issues/15510)) ([62adf6e](https://github.com/vuejs/core/commit/62adf6efe85929ebd3868d16e337ddf68d7126df))
* **compiler-vapor:** preserve index position when v-for key is omitted ([cadb901](https://github.com/vuejs/core/commit/cadb90182eb4ea768654880693240e62a776635a))
* **compiler-vapor:** preserve local bindings in expression caching ([62f16f3](https://github.com/vuejs/core/commit/62f16f3ca06df52948a1f7f62424eb415596f158))
* **compiler-vapor:** preserve number literals on custom element props ([76b72c7](https://github.com/vuejs/core/commit/76b72c78e5a2f84aab015853470e843db7ce2ecf))
* **compiler-vapor:** preserve optional chains in repeated expressions ([d4d127c](https://github.com/vuejs/core/commit/d4d127c60a2b65e09c11ab1e9a7c14e9b1a62b6c))
* **compiler-vapor:** preserve parentheses in cached binary expressions ([#15544](https://github.com/vuejs/core/issues/15544)) ([131e2ad](https://github.com/vuejs/core/commit/131e2ad312c51bc368ee2e4a9d7243250947194c))
* **compiler-vapor:** preserve raw checkbox values with .attr ([e1a74ba](https://github.com/vuejs/core/commit/e1a74ba1cd3c03d84d0e7b431c2b3b99f288b46b))
* **compiler-vapor:** preserve special boolean values with .attr ([78f087b](https://github.com/vuejs/core/commit/78f087ba0e59ced95b077b2f91fdae348321f2b6))
* **compiler-vapor:** preserve template text and types during caching ([403b255](https://github.com/vuejs/core/commit/403b2551c8d15071b2d6da241073d95085b05c69))
* **compiler-vapor:** process v-for callback parameter defaults ([ab4bed8](https://github.com/vuejs/core/commit/ab4bed8bcc7409f47443e541572d25a3ed4bd750))
* **compiler-vapor:** replace repeated expressions only at exact AST node ranges ([2ff5ee1](https://github.com/vuejs/core/commit/2ff5ee1219190bc1040b72e7876e5825a61af258))
* **compiler-vapor:** resolve v-for aliases through their ast ([ba50a84](https://github.com/vuejs/core/commit/ba50a8436727c271849090dfde4f22ac804485a4))
* **compiler-vapor:** set element text for textContent bindings ([#15511](https://github.com/vuejs/core/issues/15511)) ([5276a5b](https://github.com/vuejs/core/commit/5276a5be77085adc55a28f7b500cfe5f5baca4b1))
* **compiler-vapor:** stabilize dynamic slot function references ([#15564](https://github.com/vuejs/core/issues/15564)) ([5bcfc4e](https://github.com/vuejs/core/commit/5bcfc4e9cd7c3d30761644ba3a22d26cbba9522d))
* **runtime-vapor:** advance hydration past multi-root async components ([#15532](https://github.com/vuejs/core/issues/15532)) ([90ddc69](https://github.com/vuejs/core/commit/90ddc6977f5240c518f228d3a97411d5072f910d))
* **runtime-vapor:** apply the client v-show value on allowed hydration mismatches ([#15537](https://github.com/vuejs/core/issues/15537)) ([b20e274](https://github.com/vuejs/core/commit/b20e274ff963261552a25bf06616406a2e62df74))
* **runtime-vapor:** assign to exposed refs through template refs ([#15522](https://github.com/vuejs/core/issues/15522)) ([11392af](https://github.com/vuejs/core/commit/11392af0218b5cca2307c36c2d3cde2b96a4d891))
* **runtime-vapor:** cache current KeepAlive branch when include/exclude changes ([#15525](https://github.com/vuejs/core/issues/15525)) ([b651ddb](https://github.com/vuejs/core/commit/b651ddb382196a64ca95fde9dc40d28a22c6879e))
* **runtime-vapor:** do not crash hydrating a null value binding ([#15541](https://github.com/vuejs/core/issues/15541)) ([9f93220](https://github.com/vuejs/core/commit/9f93220df738ec37afedf33295fb8ccf61b34b31))
* **runtime-vapor:** follow v-show through nested dynamic roots and interop content ([574ac3e](https://github.com/vuejs/core/commit/574ac3e0a30bbc505d0a55eff379a0d1567e11f0))
* **runtime-vapor:** hydrate empty text blocks in place ([58984c8](https://github.com/vuejs/core/commit/58984c80d53ff543da645d95ec61a14d963e828c))
* **runtime-vapor:** hydrate missing text among element children ([f5d628c](https://github.com/vuejs/core/commit/f5d628c2e0896a61fa4ce025815f263d0a4685bf))
* **runtime-vapor:** ignore v-show on a slot outlet root like vdom ([#15535](https://github.com/vuejs/core/issues/15535)) ([b23175f](https://github.com/vuejs/core/commit/b23175f570af1d588a2ae880b3d364a829537fd5))
* **runtime-vapor:** invoke interop vnode hooks exactly once ([#15501](https://github.com/vuejs/core/issues/15501)) ([3b6b624](https://github.com/vuejs/core/commit/3b6b62432a3bda13cc60c04b31773c06d6b56a9e))
* **runtime-vapor:** isolate custom directive errors ([#15484](https://github.com/vuejs/core/issues/15484)) ([fa4cbd6](https://github.com/vuejs/core/commit/fa4cbd6812143b2574a9a7242694cbaa58171aec))
* **runtime-vapor:** isolate props of a cached VDOM child in a Vapor KeepAlive ([#15560](https://github.com/vuejs/core/issues/15560)) ([ca300cd](https://github.com/vuejs/core/commit/ca300cd0c61f46d0b9d62da1e9efb68c449390ad))
* **runtime-vapor:** keep transition classes when updating class binding ([#15528](https://github.com/vuejs/core/issues/15528)) ([a5f7a2c](https://github.com/vuejs/core/commit/a5f7a2c1e39daff3c0d6f41579d9f542041634c2))
* **runtime-vapor:** keep v-for item order before empty nested branches ([#15529](https://github.com/vuejs/core/issues/15529)) ([052c768](https://github.com/vuejs/core/commit/052c768835f7695f0a17a3b693e15140220ac2f6))
* **runtime-vapor:** mark props as shallow so watching props is not deep ([#15506](https://github.com/vuejs/core/issues/15506)) ([958580b](https://github.com/vuejs/core/commit/958580bfc1338419438e2e2435376b3f5bc90ef2))
* **runtime-vapor:** pass attrs as props to functional vdom components ([#15494](https://github.com/vuejs/core/issues/15494)) ([52dc8e7](https://github.com/vuejs/core/commit/52dc8e76224891cc6ab098191b66aff286469450)), closes [#15493](https://github.com/vuejs/core/issues/15493)
* **runtime-vapor:** pass slots to vdom async components ([#15513](https://github.com/vuejs/core/issues/15513)) ([fe309d6](https://github.com/vuejs/core/commit/fe309d6b8649c380202074fa90f160430e94a7f1))
* **runtime-vapor:** preserve fragment ownership when hydrating empty text ([e08b905](https://github.com/vuejs/core/commit/e08b90571860699fe0c3eaf4282c741678f0de78))
* **runtime-vapor:** properly unmount nested vdom content ([#15524](https://github.com/vuejs/core/issues/15524)) ([922a7dd](https://github.com/vuejs/core/commit/922a7dddb20838a124750834ebee64978880ffaf))
* **runtime-vapor:** read emit listeners from the current vnode in vdom interop ([#15547](https://github.com/vuejs/core/issues/15547)) ([7b24caa](https://github.com/vuejs/core/commit/7b24caa6bce5f8be41a103a41b7b5be999d84e08))
* **runtime-vapor:** render empty branch for empty string dynamic component ([#15520](https://github.com/vuejs/core/issues/15520)) ([0e4ff65](https://github.com/vuejs/core/commit/0e4ff6505958c3808c2edf58c44e3c9a199f9bdf))
* **runtime-vapor:** resolve nodes of a vdom child rooted at a slot outlet ([#15542](https://github.com/vuejs/core/issues/15542)) ([9920cd3](https://github.com/vuejs/core/commit/9920cd3c9fc1e6044f5516ebf01c52cec83c5eff))
* **runtime-vapor:** show v-show element hydrated from hidden SSR output ([#15533](https://github.com/vuejs/core/issues/15533)) ([cdae5cf](https://github.com/vuejs/core/commit/cdae5cf0a28319ce7df238fabf11078bdb9696a1))
* **runtime-vapor:** skip reserved props in attrs and dynamic props ([#15497](https://github.com/vuejs/core/issues/15497)) ([ab722d1](https://github.com/vuejs/core/commit/ab722d18a2007c4174aa249479bbdc878b38ba84))
* **runtime-vapor:** skip update hooks on deferred teleport children mount ([#15527](https://github.com/vuejs/core/issues/15527)) ([cbb500f](https://github.com/vuejs/core/commit/cbb500fe1f57c85123ab11035d069e82fb3f6560))
* **runtime-vapor:** unmount KeepAlive component reactivated in a nested branch ([#15526](https://github.com/vuejs/core/issues/15526)) ([ed35682](https://github.com/vuejs/core/commit/ed356820a5e64a3d59ccadc3374d4d612e84b167))
* **runtime-vapor:** warn instead of applying directives through slot outlet roots ([#15488](https://github.com/vuejs/core/issues/15488)) ([fcf583e](https://github.com/vuejs/core/commit/fcf583e1c508a803e6f2f466b157bf50a10e09ad))
* **runtime-vapor:** warn on lifecycle hooks inside custom directives ([#15487](https://github.com/vuejs/core/issues/15487)) ([4cffa13](https://github.com/vuejs/core/commit/4cffa134d6d2a1b6452021e5c70ab8a2f454235a))
* **runtime-vapor:** warn on vdom object directives in vapor templates ([#15489](https://github.com/vuejs/core/issues/15489)) ([bb5a18f](https://github.com/vuejs/core/commit/bb5a18f0f7972fc7c8f157b6b84d23e1eb636e35))
* **vapor:** apply css vars through vapor root children ([#15505](https://github.com/vuejs/core/issues/15505)) ([423c614](https://github.com/vuejs/core/commit/423c614c4486453960b7dd91ca2e8304c8b70dc8))
* **vapor:** pass custom directive arguments as getters ([#15490](https://github.com/vuejs/core/issues/15490)) ([7d7a351](https://github.com/vuejs/core/commit/7d7a351293b5c1ca00e6ce9588732347ef691795))

# [3.6.0-rc.8](https://github.com/vuejs/core/compare/v3.6.0-rc.7...v3.6.0-rc.8) (2026-09-11)

### Bug Fixes

* **compiler-vapor:** emit createElement-backed children nested in a template ([#15441](https://github.com/vuejs/core/issues/15441)) ([cf95255](https://github.com/vuejs/core/commit/cf952554ff0ec97b654d69ba69a2f57e5063e7de))
* **compiler-vapor:** resolve is="vue:" on native tags as the component ([#15450](https://github.com/vuejs/core/issues/15450)) ([5aeb53c](https://github.com/vuejs/core/commit/5aeb53cbd98cef967f89fa15cca1b746117c288c))
* **runtime-vapor:** copy rawProps when injecting fallthrough attrs ([#15447](https://github.com/vuejs/core/issues/15447)) ([5bcdf9e](https://github.com/vuejs/core/commit/5bcdf9ee350fc54ba1b34b0b8f2a63a523f8affc))
* **runtime-vapor:** dispose component instances that never mounted ([#15457](https://github.com/vuejs/core/issues/15457)) ([efa2eae](https://github.com/vuejs/core/commit/efa2eae202e89cb2d052c968c04511c09b314dcf))
* **runtime-vapor:** honor move semantics and deferred branch renders in SlotFragment ([#15461](https://github.com/vuejs/core/issues/15461)) ([80a5678](https://github.com/vuejs/core/commit/80a5678e2cdce1bb749235024d4597f0836261dd))
* **runtime-vapor:** key dynamic component branches by the resolved component ([#15448](https://github.com/vuejs/core/issues/15448)) ([80141d6](https://github.com/vuejs/core/commit/80141d6fbb9d343774db7ec958bc0a2d90663528))
* **runtime-vapor:** merge component event listeners across prop sources ([#15444](https://github.com/vuejs/core/issues/15444)) ([2d2d130](https://github.com/vuejs/core/commit/2d2d1301af2dfa146668eb4262838f2be9ccbf3f)), closes [#15442](https://github.com/vuejs/core/issues/15442)
* **runtime-vapor:** merge declared class, style and event props across sources ([#15454](https://github.com/vuejs/core/issues/15454)) ([fbc7692](https://github.com/vuejs/core/commit/fbc769278341977d3ad365474329aa9730b7913a))
* **runtime-vapor:** register async setup with the ambient suspense boundary ([#15456](https://github.com/vuejs/core/issues/15456)) ([e9515f1](https://github.com/vuejs/core/commit/e9515f1ce838a6c45a5b5d9b58fff13457359938))
* **vapor:** correct v-once handling for components, slots and directives ([#15443](https://github.com/vuejs/core/issues/15443)) ([d85db6e](https://github.com/vuejs/core/commit/d85db6e800b07b8847e9ec69ed6a76c6b4b22f60))
* **vapor:** create dynamic component element fallbacks in the template namespace ([#15451](https://github.com/vuejs/core/issues/15451)) ([2923ef1](https://github.com/vuejs/core/commit/2923ef19aa8cdb68b57a39e9341a9638e746c651))

### Performance Improvements

* **runtime-vapor:** avoid allocating the hydration boundary closure on client render ([#15459](https://github.com/vuejs/core/issues/15459)) ([3227d3b](https://github.com/vuejs/core/commit/3227d3be0351276dc58deda121f84ec18df11d3e))
* **runtime-vapor:** keep dev-only fallthrough bookkeeping out of production ([51cce24](https://github.com/vuejs/core/commit/51cce24b02a57ae2e70420f149a742aaf27746e6))
* **runtime-vapor:** keep mergeProps out of the fallthrough path ([64bff85](https://github.com/vuejs/core/commit/64bff85d49e785359fce19fa4f688fe4fc3dd580))

# [3.6.0-rc.7](https://github.com/vuejs/core/compare/v3.6.0-rc.6...v3.6.0-rc.7) (2026-09-04)

### Bug Fixes

* **compiler-vapor:** drop comment children of Transition/TransitionGroup ([#15374](https://github.com/vuejs/core/issues/15374)) ([3495d0b](https://github.com/vuejs/core/commit/3495d0bdc098a7e8c6269c967b12dcba5ffea7c2)), closes [#15372](https://github.com/vuejs/core/issues/15372)
* **compiler-vapor:** preserve empty text nodes in component slots ([#15393](https://github.com/vuejs/core/issues/15393)) ([67abeb6](https://github.com/vuejs/core/commit/67abeb6253e2e0280733d70ffe763df00e227a29))
* **runtime-core:** relocate persisted transition roots on forced leave ([#15415](https://github.com/vuejs/core/issues/15415)) ([17811d8](https://github.com/vuejs/core/commit/17811d87cacbb99ae735f690c1543c002549ee91))
* **runtime-vapor:** apply hydration strategies to resolved async components ([#15402](https://github.com/vuejs/core/issues/15402)) ([00657e3](https://github.com/vuejs/core/commit/00657e37669df8e818bb2ce1f5c16c7d81643908))
* **runtime-vapor:** avoid re-registering fired once listeners ([#15386](https://github.com/vuejs/core/issues/15386)) ([092b428](https://github.com/vuejs/core/commit/092b42879ae8cdbb672c92896b6295af02bc0e16)), closes [#15378](https://github.com/vuejs/core/issues/15378)
* **runtime-vapor:** avoid rebinding fired once handlers in dynamic props ([#15383](https://github.com/vuejs/core/issues/15383)) ([8ac7525](https://github.com/vuejs/core/commit/8ac7525e609a73833892babec424c6def7695d47)), closes [#15378](https://github.com/vuejs/core/issues/15378)
* **runtime-vapor:** buffer deferred teleport target mounts on the suspense boundary ([#15387](https://github.com/vuejs/core/issues/15387)) ([fb78bb0](https://github.com/vuejs/core/commit/fb78bb0388760c884c58ba69f24909be561416d6))
* **runtime-vapor:** de-structured rest does not include inherited properties ([#15390](https://github.com/vuejs/core/issues/15390)) ([c973649](https://github.com/vuejs/core/commit/c9736498f4794c93fa2083ca6a31a894d6c3c888))
* **runtime-vapor:** derive transition persisted deterministically and let the renderer own v-show enter ([#15412](https://github.com/vuejs/core/issues/15412)) ([01b41a8](https://github.com/vuejs/core/commit/01b41a82daa15b1057afd53f4a980af67dcd8fbb))
* **runtime-vapor:** gate interop fallback delegation with a SLOT_RESOLVER bit ([8f5e9e9](https://github.com/vuejs/core/commit/8f5e9e9e1dea3839d61a8437afde0129b234f1f2))
* **runtime-vapor:** harden slot fast-path gates ([cc4ac6c](https://github.com/vuejs/core/commit/cc4ac6cff73c153de2b9016fb58f01118e2d0fc5))
* **runtime-vapor:** keep async wrapper hooks across deferred hydration ([#15406](https://github.com/vuejs/core/issues/15406)) ([29fa76a](https://github.com/vuejs/core/commit/29fa76acdea3d8dabe899bc35551bbce54baff9d))
* **runtime-vapor:** keep fallthrough live for custom element root instances ([#15392](https://github.com/vuejs/core/issues/15392)) ([e8e4044](https://github.com/vuejs/core/commit/e8e40445536489461848a01c27a7dc2be089f5ba))
* **runtime-vapor:** key async component branches by state ([#15401](https://github.com/vuejs/core/issues/15401)) ([ee99fe5](https://github.com/vuejs/core/commit/ee99fe5262fbeb44b330f644ac75cf58fc9535de))
* **runtime-vapor:** land v-for rows after leaving rows at the list tail ([ff0adb8](https://github.com/vuejs/core/commit/ff0adb8079546e3b256c1ed496a02c92d205d442))
* **runtime-vapor:** rebind transition hooks on prop change for dynamic slot roots ([#15416](https://github.com/vuejs/core/issues/15416)) ([d7d5f7d](https://github.com/vuejs/core/commit/d7d5f7d7002843e0f01d92626efc1b00bd3510fd))
* **runtime-vapor:** relocate v-for rows as reorders instead of enters ([78ff63b](https://github.com/vuejs/core/commit/78ff63b8f91d6b0460217fdb3f6b8c7050f7dd5b))
* **runtime-vapor:** resolve hydration anchors by SSR fragment range ownership ([#15428](https://github.com/vuejs/core/issues/15428)) ([3cff593](https://github.com/vuejs/core/commit/3cff5931343cf542e59e251714016df408d89a59))
* **runtime-vapor:** reuse SSR v-if anchors in dynamic elements ([#15373](https://github.com/vuejs/core/issues/15373)) ([f5a92ee](https://github.com/vuejs/core/commit/f5a92eef63c0b59df3b901029f83377ea4e8e355)), closes [#15371](https://github.com/vuejs/core/issues/15371)
* **runtime-vapor:** scope each teleport children render so slot re-runs stop stale effects ([#15388](https://github.com/vuejs/core/issues/15388)) ([7120725](https://github.com/vuejs/core/commit/71207256955b4f7c4147c2a28ab22664e5e0748e))
* **runtime-vapor:** should preserve style merging order from static and v-bind props ([#15409](https://github.com/vuejs/core/issues/15409)) ([29f2410](https://github.com/vuejs/core/commit/29f2410b01519bdbba925c7d63a23e9746da5847))
* **runtime-vapor:** skip rendering an async wrapper unmounted while loading under Suspense ([#15405](https://github.com/vuejs/core/issues/15405)) ([eb3f096](https://github.com/vuejs/core/commit/eb3f096c4d500d6d4875f4f94d9c3aa904e985f3))
* **runtime-vapor:** stop resuming an out-in branch after unmount ([#15413](https://github.com/vuejs/core/issues/15413)) ([fcae0e9](https://github.com/vuejs/core/commit/fcae0e90264f3491df4c8eb0cfe2869a38181847))
* **runtime-vapor:** update custom element slot outlet name in place ([#15394](https://github.com/vuejs/core/issues/15394)) ([ccb121e](https://github.com/vuejs/core/commit/ccb121e83350a06428565a5541e2ee03626e4e2e))

### Performance Improvements

* **runtime-vapor:** apply slot stability analysis under an enclosing boundary ([4b3adcb](https://github.com/vuejs/core/commit/4b3adcb1429ab6c36cab2b145345d7b818b6a10f))
* **runtime-vapor:** gate async wrapper branches for tree-shaking ([#15408](https://github.com/vuejs/core/issues/15408)) ([783cc7a](https://github.com/vuejs/core/commit/783cc7a318b067685e6a73374a6b8482a6c288e6))
* **runtime-vapor:** mirror the slot fast path in the interop outlet ([ec89023](https://github.com/vuejs/core/commit/ec890236c683d65010387d6a83af69658134cdf0))
* **runtime-vapor:** resolve raw slots in the fast-path decision ([947b0fc](https://github.com/vuejs/core/commit/947b0fc0454be59c3c8920a338d8fc0551dc31c6))
* **runtime-vapor:** take the slot fast path for unmarked outlets under a boundary ([2774aab](https://github.com/vuejs/core/commit/2774aab7eda52fb9336757e70b57cf8553a338fa))
* **runtime-vapor:** take the slot fast path for unmarked outlets under a boundary ([9d7d446](https://github.com/vuejs/core/commit/9d7d446f2e2bb7a5ebf6f53f7b2c1adc2e0cf550))
* **runtime-vapor:** wrap once slot fallbacks once on the interop path ([5a06a63](https://github.com/vuejs/core/commit/5a06a6357ebdec83bbebe555a0781cd07e29d5db))

# [3.6.0-rc.6](https://github.com/vuejs/core/compare/v3.6.0-rc.5...v3.6.0-rc.6) (2026-08-28)

### Bug Fixes

* **hmr:** cover vapor fast-path reload with the hmr updating flag and reset it on failed updates ([991a885](https://github.com/vuejs/core/commit/991a885bb13185020f4b9d7d77dc1b0c3d9b49d1))
* **runtime-vapor:** align DOM prop updates with VDOM ([#15343](https://github.com/vuejs/core/issues/15343)) ([84833e2](https://github.com/vuejs/core/commit/84833e2453e12bdd68b31e09512fc036990e4b60))
* **runtime-vapor:** claim runtime structural anchors so block validity matches across builds ([2473b78](https://github.com/vuejs/core/commit/2473b781032a82c02172470c600cbe38d0204fc6))
* **runtime-vapor:** clear v-for index alias for non-object sources ([#15364](https://github.com/vuejs/core/issues/15364)) ([f945b0e](https://github.com/vuejs/core/commit/f945b0edb587efc03a7e50c680906562c1da9fb1))
* **runtime-vapor:** count each hydration cursor exit once ([7710394](https://github.com/vuejs/core/commit/7710394c3ce6794752e1273218236a5477e3fb66))
* **runtime-vapor:** do not skip the initial DOM prop set ([#15341](https://github.com/vuejs/core/issues/15341)) ([64671b5](https://github.com/vuejs/core/commit/64671b5c54bae054f454bb35e20e680046d473af)), closes [#15339](https://github.com/vuejs/core/issues/15339)
* **runtime-vapor:** key the null dynamic component branch by its resolved sentinel ([7c8d34a](https://github.com/vuejs/core/commit/7c8d34a13fa0b47bf22eefeb9c79db9374f10048))
* **runtime-vapor:** own each dev render generation with a render scope for HMR ([9ab65a1](https://github.com/vuejs/core/commit/9ab65a1e443c3a87f60fb628193ece792cbdccfc))
* **runtime-vapor:** render a null dynamic component as an empty branch ([a447d80](https://github.com/vuejs/core/commit/a447d806fb304a8af2265ee85d43280bc11b019a))
* **runtime-vapor:** set value as attribute so form reset restores it ([#15340](https://github.com/vuejs/core/issues/15340)) ([23a2b2c](https://github.com/vuejs/core/commit/23a2b2ca7c36c15cd774daa313fbad32e44e3dfb)), closes [#15338](https://github.com/vuejs/core/issues/15338)
* **runtime-vapor:** skip the restore on a second cursor exit ([9e6d1e5](https://github.com/vuejs/core/commit/9e6d1e5634eca58c692a56d4aaa90b465a375c93))
* **scheduler:** restore scheduler state after flush errors ([70bd789](https://github.com/vuejs/core/commit/70bd789b9636e7fd74a136991a4ee78bef060a3c))

### Performance Improvements

* **runtime-vapor:** avoid quadratic scan when leaving a hydration boundary ([9905d7d](https://github.com/vuejs/core/commit/9905d7d6973b425fb808520e00ac4399e681f635))
* **runtime-vapor:** cache template adopt target ([29ed4b0](https://github.com/vuejs/core/commit/29ed4b0bcd774fc83a5a21587c1a26ff70a325f6))


# [3.6.0-rc.5](https://github.com/vuejs/core/compare/v3.6.0-rc.4...v3.6.0-rc.5) (2026-08-21)

### Bug Fixes

* **runtime-vapor:** align attrs fallthrough semantics with vdom ([293ca1c](https://github.com/vuejs/core/commit/293ca1ca3c8f49afcda69356bee5689b1d552488))
* **runtime-vapor:** branch-scope ownership for fallthrough attr effects ([be7157e](https://github.com/vuejs/core/commit/be7157e7076a26263ec41637b7229ded3e697d6e))
* **runtime-vapor:** fallthrough attrs onto interop vnode roots ([5073eb5](https://github.com/vuejs/core/commit/5073eb5bcb9b5ea6b3371d63413536d5bc2bc26c))
* **runtime-vapor:** flush pending transition cbs on the resolved element ([f2fa54d](https://github.com/vuejs/core/commit/f2fa54df3e29511111be92263e154442e4f89293))
* **runtime-vapor:** full fallthrough for functional components with declared props ([ef83790](https://github.com/vuejs/core/commit/ef8379038774e8c59afc6df1d647d848f97dec60))
* **runtime-vapor:** preserve nested vdom slot content ([#15304](https://github.com/vuejs/core/issues/15304)) ([1a2de08](https://github.com/vuejs/core/commit/1a2de08c0b3ebfebe2fa07ed2b545df17073fea4)), closes [#15303](https://github.com/vuejs/core/issues/15303)
* **runtime-vapor:** re-resolve transition hooks on prop change ([d3fde91](https://github.com/vuejs/core/commit/d3fde917f036b9473d2441b8862c571d396784da))
* **runtime-vapor:** reflow the TransitionGroup's own document for moves ([36dd186](https://github.com/vuejs/core/commit/36dd18616f664f88a262fb20b609a6071dbf3c20))
* **runtime-vapor:** resolve element namespace at interop boundaries ([#15321](https://github.com/vuejs/core/issues/15321)) ([e86e35b](https://github.com/vuejs/core/commit/e86e35b1232de6f554b54d1ccf6118362ace94c3))
* **runtime-vapor:** restore rendering suspense boundary in fragment ctx ([5c2805d](https://github.com/vuejs/core/commit/5c2805dbaf2ece13736ae3fbe2bac849c814c304))
* **runtime-vapor:** stop fallthrough resolution at slot outlets ([10f666e](https://github.com/vuejs/core/commit/10f666e67c39cc8781acb647b4f58302ff173daa))

### Performance Improvements

* **runtime-vapor:** collect-only child snapshot in TransitionGroup beforeUpdate ([744d64d](https://github.com/vuejs/core/commit/744d64dbac14c806003970a1214b69f84451eeae))
* **runtime-vapor:** skip TransitionGroup bookkeeping on ForBlock wrappers ([2c914ef](https://github.com/vuejs/core/commit/2c914ef8a2b9cda8af0a029fac2083be321d268d))
* **runtime-vapor:** trim TransitionGroup per-child props tracking ([c526d45](https://github.com/vuejs/core/commit/c526d45227770a533105bf95045f13b5d83c9cfb))
* **runtime-vapor:** trim v-for hot-path allocations ([#15329](https://github.com/vuejs/core/issues/15329)) ([8d83bb2](https://github.com/vuejs/core/commit/8d83bb2df065260e0c532489a8e7c0cac4a89728))

# [3.6.0-rc.4](https://github.com/vuejs/core/compare/v3.6.0-rc.3...v3.6.0-rc.4) (2026-08-14)

### Bug Fixes

* **compiler-vapor:** preserve modifiers on merged event handlers ([#15265](https://github.com/vuejs/core/issues/15265)) ([d574d1d](https://github.com/vuejs/core/commit/d574d1d59a503b2200f16af84edb79843010c694)), closes [#15264](https://github.com/vuejs/core/issues/15264)
* **compiler-vapor:** propagate component root through Transition ([#15275](https://github.com/vuejs/core/issues/15275)) ([0a65e60](https://github.com/vuejs/core/commit/0a65e60af86cadedab2531eb8c2b039dab179941)), closes [#15274](https://github.com/vuejs/core/issues/15274)
* **runtime-vapor:** avoid redundant transition block resolution ([#15272](https://github.com/vuejs/core/issues/15272)) ([66cdfba](https://github.com/vuejs/core/commit/66cdfbae498bb601c3c4a3a03722207b76874754))
* **runtime-vapor:** normalize declared style props (fix [#15285](https://github.com/vuejs/core/issues/15285)) ([#15286](https://github.com/vuejs/core/issues/15286)) ([75a8792](https://github.com/vuejs/core/commit/75a8792064fbbd2cb360477987ce06cfc7223b88))
* **runtime-vapor:** preserve cached input effects across nested branch teardown ([#15293](https://github.com/vuejs/core/issues/15293)) ([cd8b8da](https://github.com/vuejs/core/commit/cd8b8dafb0edc8979b3cb8fca269aa320b4f6a6f))
* **runtime-vapor:** preserve child keys in nested fragments ([#15292](https://github.com/vuejs/core/issues/15292)) ([17f69ca](https://github.com/vuejs/core/commit/17f69cae0c25d921c3fe713a16aa7c91282542cf))
* **runtime-vapor:** release unmounted v-for component items from the parent scope ([7db1454](https://github.com/vuejs/core/commit/7db14544ea622297802635d7e953633f587a1c19))
* **runtime-vapor:** remove v-for components before scope cleanup ([aac355d](https://github.com/vuejs/core/commit/aac355dcb0e8fe0d694699ea18ab59031f253cbe))
* **runtime-vapor:** respect inheritAttrs ownership for component roots ([#15279](https://github.com/vuejs/core/issues/15279)) ([961eadb](https://github.com/vuejs/core/commit/961eadb1871caaf4e80240555d1bdb743420ddc2)), closes [#15277](https://github.com/vuejs/core/issues/15277)
* **runtime-vapor:** scope fallback prop caches to active consumers ([e8a09b3](https://github.com/vuejs/core/commit/e8a09b3f42b83afa2add18c2e533f8163b44f934))
* **runtime-vapor:** scope prop source caches to consumers ([22b9b41](https://github.com/vuejs/core/commit/22b9b41bc1457553dddf78ad2ab7992526e5ba41))
* **vapor:** preserve dynamic v-for slot state ([#15280](https://github.com/vuejs/core/issues/15280)) ([38a095d](https://github.com/vuejs/core/commit/38a095dc3a8cff7060531a18c0fa5b7d42a1d66b)), closes [#15276](https://github.com/vuejs/core/issues/15276)

# [3.6.0-rc.3](https://github.com/vuejs/core/compare/v3.6.0-rc.2...v3.6.0-rc.3) (2026-08-11)

### Bug Fixes

* **compiler-sfc:** avoid walking cached type references ([#15175](https://github.com/vuejs/core/issues/15175)) ([c9389cc](https://github.com/vuejs/core/commit/c9389cc65e44b6cd60e56e2a7db1c4d2721501d5)), closes [#15174](https://github.com/vuejs/core/issues/15174)
* **compiler-vapor:** fold falsy hidden bindings into static templates ([467ad03](https://github.com/vuejs/core/commit/467ad033bff337a2d980921c640509b6ff2191fe))
* **compiler-vapor:** generate v-model after prop effects ([#15201](https://github.com/vuejs/core/issues/15201)) ([721ce4f](https://github.com/vuejs/core/commit/721ce4f6bd3c1f9400d45231b16a059531a16f6c))
* **compiler-vapor:** keep the space after a quoted attribute value ([#15259](https://github.com/vuejs/core/issues/15259)) ([a9e6e80](https://github.com/vuejs/core/commit/a9e6e806dc03dae0d644c608557f5accd7b13547)), closes [#15257](https://github.com/vuejs/core/issues/15257)
* **compiler-vapor:** preserve optional chaining in cached member expressions ([#15229](https://github.com/vuejs/core/issues/15229)) ([14ef8d1](https://github.com/vuejs/core/commit/14ef8d13f4e1756800a54b9e9221a7265c59916c)), closes [#15226](https://github.com/vuejs/core/issues/15226)
* **compiler-vapor:** wrap custom directive value in parens ([#15258](https://github.com/vuejs/core/issues/15258)) ([2666662](https://github.com/vuejs/core/commit/2666662920c49e1420c2b7cf585df11d881ea733)), closes [#15253](https://github.com/vuejs/core/issues/15253)
* **runtime-vapor:** align app unmount lifecycle with vdom ([#15262](https://github.com/vuejs/core/issues/15262)) ([fc65972](https://github.com/vuejs/core/commit/fc659725347022e7a105e5b86fd6352e13287d85)), closes [#15234](https://github.com/vuejs/core/issues/15234)
* **runtime-vapor:** avoid tracking v-show source in fragment effects ([#15204](https://github.com/vuejs/core/issues/15204)) ([3f08c4e](https://github.com/vuejs/core/commit/3f08c4e3e800987c474b1ed64cc1ade31aaefd82))
* **runtime-vapor:** avoid tracking v-show transition hooks ([#15203](https://github.com/vuejs/core/issues/15203)) ([0aca1e0](https://github.com/vuejs/core/commit/0aca1e0d84efaffacac03cabc00af92730985d2f)), closes [#15202](https://github.com/vuejs/core/issues/15202)
* **runtime-vapor:** clean up teleport targets on scope disposal ([#15238](https://github.com/vuejs/core/issues/15238)) ([25dcb37](https://github.com/vuejs/core/commit/25dcb3720ecb1015f92b1c6895bed89aa43d0398)), closes [#15236](https://github.com/vuejs/core/issues/15236)
* **runtime-vapor:** constrain expose to Exposed type ([#15188](https://github.com/vuejs/core/issues/15188)) ([45e594b](https://github.com/vuejs/core/commit/45e594bd87056a2d765d3d69f0362e342078edc4))
* **runtime-vapor:** defer KeepAlive branch removal until cache pruning ([#15189](https://github.com/vuejs/core/issues/15189)) ([2d0e207](https://github.com/vuejs/core/commit/2d0e207175ea02a7eb938b38452e4215d59cb9c7))
* **runtime-vapor:** defer KeepAlive updates while async setup is pending ([#15172](https://github.com/vuejs/core/issues/15172)) ([d179213](https://github.com/vuejs/core/commit/d179213a37e6a7c4a426eb28a0dbd3ff4af50320))
* **runtime-vapor:** handle custom directives on async components ([#15167](https://github.com/vuejs/core/issues/15167)) ([4616c02](https://github.com/vuejs/core/commit/4616c021f60db9c8ec9f72a59cb9804458cf6ab7))
* **runtime-vapor:** handle custom directives on fragment roots ([#15158](https://github.com/vuejs/core/issues/15158)) ([8a8d972](https://github.com/vuejs/core/commit/8a8d972fa734a741df5c42619e4e677ae6a2cacc)), closes [#15157](https://github.com/vuejs/core/issues/15157)
* **runtime-vapor:** isolate cached component props and dynamic slots ([#15251](https://github.com/vuejs/core/issues/15251)) ([ecc09cd](https://github.com/vuejs/core/commit/ecc09cd9dfcdd00379e0324f88195d206b951b98)), closes [#15228](https://github.com/vuejs/core/issues/15228)
* **runtime-vapor:** normalize class prop passed to components ([#15230](https://github.com/vuejs/core/issues/15230)) ([35ba88a](https://github.com/vuejs/core/commit/35ba88ac0893b5c89fac563a36dad6152d4ca31d)), closes [#15227](https://github.com/vuejs/core/issues/15227)
* **runtime-vapor:** preserve functional component root bindings ([#15149](https://github.com/vuejs/core/issues/15149)) ([c3bc9e1](https://github.com/vuejs/core/commit/c3bc9e15cc043b3c32e23952bd500833f939624b))
* **runtime-vapor:** preserve hydrated vdom slot fallback position ([0b547d2](https://github.com/vuejs/core/commit/0b547d25809b5f2ee9d5ae3383bd2ec690ea573c))
* **runtime-vapor:** preserve move semantics for VDOM roots ([#15191](https://github.com/vuejs/core/issues/15191)) ([03c0a53](https://github.com/vuejs/core/commit/03c0a53bcab16a1a074f89aa411bec77dbd0a4c4))
* **runtime-vapor:** preserve pending async hydration ranges ([#15150](https://github.com/vuejs/core/issues/15150)) ([3c9499c](https://github.com/vuejs/core/commit/3c9499c35f6f178dc9c6e086e6328573d40084a6))
* **runtime-vapor:** preserve vdom props normalization in interop ([#15261](https://github.com/vuejs/core/issues/15261)) ([b140916](https://github.com/vuejs/core/commit/b140916b5da8fe2545418651999356778b9d65a8)), closes [#15254](https://github.com/vuejs/core/issues/15254)
* **runtime-vapor:** properly prune interop keep-alive entries ([#15181](https://github.com/vuejs/core/issues/15181)) ([135c406](https://github.com/vuejs/core/commit/135c406e5dcd8b6bf7d59cd4daeb41ff5d100890))
* **runtime-vapor:** remove special boolean attributes for falsy values ([#15186](https://github.com/vuejs/core/issues/15186)) ([88fcf1e](https://github.com/vuejs/core/commit/88fcf1ec723e4e52c1f2cb874e9332a9397287bb))
* **runtime-vapor:** restore concurrent async hydration context ([#15179](https://github.com/vuejs/core/issues/15179)) ([6173a40](https://github.com/vuejs/core/commit/6173a401594a01d382919c17c73882816558b79b))
* **runtime-vapor:** schedule async hydration anchors before updates ([#15180](https://github.com/vuejs/core/issues/15180)) ([ee0e5ff](https://github.com/vuejs/core/commit/ee0e5ff8dea36e454826d0c9e948bd32dbb18bd9))
* **runtime-vapor:** support vdom slot content in Transition ([#15159](https://github.com/vuejs/core/issues/15159)) ([bf59788](https://github.com/vuejs/core/commit/bf5978815d541e976d0705b7f4864e0ad518fa70))
* **runtime-vapor:** unmount leaving KeepAlive cache entries ([#15190](https://github.com/vuejs/core/issues/15190)) ([60e3b57](https://github.com/vuejs/core/commit/60e3b57d1c953fca597f29fa4148d57d196eabe0))
* **types:** allow Vapor JSX Element in defineComponent render functions ([#15193](https://github.com/vuejs/core/issues/15193)) ([c49b688](https://github.com/vuejs/core/commit/c49b688b2e51d66995beb69f57adf0563158e741))
* **types:** prevent infer Exposed as JSX.Element for defineVaporComponent ([#15242](https://github.com/vuejs/core/issues/15242)) ([88b1151](https://github.com/vuejs/core/commit/88b11512b8a549fe3c58884a646aa9f4dd0d3edc))
* **vapor:** align component v-text and v-html with vdom ([#15195](https://github.com/vuejs/core/issues/15195)) ([dff8dd5](https://github.com/vuejs/core/commit/dff8dd5badaddea39f91da674be84d6af6f0f857))
* **vapor:** handle keyed slot roots ([87faca4](https://github.com/vuejs/core/commit/87faca486dba7da4379cc17b163dc654815298b4))
* **vapor:** handle markerless slot hydration anchors ([7d9d43d](https://github.com/vuejs/core/commit/7d9d43db16260bf2cb90119161bccaddc3acfd62))
* **vapor:** mark forwarded root slot outlets ([6945e14](https://github.com/vuejs/core/commit/6945e1426ea9c865b02e92762dce72e3f0e12e0b))
* **vapor:** preserve vdom slot fallback position ([3c4e5b7](https://github.com/vuejs/core/commit/3c4e5b7916efc08268687c03f8fb305d23c1370e))
* **vapor:** resolve fallback across multiple slot roots ([2f82eaf](https://github.com/vuejs/core/commit/2f82eafc2112e77ae2d4b85aa7cce345e4b4db36))


# [3.6.0-rc.2](https://github.com/vuejs/core/compare/v3.6.0-rc.1...v3.6.0-rc.2) (2026-07-22)

### Bug Fixes

* **compiler-vapor:** avoid helper and cache variable name collisions ([#15124](https://github.com/vuejs/core/issues/15124)) ([e9cb7c8](https://github.com/vuejs/core/commit/e9cb7c86109f860c873470751a7cc653f9f31f43))
* **runtime-core,runtime-vapor:** restore undefined effect scope after `setCurrentInstance` ([#15141](https://github.com/vuejs/core/issues/15141)) ([3e41d52](https://github.com/vuejs/core/commit/3e41d52536dfe9ccd7440248824cdc0d3d43b2aa))
* **runtime-vapor:** apply transition hooks before suspense insertion ([#15133](https://github.com/vuejs/core/issues/15133)) ([567c515](https://github.com/vuejs/core/commit/567c515bd0f2897269e0b44c1f1c2c5c2fdb12a5))
* **runtime-vapor:** contain setup errors in prod ([#15130](https://github.com/vuejs/core/issues/15130)) ([6921182](https://github.com/vuejs/core/commit/69211821539136ee51c67a1512c9edf1bdbfe86d))
* **runtime-vapor:** create slot anchor when hydrating unwrapped interop slot content ([#15131](https://github.com/vuejs/core/issues/15131)) ([42a7186](https://github.com/vuejs/core/commit/42a718673cb09eda9f3b599faa1352fa792b5edb))
* **runtime-vapor:** defer mount hooks to owning suspense boundary ([#15139](https://github.com/vuejs/core/issues/15139)) ([7d63723](https://github.com/vuejs/core/commit/7d63723a0e3784545f5566656c6db58ea7f31a73))
* **runtime-vapor:** defer post-render effects to vdom suspense boundaries ([#15144](https://github.com/vuejs/core/issues/15144)) ([429006e](https://github.com/vuejs/core/commit/429006e3ac914658861ee77cbbcc5edfa7740c4a))
* **runtime-vapor:** hydrate vapor components in deferred vdom hydration via interop ([#15132](https://github.com/vuejs/core/issues/15132)) ([ce85e8a](https://github.com/vuejs/core/commit/ce85e8ad27fb3f4f2763eb8e64e1ea61c59e8cbe))
* **runtime-vapor:** preserve pending async component position ([#15147](https://github.com/vuejs/core/issues/15147)) ([fb4538c](https://github.com/vuejs/core/commit/fb4538ccd77c0d8b0d4b1ec0fd925a438ce0eb05))
* **runtime-vapor:** restore instance context when handling async setup result ([#15129](https://github.com/vuejs/core/issues/15129)) ([208f1ed](https://github.com/vuejs/core/commit/208f1ed3bbe0079f7ca5d6024fb9e4899e7fdf6f))
* **runtime-vapor:** sync transition hooks on interop update ([#15140](https://github.com/vuejs/core/issues/15140)) ([39b1ddf](https://github.com/vuejs/core/commit/39b1ddf5b9dfec07de8e05d96e8845117c54edc5))
* **runtime-vapor:** update logical child cache after hydration mutations ([#15145](https://github.com/vuejs/core/issues/15145)) ([d385f89](https://github.com/vuejs/core/commit/d385f8960751dc9866639acd4ac60eb729922d61))
* **runtime-vapor:** validate props for vdom interop ([#15111](https://github.com/vuejs/core/issues/15111)) ([a686662](https://github.com/vuejs/core/commit/a686662492f00c4cb2552cf9ffcc39fc13e0730f))

### Features

* **compiler-vapor:** make event delegation opt-in ([#15127](https://github.com/vuejs/core/issues/15127)) ([810a1ef](https://github.com/vuejs/core/commit/810a1ef0b3ab1a8b3398213a5784c0207603f775))

### BREAKING CHANGES

#### Vapor event delegation is now opt-in

To align Vapor Mode with standard Vue and native DOM event behavior, DOM event listeners are now attached directly to elements by default. Previously, supported events were automatically delegated to `document`, which could produce behavioral differences from VDOM Mode—for example, an ancestor calling `stopPropagation()` could prevent a child handler from running.

Document-level delegation is now an explicit optimization. Use the Vapor-only `.delegate` modifier to opt in for supported static events:

```vue
<button @click.delegate="onClick" />
```
The `compilerOptions.eventDelegation` option has been removed. Remove this option from existing configurations and add `.delegate` to individual listeners where delegation is desired.


# [3.6.0-rc.1](https://github.com/vuejs/core/compare/v3.6.0-beta.17...v3.6.0-rc.1) (2026-07-18)
# Vue 3.6.0-rc.1

Vue 3.6 is now entering the RC phase as we have completed the intended feature set for Vapor Mode.

3.6 also includes a major refactor of `@vue/reactivity` based on [alien-signals](https://github.com/stackblitz/alien-signals), which significantly improves the reactivity system's performance and memory usage.

For more details about Vapor Mode, see the [About Vapor Mode](#about-vapor-mode) section later in this release note.



### Bug Fixes

* **hydration:** avoid resolving inherited fallback in forwarded slots ([4c215b5](https://github.com/vuejs/core/commit/4c215b5bd293e18f3a4c62b627a7696016afb982))
* **hydration:** remove adopted SSR DOM for unresolved async setup ([3859af4](https://github.com/vuejs/core/commit/3859af4066edeba647e886decb9b4737d7f371cc))
* **runtime-vapor:** avoid patching invalid VNode slot content ([25f5a8a](https://github.com/vuejs/core/commit/25f5a8ae6ed3df9c4e3fbaed0da32ce0466c5612))
* **runtime-vapor:** clean up detached slot branches ([b41009d](https://github.com/vuejs/core/commit/b41009d41b21c98174b214eebd271d456215d177))
* **runtime-vapor:** defer slot content anchors during hydration ([9b9e4bd](https://github.com/vuejs/core/commit/9b9e4bd6efdbce7de258d27e88155bff657d6ae9))
* **runtime-vapor:** preserve outer pending slot anchors ([4af4bf9](https://github.com/vuejs/core/commit/4af4bf92a46426631ed6323e542227855b2fc86f))
* **runtime-vapor:** preserve slot content anchors during mismatch recovery ([26f90b5](https://github.com/vuejs/core/commit/26f90b58977ee84569b5599700dbe9e864c880a4))
* **runtime-vapor:** preserve v-show transition on vdom child ([#15074](https://github.com/vuejs/core/issues/15074)) ([fe882c9](https://github.com/vuejs/core/commit/fe882c93bb3ec37772126de1cb5c646edb56ace4)), closes [#15073](https://github.com/vuejs/core/issues/15073)
* **runtime-vapor:** preserve vapor slot owner during interop slot dry run ([#15031](https://github.com/vuejs/core/issues/15031)) ([340630e](https://github.com/vuejs/core/commit/340630ea37388e12f176a11cadcbdfe8e55e5912))
* **runtime-vapor:** preserve VNode anchors in dynamic component hydration ([898e2ca](https://github.com/vuejs/core/commit/898e2ca2441ea3ac064f3b38db47a0aa1b7a556d))
* **runtime-vapor:** remove unsafe slot dry runs from vdom interop ([#15089](https://github.com/vuejs/core/issues/15089)) ([3d42cdf](https://github.com/vuejs/core/commit/3d42cdf380b23da000de0ff9d6c3de5d77e0b0d1)), closes [#14793](https://github.com/vuejs/core/issues/14793)
* **runtime-vapor:** reuse hydration anchor candidates ([06778e7](https://github.com/vuejs/core/commit/06778e705aa87e35f6058c575c562c355a365523))
* **vapor:** handle v-if and v-show on transition roots ([#15069](https://github.com/vuejs/core/issues/15069)) ([8f62f2e](https://github.com/vuejs/core/commit/8f62f2e57519dcb80c9b3b42588c77ee6d2b0a2f)), closes [#15068](https://github.com/vuejs/core/issues/15068)


## About Vapor Mode

Vapor Mode is a new compilation mode for Vue Single-File Components (SFCs) with the goal of reducing baseline bundle size and improving performance.

It is 100% opt-in and supports a subset of existing Vue APIs with mostly identical behavior. Features that depend on VNodes or the component public instance proxy are not available in Vapor components.

Vapor Mode has demonstrated the same level of performance as Solid and Svelte 5 in [third-party benchmarks](https://github.com/krausest/js-framework-benchmark).

### General Stability Notes

Vapor Mode is feature-complete in Vue 3.6 RC. For now, we recommend using it in the following cases:

- Partial usage in existing apps, such as implementing a performance-sensitive page in Vapor Mode.
- Building small new apps entirely in Vapor Mode.

## Opting In to Vapor Mode

Vapor Mode supports template-only SFCs and SFCs using `<script setup>`; the Options API is not supported. The following forms are supported:

```vue
<script setup vapor>
// ...
</script>
```

`<script vapor>` is shorthand for `<script setup vapor>`:

```vue
<script vapor>
// ...
</script>
```

The `vapor` marker can also be placed on the template, enabling Vapor compilation for the entire SFC:

```vue
<template vapor>
  <!-- ... -->
</template>
```

## Creating an App and Using VDOM Interop

### Pure Vapor Applications

Applications composed entirely of Vapor components can use `createVaporApp()`:

```js
import { createVaporApp } from 'vue'
import App from './App.vue'

createVaporApp(App).mount('#app')
```

Apps created this way avoid pulling in the Virtual DOM runtime code and allow the baseline bundle size to be drastically reduced.

### Enabling VDOM Interop

To use Vapor components in a VDOM app instance created via `createApp()`, the `vaporInteropPlugin` must be installed:

```js
import { createApp, vaporInteropPlugin } from 'vue'
import App from './App.vue'

createApp(App).use(vaporInteropPlugin).mount('#app')
```

A Vapor app instance can also install `vaporInteropPlugin` to allow VDOM components to be used inside, but this pulls in the VDOM runtime and offsets the benefits of a smaller bundle.

Components authored with render functions or JSX remain VDOM components and also require interop when used in a Vapor application.

When the interop plugin is installed, Vapor and non-Vapor components can be nested inside each other. This currently covers standard props, events, and slots usage, but does not yet account for all possible edge cases. For example, there may still be rough edges when using a VDOM-based component library in Vapor Mode.

In general, we recommend having distinct regions in an app where one rendering mode or the other is used, and avoiding mixed nesting as much as possible.

## Feature Compatibility

By design, Vapor Mode supports a subset of existing Vue features. For the supported subset, we aim to deliver the same behavior according to the API specifications. The following features are currently unsupported or do not apply to Vapor Mode:

- Options API
- `app.config.globalProperties`
- `getCurrentInstance()` returns `null` in Vapor components
- `@vue:xxx` per-element lifecycle events
- `v-memo`
- Component template refs do not expose properties such as `$el`, `$props`, `$attrs`, `$slots`, and `$refs`

## Important Usage Considerations

### Event Delegation and `stopPropagation()`

Vapor delegates eligible events to `document`. Each element stores its own handler, and a single document listener walks the event path and invokes matching handlers.

If any ancestor calls `stopPropagation()`, the event never reaches `document`, and the delegated handler will not run.

The following forms bypass delegation and attach the listener directly to the element:

```vue
<button @[event]="onClick" />
<button v-bind="{ onClick }" />
<button v-on="{ click: onClick }" />
```

### `slots.default()` Is Not a Safe Dry Run

In Vapor, `slots.default()` is not a side-effect-free inspection API. Calling it executes the slot's rendering logic, which may create Blocks and DOM nodes, register reactive effects, and claim existing SSR DOM during hydration.

Do not call a slot to inspect its output before deciding what else to render:

```vue
<script setup vapor>
import { useSlots } from 'vue'

const slots = useSlots()
const content = slots.default?.()
const showFallback = !content
</script>

<template>
  <div v-if="showFallback">Fallback</div>
</template>
```

Instead, leave slot rendering to the template:

```vue
<template>
  <slot />
</template>
```

### Custom Directives Use a Different Interface

Custom directives in Vapor also have a different interface:

```ts
type VaporDirective = (
  node: Element | VaporComponentInstance,
  value?: () => any,
  argument?: string,
  modifiers?: DirectiveModifiers,
) => (() => void) | void
```

`value` is a reactive getter that returns the binding value. Reactive effects can be set up using `watchEffect()` and are automatically released when the component unmounts. A directive may also return a cleanup function:

```ts
const MyDirective = (el, source) => {
  watchEffect(() => {
    el.textContent = source()
  })
  return () => console.log('cleanup')
}
```

## Behavior Consistency

Vapor Mode attempts to match VDOM Mode behavior as much as possible, but minor inconsistencies may still exist in edge cases because the two rendering modes are fundamentally different. In general, a minor inconsistency is not considered a breaking change unless the behavior has previously been documented.


# [3.6.0-beta.17](https://github.com/vuejs/core/compare/v3.6.0-beta.16...v3.6.0-beta.17) (2026-06-24)


### Bug Fixes

* **compiler-vapor:** avoid non-stable slots for stable root siblings ([cc2d0c9](https://github.com/vuejs/core/commit/cc2d0c9ca47fa3b3a3895529ab0f0b6291cd5439))
* **compiler-vapor:** avoid slot-root tracking for slot outlets ([de347ac](https://github.com/vuejs/core/commit/de347ac752a16664506b95d9a7057e1db16e0529))
* **compiler-vapor:** avoid unsafe repeated expression replacements ([72988d0](https://github.com/vuejs/core/commit/72988d05539e878bdfcfb9501e1313299ddcb7fd))
* **compiler-vapor:** keep stable slot roots on fast path ([3a9a0ee](https://github.com/vuejs/core/commit/3a9a0ee7eae64290131d0562586b199f92d5e147))
* **compiler-vapor:** track forwarded slot fallback validity ([d5b4c53](https://github.com/vuejs/core/commit/d5b4c53529c09b2d4b7f200872e8660fc82ac207))
* **runtime-vapor:** align slot validity for component roots ([b46322a](https://github.com/vuejs/core/commit/b46322a6082578199a4da2b132f3f5dbf9fe936d))
* **runtime-vapor:** hydrate dynamic native element slots correctly ([#14972](https://github.com/vuejs/core/issues/14972)) ([cf5eefa](https://github.com/vuejs/core/commit/cf5eefa06be8ffdedb24652c3c4df5ae14eed9a6))
* **runtime-vapor:** pair vdom interop update hooks ([bcaa753](https://github.com/vuejs/core/commit/bcaa753efe8435d1a40e543604d42c23209fc1ef))
* **runtime-vapor:** pause tracking when invoking function refs ([#14986](https://github.com/vuejs/core/issues/14986)) ([90bd305](https://github.com/vuejs/core/commit/90bd305f6dc68c7e406b228e20563e451d24c87d))
* **runtime-vapor:** preserve render effect creation order when updating ([#14984](https://github.com/vuejs/core/issues/14984)) ([3f22cc9](https://github.com/vuejs/core/commit/3f22cc9bfaeab880fcac6b4429f4af913096093d))
* **runtime-vapor:** sync interop slot owner root after child updates ([975dd4d](https://github.com/vuejs/core/commit/975dd4d2247f7264e57fb6152427d5ba66dfb3c6))


### Performance Improvements

* **compiler-vapor:** avoid redundant text run slicing ([dd54ec1](https://github.com/vuejs/core/commit/dd54ec1de0cabf71276628d031f59d538700b058))
* **compiler-vapor:** cache child context analysis ([ab1dfd5](https://github.com/vuejs/core/commit/ab1dfd58a569cd29acfa59fa9377c3a0878f8ac4))
* **runtime-vapor:** avoid redundant slot content validity checks ([7f47f1e](https://github.com/vuejs/core/commit/7f47f1eb30e03862978844256f13388411d24462))

# [3.6.0-beta.16](https://github.com/vuejs/core/compare/v3.6.0-beta.15...v3.6.0-beta.16) (2026-06-17)


### Bug Fixes

* **compiler-vapor:** handle setup-let inline assignment ([0bf86ef](https://github.com/vuejs/core/commit/0bf86ef6f38ab048b9b88c1dfe85de5233c496bb))
* **compiler-vapor:** ignore v-html children before text transforms ([224e672](https://github.com/vuejs/core/commit/224e672c88219c30d731099377e95fe0223b0857))
* **compiler-vapor:** keep unsafe attr names out of templates ([780c4ff](https://github.com/vuejs/core/commit/780c4ff42edefdd329e3140b27ec4a41f187bf53))
* **compiler-vapor:** normalize dynamic modifier arg keys ([d80423d](https://github.com/vuejs/core/commit/d80423ddfd9eb6b84650126a4703d8f6040ce3e6))
* **compiler-vapor:** quote native v-model modifier keys ([898ce5b](https://github.com/vuejs/core/commit/898ce5b648adc01c071b555acf63da401e0ca8b0))
* **compiler-vapor:** quote static v-model modifier keys ([eb25a7f](https://github.com/vuejs/core/commit/eb25a7f010dfed5ee679141939f6ea12fa4cd49b))
* **compiler-vapor:** report slot v-else without adjacent v-if ([1eaacfa](https://github.com/vuejs/core/commit/1eaacfa1e10a23bd002bf4bd2ba3c0efbb2409c9))
* **compiler-vapor:** return empty blocks for empty output ([2c73a96](https://github.com/vuejs/core/commit/2c73a96e41755293bdf68f51ac5abdc4b9991ca6))
* **runtime-vapor:** apply dynamic props on mismatch-recreated nodes ([a36f43b](https://github.com/vuejs/core/commit/a36f43bab8536deba75662de30883d1dfd7659e1))
* **runtime-vapor:** avoid re-cloning static template cache on repeated hydration adoptions ([2d7464c](https://github.com/vuejs/core/commit/2d7464c625661dd8903ea5f3b1cf11110fabe4d2))
* **runtime-vapor:** bucket transition-group leave by type ([207dce4](https://github.com/vuejs/core/commit/207dce494561ac86664d39fe5c130ae9567e452c))
* **runtime-vapor:** compare raw keys before transition early removal ([5689b88](https://github.com/vuejs/core/commit/5689b88eceb1aa9aea5b286191acd9d0c64c4f1b))
* **runtime-vapor:** correct fragment start hydration mismatch warning ([4eb5dca](https://github.com/vuejs/core/commit/4eb5dca191b0168890051aad4582bc3d0c92ac51))
* **runtime-vapor:** correct tag mismatch detection in hydration ([3daf8f5](https://github.com/vuejs/core/commit/3daf8f5a3648414cf7f1959b596b91b1066daaaf))
* **runtime-vapor:** fall back to full mount for empty ssr containers ([baa7c59](https://github.com/vuejs/core/commit/baa7c59faf319a819ea6a0ac58a70093dd923e72))
* **runtime-vapor:** hydrate static text mismatches ([58aeb40](https://github.com/vuejs/core/commit/58aeb40323b2f223d68eb26b6273b9dac1e8452a))
* **runtime-vapor:** hydrate v-if empty branches with static templates ([0c92f54](https://github.com/vuejs/core/commit/0c92f54befd4cbe228d7ad426dd33b59d709ca49))
* **runtime-vapor:** keep out-in branch key in sync when leave defers render ([370de63](https://github.com/vuejs/core/commit/370de6391d4d1b2933e9491d86bb61c163bb05d6))
* **runtime-vapor:** no-op mount for missing selector ([05bf22a](https://github.com/vuejs/core/commit/05bf22aeeb97030ce8d635014dfaf3aeb0773638))
* **runtime-vapor:** parse dynamic v-bind event options like vdom ([5100a6e](https://github.com/vuejs/core/commit/5100a6ec7e86ebd2dc6b8fa6a1aefe4a782ab497))
* **runtime-vapor:** re-resolve transition hooks on prop change ([fda5bc4](https://github.com/vuejs/core/commit/fda5bc47f4e9d0ae0c54df07d089792b2c2f229b))
* **runtime-vapor:** share leaving cache for unkeyed transition child ([254a9c0](https://github.com/vuejs/core/commit/254a9c0ba3ba71ea70ea08d1bfdc63c48d71bc07))
* **runtime-vapor:** skip nullish dynamic emit sources ([ffd671c](https://github.com/vuejs/core/commit/ffd671c8336032f100da82f7c4fcc134df70bc5f))
* **runtime-vapor:** stop persisted leaking to non-v-show roots ([a816c9e](https://github.com/vuejs/core/commit/a816c9e6f7bb58558fa2025052e6652704b74ec2))
* **runtime-vapor:** stringify symbol attribute values ([a63b165](https://github.com/vuejs/core/commit/a63b16575c55c708b981f1f97ce878c7a06353e6))
* **runtime-vapor:** treat nullish dynamic props as empty ([f53da05](https://github.com/vuejs/core/commit/f53da05b233683cfc001a87b0dc0f0758f2782a2))
* **runtime-vapor:** unmount apps without dev instance state ([52fda7c](https://github.com/vuejs/core/commit/52fda7c93d959769dd79487114c0f6ba8b3d2d8f))


### Performance Improvements

* **vapor:** skip SlotFragment for stable slot fallback ([#14969](https://github.com/vuejs/core/issues/14969)) ([27b0482](https://github.com/vuejs/core/commit/27b048287eaeee9f6d470ede87be3146f5209b03))

# [3.6.0-beta.15](https://github.com/vuejs/core/compare/v3.6.0-beta.14...v3.6.0-beta.15) (2026-06-11)


### Bug Fixes

* **compiler-vapor:** align click modifier normalization with vdom ([eaefa71](https://github.com/vuejs/core/commit/eaefa718ba64be052633491fa634de57798d7bf1))
* **compiler-vapor:** align transition v-if comment handling with vdom ([e337121](https://github.com/vuejs/core/commit/e3371219ecfd9b5edf4a02f582b82cff67162f20))
* **runtime-vapor:** align invalid teleport target handling with vdom ([e3667e2](https://github.com/vuejs/core/commit/e3667e224e05466143674e2a7418d559f844bba0))
* **runtime-vapor:** align transition group key inheritance with vdom ([954b045](https://github.com/vuejs/core/commit/954b045ffeea6640c713e9a50483083e46aad92d))
* **runtime-vapor:** align v-show appear timing with vdom ([bfab54f](https://github.com/vuejs/core/commit/bfab54f6c67686ff2f66088aec1e53c476191e1c))
* **runtime-vapor:** clear old keyed direct template refs ([368f33d](https://github.com/vuejs/core/commit/368f33dd9ad69ac549a1fc3385ae207dff1ec0cd))
* **runtime-vapor:** guard interop vnode access ([1997b68](https://github.com/vuejs/core/commit/1997b68bf34380c75b7d33d3abff2b2a4bf047de))
* **runtime-vapor:** keep inherited transition keys stable ([78477e9](https://github.com/vuejs/core/commit/78477e96453ba1cd696c74765ceca5216b309222))
* **runtime-vapor:** preserve disabled teleport target order ([741be6e](https://github.com/vuejs/core/commit/741be6eae81cc54268c860e871cef6795378178f))
* **runtime-vapor:** preserve unique transition keys for multi-root v-for items ([38f8acb](https://github.com/vuejs/core/commit/38f8acbc428a8810e82c19c416bb20f04ffcdbcc))
* **runtime-vapor:** preserve v-show fragment method arguments ([de6f340](https://github.com/vuejs/core/commit/de6f3404755b958ff34302e43fa4665eec20fb1e))
* **runtime-vapor:** restore transition group hooks after skipped move ([e229551](https://github.com/vuejs/core/commit/e229551e1114abe49990cacde42addcbfce2cb9a))
* **runtime-vapor:** skip disabled delegated direct handlers ([#14948](https://github.com/vuejs/core/issues/14948)) ([0135bdb](https://github.com/vuejs/core/commit/0135bdb6aea28b0aacffb42eb48d3869c14f02f6))
* **runtime-vapor:** track teleport mount location explicitly ([27c66f6](https://github.com/vuejs/core/commit/27c66f63d01e3e5d524c1f4f06d36829c8b7fa29))
* **runtime-vapor:** update teleport css vars by mount location ([6b5d69f](https://github.com/vuejs/core/commit/6b5d69f9167e78b9383c84940a4f9c298500d76d))


### Features

* **compiler-vapor:** support disabling event delegation ([#14924](https://github.com/vuejs/core/issues/14924)) ([3d6f02f](https://github.com/vuejs/core/commit/3d6f02faba34af1c72457e26bc3f7076f870be08))


### Performance Improvements

* **runtime-vapor:** avoid moving teleport target children on reorder ([9a07fe2](https://github.com/vuejs/core/commit/9a07fe26a648b0ae24c6a773e26bfd96f257a5fa))
* **runtime-vapor:** avoid retaining fragment classes in app-only bundles ([fbeec00](https://github.com/vuejs/core/commit/fbeec00ffa16430da17b2304710a8e0aba523e00))
* **runtime-vapor:** reuse teleport raw props proxy ([bd08cdb](https://github.com/vuejs/core/commit/bd08cdb0fc88add51fb033358d84de4e0f173613))

# [3.6.0-beta.14](https://github.com/vuejs/core/compare/v3.6.0-beta.13...v3.6.0-beta.14) (2026-06-05)


### Bug Fixes

* **custom-element:** avoid retaining custom element hooks on shared definitions ([cb1f10b](https://github.com/vuejs/core/commit/cb1f10b5e6f5049e76b51702f9bdc4fcb94d808d))
* **hmr:** align child component HMR reload with parent rerender ([e251b37](https://github.com/vuejs/core/commit/e251b379c12afd015f9a311b3744ccaf35906384))
* **hmr:** dedupe HMR parent reloads ([9a7c040](https://github.com/vuejs/core/commit/9a7c040dca1638bbfd4b93a8fd09acfe6792a7bf))
* **runtime-vapor:** align error component creation in async wrapper ([c8f5fd7](https://github.com/vuejs/core/commit/c8f5fd7eea59f8f83e9f20a994a76f28c07ed473))
* **runtime-vapor:** avoid fallthrough attrs in multi-root dynamic branches ([#14906](https://github.com/vuejs/core/issues/14906)) ([f247167](https://github.com/vuejs/core/commit/f247167c201de75b85b0ba59d87fae58ad56e416))
* **runtime-vapor:** avoid fast remove for component v-for ([8f6b772](https://github.com/vuejs/core/commit/8f6b772a9e2c541fc9d70ed245825ce33e95a917))
* **runtime-vapor:** avoid mutating shared interop bridge ([30b2b99](https://github.com/vuejs/core/commit/30b2b998fdfa11d92f629f630edf6abffe6b4ce3))
* **runtime-vapor:** pass props and slots to loadingComponent ([6385534](https://github.com/vuejs/core/commit/6385534815eff4dc7929a6f6198e5b4d0619047e))
* **runtime-vapor:** preserve fallthrough attrs on nested dynamic fragments ([#14904](https://github.com/vuejs/core/issues/14904)) ([58e6d0b](https://github.com/vuejs/core/commit/58e6d0b05c3f4c311e7f1e2452c5df3e275a67ab))
* **runtime-vapor:** preserve scope id on dynamic root updates ([#14892](https://github.com/vuejs/core/issues/14892)) ([5c8103d](https://github.com/vuejs/core/commit/5c8103db49027a47cfd94c81542fab1798210c30))
* **runtime-vapor:** preserve setup effects during hmr rerender ([e8fc5d4](https://github.com/vuejs/core/commit/e8fc5d4d936c1f9e344e1e0e00475cf0e0f5df00))
* **runtime-vapor:** preserve v-once raw prop getter shape ([#14907](https://github.com/vuejs/core/issues/14907)) ([db712e2](https://github.com/vuejs/core/commit/db712e2fc147cc58cc9018226355f33e9e89b133))
* **runtime-vapor:** render invalid v-for number ranges as empty ([f9ca837](https://github.com/vuejs/core/commit/f9ca837c74ba86b8eccffe6040c8479e88310fc2))
* **runtime-vapor:** restore hmr context on errors ([cd1a226](https://github.com/vuejs/core/commit/cd1a226b52cf6bafcd0c3a98c561479debed8b55))
* **runtime-vapor:** skip v-for updated hooks on initial mount ([9691bc5](https://github.com/vuejs/core/commit/9691bc5a8d772ef02ce0096c9254283757b35ce2))
* **runtime-vapor:** update app instance on root hmr reload ([5179a96](https://github.com/vuejs/core/commit/5179a96bc476aae1ffce5fbd4e5c8c9add2b4798))
* **runtime-vapor:** update custom element children from reactive props ([a6a3181](https://github.com/vuejs/core/commit/a6a3181c1ef497c128ad2bb3f80c6ef3c19efe20))
* **runtime-vapor:** update v-for object aliases when reusing blocks ([172a954](https://github.com/vuejs/core/commit/172a954c021f132417c256c9b17452b805f1ab50))
* **scheduler:** reset job queue length after flush ([#14905](https://github.com/vuejs/core/issues/14905)) ([6b2bf08](https://github.com/vuejs/core/commit/6b2bf08ea67f3d98f6ff061b8334ebb8514a72af)), closes [#14903](https://github.com/vuejs/core/issues/14903)
* **transition:** avoid move transition for hidden v-show group children ([#14896](https://github.com/vuejs/core/issues/14896)) ([2479652](https://github.com/vuejs/core/commit/247965241bd96a4ab0d1f9ddc1d0a66cb0517683))
* **vapor:** expose async component alias for SSR runtime ([9f6a215](https://github.com/vuejs/core/commit/9f6a215b8aabccc72036cbe65905cc5ed58776d3))
* **vFor:** avoid eager evaluation of destructure defaults ([42444be](https://github.com/vuejs/core/commit/42444be6b6aa95e59907cb49b9fd96993df90076))


### Performance Improvements

* **runtime-vapor:** cache normalized interop slot wrappers ([3ad548e](https://github.com/vuejs/core/commit/3ad548e0d8b174e2af66655a704c9474e62fbcb5))

# [3.6.0-beta.13](https://github.com/vuejs/core/compare/v3.6.0-beta.12...v3.6.0-beta.13) (2026-05-28)


### Bug Fixes

* **compiler-vapor:** avoid mutating cached expressions ([#14846](https://github.com/vuejs/core/issues/14846)) ([d2bb085](https://github.com/vuejs/core/commit/d2bb08592742f87eb97bc3d6416d158f23776afa))
* **compiler-vapor:** emit dynamic component handlers directly ([#14826](https://github.com/vuejs/core/issues/14826)) ([8701335](https://github.com/vuejs/core/commit/87013357e29c9a95f71f2b997736e01e2efabe1c))
* **compiler-vapor:** hoist asset components used in slots ([#14850](https://github.com/vuejs/core/issues/14850)) ([16304cf](https://github.com/vuejs/core/commit/16304cf6ff3be8995271a490629e43733a600dda))
* **runtime-vapor:** animate vapor component moves in TransitionGroup ([cb584e8](https://github.com/vuejs/core/commit/cb584e8f9934d38bb2ba4782dee0ba258874dab7))
* **runtime-vapor:** animate vdom component moves in vapor TransitionGroup ([8142269](https://github.com/vuejs/core/commit/81422697a8756a12db1fbfaf1e56b38bd692a5d1))
* **runtime-vapor:** apply interop scope ids to vapor roots ([#14863](https://github.com/vuejs/core/issues/14863)) ([7d263a5](https://github.com/vuejs/core/commit/7d263a5614cce09b4bc6894368a0dffce8bbbb85))
* **runtime-vapor:** apply transition hooks to slot fallbacks ([#14853](https://github.com/vuejs/core/issues/14853)) ([a42a8a2](https://github.com/vuejs/core/commit/a42a8a2c4df360e7206b569aba4c8294e9aee661)), closes [#14851](https://github.com/vuejs/core/issues/14851)
* **runtime-vapor:** avoid preserving stale element mismatch content ([#14834](https://github.com/vuejs/core/issues/14834)) ([e2af000](https://github.com/vuejs/core/commit/e2af00015da50f68bc73eb09329bfa7c7ef03aa4))
* **runtime-vapor:** defer TransitionGroup moves until child updates flush ([711213f](https://github.com/vuejs/core/commit/711213f7e55fae168fac4ae675af1d661d3781c3))
* **runtime-vapor:** delegate async root slot wrappers to TransitionGroup ([4c98166](https://github.com/vuejs/core/commit/4c98166ef208c9f10ba8a5714ce158216faa7ca5))
* **runtime-vapor:** preserve namespace during hydration recovery ([#14837](https://github.com/vuejs/core/issues/14837)) ([01e3fe0](https://github.com/vuejs/core/commit/01e3fe03645743a6fd959bcff8bfd50f89f10a8a))
* **runtime-vapor:** preserve v-for item keys in transition group ([#14888](https://github.com/vuejs/core/issues/14888)) ([34901a5](https://github.com/vuejs/core/commit/34901a5e312963ef824a77574805418eeb4e07cd))
* **runtime-vapor:** preserve v-once semantics for slot fallback children ([24831dd](https://github.com/vuejs/core/commit/24831ddd308dba96207ec8a2784a2276059234b8))
* **runtime-vapor:** preserve v-once slot prop snapshots ([c4d566b](https://github.com/vuejs/core/commit/c4d566b768a1c25aead9502df097c82da0f20fa3))
* **runtime-vapor:** respect allowed prop mismatches during hydration ([#14833](https://github.com/vuejs/core/issues/14833)) ([608b71e](https://github.com/vuejs/core/commit/608b71ec71aca9ce752fb397eebfc1db935421ae))
* **runtime-vapor:** respect v-once in vdom slot interop ([35b68ca](https://github.com/vuejs/core/commit/35b68cac2bb3621229af2e7d719b52c87f52fad7))
* **runtime-vapor:** skip teleport ranges for logical hydration siblings ([#14832](https://github.com/vuejs/core/issues/14832)) ([ec58870](https://github.com/vuejs/core/commit/ec58870be4c29ec82636f740ff663dc5cfa0307e))
* **runtime-vapor:** snapshot v-once slot inputs ([abbb1b8](https://github.com/vuejs/core/commit/abbb1b8d6f474ae638f71eb78eaa6edb43e86f81))
* **runtime-vapor:** track root slot updates in TransitionGroup ([f23b0b5](https://github.com/vuejs/core/commit/f23b0b5b0c234a6ccc680b1f7d2e36b60813828f))
* **runtime-vapor:** validate static hydration targets in dev ([#14835](https://github.com/vuejs/core/issues/14835)) ([2c5e940](https://github.com/vuejs/core/commit/2c5e940a417ae42ea3e9fdb93517023beab775e4))


### Features

* **compiler-vapor:** fold constant native bindings into templates ([#14840](https://github.com/vuejs/core/issues/14840)) ([12a5c77](https://github.com/vuejs/core/commit/12a5c7733996e1a5dde647515ecfbbb80431065e))


### Performance Improvements

* **compiler-vapor:** emit v-model modifiers as direct values ([#14843](https://github.com/vuejs/core/issues/14843)) ([6578719](https://github.com/vuejs/core/commit/6578719950219bd2045cb80e959737baa7494dba))
* **compiler-vapor:** expand object literal v-bind and v-on ([#14884](https://github.com/vuejs/core/issues/14884)) ([5ed3716](https://github.com/vuejs/core/commit/5ed3716fb4b6f5b8d24c9fa47044a3950a3cf787))
* **compiler-vapor:** inline single-use DOM lookup placeholders ([#14849](https://github.com/vuejs/core/issues/14849)) ([bff7f9c](https://github.com/vuejs/core/commit/bff7f9cac089378e2e02330b51e8d158a9a7e070))
* **compiler-vapor:** inline static component literal props ([#14838](https://github.com/vuejs/core/issues/14838)) ([260b2e9](https://github.com/vuejs/core/commit/260b2e9d279eca39377d1d95a55c51e29e65b4f5))
* **compiler-vapor:** omit redundant nthChild logical index ([#14848](https://github.com/vuejs/core/issues/14848)) ([6ef0f10](https://github.com/vuejs/core/commit/6ef0f108e5cac62db4fb902a245b2f434b3b184d))
* **compiler-vapor:** use onBinding helper for reactive events ([#14854](https://github.com/vuejs/core/issues/14854)) ([430cef3](https://github.com/vuejs/core/commit/430cef31f1f232876b4327d96c13a4951be85566))
* **runtime-vapor:** avoid duplicate TransitionGroup props resolution ([daa152c](https://github.com/vuejs/core/commit/daa152cef6d63e24dc6b6521cc7e63c789b8647d))
* **runtime-vapor:** fast path matching fragment render contexts ([3f32478](https://github.com/vuejs/core/commit/3f3247857aa6872e89c34fd964eef2d2528efb9b))
* **runtime-vapor:** only create lifecycle update jobs when needed ([#14824](https://github.com/vuejs/core/issues/14824)) ([0efdb81](https://github.com/vuejs/core/commit/0efdb819b45391ccf5720afdd0482769cd1bcf99))
* **runtime-vapor:** reduce v-if branch scope overhead ([0aa49b3](https://github.com/vuejs/core/commit/0aa49b39f74c5ae8162235de17b503ff31b80408))
* **runtime-vapor:** specialize v-for block operations ([#14825](https://github.com/vuejs/core/issues/14825)) ([b3d35ca](https://github.com/vuejs/core/commit/b3d35caa95d15a8d5bb9f757976a5436cf11624f))
* **runtime-vapor:** use numeric keys for createIf branches ([#14827](https://github.com/vuejs/core/issues/14827)) ([74dcb94](https://github.com/vuejs/core/commit/74dcb94ba3627a85cccd6759019b22c6e85700a6))
* **vapor:** allow direct values in dynamic prop sources ([#14842](https://github.com/vuejs/core/issues/14842)) ([5285a45](https://github.com/vuejs/core/commit/5285a454ae05e5f0027876afd55cefaa0d4438f8))
* **vapor:** encode template options as flags ([#14839](https://github.com/vuejs/core/issues/14839)) ([4c7bd74](https://github.com/vuejs/core/commit/4c7bd74938f8dd97e97634fd1b0ccebb9b968e58))
* **vapor:** lower single-use asset component resolves ([#14847](https://github.com/vuejs/core/issues/14847)) ([b2db8e5](https://github.com/vuejs/core/commit/b2db8e5080f92cd0014f00687b1432acbdbf838a))
* **vapor:** move event invoker wrapping into runtime helpers ([#14856](https://github.com/vuejs/core/issues/14856)) ([daf1f74](https://github.com/vuejs/core/commit/daf1f74f1bde95e16b87e8b0a88b4e0fb5bc67fc))
* **vapor:** reduce template ref codegen size ([#14868](https://github.com/vuejs/core/issues/14868)) ([6bb7d3d](https://github.com/vuejs/core/commit/6bb7d3d6a152d203d66c0ad49c1627b463620124))

# [3.6.0-beta.12](https://github.com/vuejs/core/compare/v3.6.0-beta.11...v3.6.0-beta.12) (2026-05-15)


### Bug Fixes

* **compiler-vapor:** align module field with browser esm build ([3212075](https://github.com/vuejs/core/commit/3212075f2b77612409e1cca969c18b4aae6598a0))
* **compiler-vapor:** bind dynamic slot sources to owner ([6b1d317](https://github.com/vuejs/core/commit/6b1d3175eda535a0bc6df94e790d5900fae4417b))
* **compiler-vapor:** preserve close tags across template abbreviation ([7660797](https://github.com/vuejs/core/commit/7660797f206e140b476920f697d9e22949aecedc))
* **compiler-vapor:** preserve v-for selector source offsets ([#14816](https://github.com/vuejs/core/issues/14816)) ([211caf8](https://github.com/vuejs/core/commit/211caf8f926c3d16c33ba652d2df5beb3237535b))
* **compiler-vapor:** track close tags during template abbreviation ([778614f](https://github.com/vuejs/core/commit/778614fd855d67983f087e1545179c798d8d1854))
* **runtime-vapor:** avoid hydrating vapor slots during vdom collection ([#14793](https://github.com/vuejs/core/issues/14793)) ([1de6fc4](https://github.com/vuejs/core/commit/1de6fc418a1608cba46630a7ab186be0e1259821))
* **runtime-vapor:** avoid retaining vdom interop from emits ([50d4d63](https://github.com/vuejs/core/commit/50d4d63a120ba64ecea8e780a2f7fc42a3d41b54))
* **runtime-vapor:** coalesce v-for selector source updates ([#14817](https://github.com/vuejs/core/issues/14817)) ([2d8a0ce](https://github.com/vuejs/core/commit/2d8a0ce8d283ec1685b21f9e6beb0b4c3a1f2143))
* **runtime-vapor:** normalize and expose VDOM slots in interop ([4466b94](https://github.com/vuejs/core/commit/4466b94438191038e9a74b39b33ead9df73d2ce3))
* **runtime-vapor:** preserve anchors for deferred fragment hydration ([#14822](https://github.com/vuejs/core/issues/14822)) ([94767aa](https://github.com/vuejs/core/commit/94767aa482667405c0a0d4224278306e1f496dc6))
* **runtime-vapor:** restore component context after setup errors ([e9866b9](https://github.com/vuejs/core/commit/e9866b96feae21f574c0574119048e34cb7d0751))
* **runtime-vapor:** restore fallthrough prop state after errors ([e0c38e8](https://github.com/vuejs/core/commit/e0c38e86dbcf3ad20a9efacba98776bb9dff8d76))
* **runtime-vapor:** restore render effect state after errors ([42bfc54](https://github.com/vuejs/core/commit/42bfc546ea9ba497d1713be6da22d990643043fb))
* **server-renderer:** render unresolved tag fallback as element ([#14794](https://github.com/vuejs/core/issues/14794)) ([d9e0a5c](https://github.com/vuejs/core/commit/d9e0a5c79a04df1fc52107013e393e5385803590))


### Performance Improvements

* **runtime-vapor:** detach v-for item scopes ([#14811](https://github.com/vuejs/core/issues/14811)) ([4e77400](https://github.com/vuejs/core/commit/4e774009757859b064c2137edc2f293ddaa378ee))
* **vapor:** add fast path for static class names ([#14803](https://github.com/vuejs/core/issues/14803)) ([1292bc4](https://github.com/vuejs/core/commit/1292bc491bd87c62a795475f83ad1839dccd5a0f))

# [3.6.0-beta.11](https://github.com/vuejs/core/compare/v3.6.0-beta.10...v3.6.0-beta.11) (2026-05-07)


### Bug Fixes

* **compiler-sfc:** preserve vapor render args for template-only components ([#14722](https://github.com/vuejs/core/issues/14722)) ([eef81d3](https://github.com/vuejs/core/commit/eef81d3e852b5f5c9ccd8bc2c48a180b76fa715b))
* **compiler-vapor:** normalize vue vnode hook listeners ([c666f76](https://github.com/vuejs/core/commit/c666f766526ea8841c286470d27d3141155476d5))
* **compiler-vapor:** preserve useId evaluation order before dynamic boundaries ([#14782](https://github.com/vuejs/core/issues/14782)) ([1c7865d](https://github.com/vuejs/core/commit/1c7865d2c40a434205e114547a5fea767036b46d)), closes [#14781](https://github.com/vuejs/core/issues/14781)
* **compiler-vapor:** resolve Suspense as built-in component ([c9fa193](https://github.com/vuejs/core/commit/c9fa193925daa156123b7226b51d92e6ff1ff10b))
* **compiler-vapor:** use createElement path for plain template ([#14744](https://github.com/vuejs/core/issues/14744)) ([19a870d](https://github.com/vuejs/core/commit/19a870d0f8607ae8598ac4fb0b268cee1ba73f6e))
* **custom-element:** keep nested fallback blocks live in shadowRoot false custom elements ([324aacc](https://github.com/vuejs/core/commit/324aacc2b7b5b2317b8c0a27b73a8024317a9db3))
* **runtime-core:** cleanup stopped async setup scopes ([79d5f93](https://github.com/vuejs/core/commit/79d5f930606afb75f53d284f8b5e2e0897d1c06f))
* **runtime-vapor:** avoid duplicate parent boundary dirtying in vdom slots ([c1df71d](https://github.com/vuejs/core/commit/c1df71d43704ff75df64c0d1ceaf5aaa83351fca))
* **runtime-vapor:** avoid duplicate vdom slot fallback evaluation ([9043d67](https://github.com/vuejs/core/commit/9043d67ded6c0dca1215e97a4d6c0fc0c9303227))
* **runtime-vapor:** avoid duplicate VDOM unmount in interop teardown ([cb877ff](https://github.com/vuejs/core/commit/cb877ffd8cd43b93af15e7a492f4a2be206bbff1))
* **runtime-vapor:** avoid leaking wrapper keys into keep-alive cache ([5920e77](https://github.com/vuejs/core/commit/5920e7716f628662235b7d0b430dadc3ddc20b35))
* **runtime-vapor:** cache hydrated static template snapshots ([da0aebb](https://github.com/vuejs/core/commit/da0aebb1548561345787a11b9948501353978246))
* **runtime-vapor:** clean up KeepAlive teleport vapor child unmounts in vdom fragments ([#14743](https://github.com/vuejs/core/issues/14743)) ([05426e0](https://github.com/vuejs/core/commit/05426e0fca4ef8a519228a9d7212f1daae1c3883))
* **runtime-vapor:** clean up teleported keepalive slot content in vdom fragments ([#14726](https://github.com/vuejs/core/issues/14726)) ([ad31f26](https://github.com/vuejs/core/commit/ad31f26bb14923c954e73d36fe2e8f4c31b409f8))
* **runtime-vapor:** clean up thrown slot fallback scopes ([ff195ed](https://github.com/vuejs/core/commit/ff195edc42e80fd085dc7affe8e9cd550fce689e))
* **runtime-vapor:** exclude declared emit listeners from attrs ([#14753](https://github.com/vuejs/core/issues/14753)) ([2668703](https://github.com/vuejs/core/commit/266870357e097cbffaab8b3ef0064db754716eb6))
* **runtime-vapor:** fix teleport unmount through vdom interop ([#14720](https://github.com/vuejs/core/issues/14720)) ([65379bd](https://github.com/vuejs/core/commit/65379bd6dca6e8def0dcacb0c2890cc76cecb45f))
* **runtime-vapor:** flatten nested custom element slot replacements ([e972bcc](https://github.com/vuejs/core/commit/e972bcc4bd554af5748e9b8e8e53f8760ebd8d46))
* **runtime-vapor:** guard deferred slot fallback hydration anchor insert ([da4578c](https://github.com/vuejs/core/commit/da4578cb1f6faa493921781434e0cf307f9c2494))
* **runtime-vapor:** guard VaporSlot when vnode.vs is undefined ([#14779](https://github.com/vuejs/core/issues/14779)) ([7167cf9](https://github.com/vuejs/core/commit/7167cf9f84b0fe826366806fbb97ef440c2b44c7))
* **runtime-vapor:** handle empty v-if hydration mismatch ([0506076](https://github.com/vuejs/core/commit/0506076c5a6c6096a286c6177d4204d873d4333f))
* **runtime-vapor:** hydrate forwarded empty interop slot fragments in place ([5cc1732](https://github.com/vuejs/core/commit/5cc173220528fedbcd0cf6b84df13739763c6a49))
* **runtime-vapor:** hydrate transition-group tag v-for anchors ([6d9edf3](https://github.com/vuejs/core/commit/6d9edf3428b2bdeca8580bffc6c1d5619cde641a))
* **runtime-vapor:** hydrate v-for in transition-group ([d3a584d](https://github.com/vuejs/core/commit/d3a584dfabfb13e280bd44627c3e37f4e3270817))
* **runtime-vapor:** isolate hydrating slot fallback state ([fbba1ab](https://github.com/vuejs/core/commit/fbba1abe9e28ee7334f0cccac0e30e81c2147a58))
* **runtime-vapor:** keep transition-group v-for anchor in container ([3001973](https://github.com/vuejs/core/commit/3001973a886dc11d1c2961debb89198fff45d33a))
* **runtime-vapor:** narrow empty slot if hydration anchor reuse ([#14754](https://github.com/vuejs/core/issues/14754)) ([7258c17](https://github.com/vuejs/core/commit/7258c1727d347c6ae5293224fd9853bd03eebddd))
* **runtime-vapor:** pass render args to template-only components ([#14721](https://github.com/vuejs/core/issues/14721)) ([67114e6](https://github.com/vuejs/core/commit/67114e647cf44e1a47f3c724063bbbcd0d392e29))
* **runtime-vapor:** preserve fallback carrier order with fragment anchors ([4a6e016](https://github.com/vuejs/core/commit/4a6e016c3772853856e31c7013adfbe5237cb1d2))
* **runtime-vapor:** preserve hydrated VDOM slot fragment anchors ([96542c2](https://github.com/vuejs/core/commit/96542c2ece325d37cb5aba3c634cc4cf62475107))
* **runtime-vapor:** preserve hydration cursor for nested insertions ([ba99877](https://github.com/vuejs/core/commit/ba998777f6c44e42aad2b6d48ccbd5d128758ddf))
* **runtime-vapor:** preserve render context in dev render ([#14719](https://github.com/vuejs/core/issues/14719)) ([c8473a4](https://github.com/vuejs/core/commit/c8473a49566581af65bb7c234ee17fc8cb1a9eb9))
* **runtime-vapor:** preserve siblings after empty slot hydration ([#14784](https://github.com/vuejs/core/issues/14784)) ([fb97d04](https://github.com/vuejs/core/commit/fb97d045d7eb4d74b241d7a84efa387900dae68f))
* **runtime-vapor:** preserve teleport child scope for directive cleanup ([#14776](https://github.com/vuejs/core/issues/14776)) ([ab19c52](https://github.com/vuejs/core/commit/ab19c520bb327d4a7f42fe0d22a7073a6b85b2d9)), closes [#14773](https://github.com/vuejs/core/issues/14773)
* **runtime-vapor:** prioritize pending slot fragment validity ([0f3ab71](https://github.com/vuejs/core/commit/0f3ab714cd4f189f825ff5ed0c8995c6ce1b7c1a))
* **runtime-vapor:** properly unmount interop VDOM components ([c75d471](https://github.com/vuejs/core/commit/c75d471bf671114d34df963711ed3ecd92a074ad))
* **runtime-vapor:** re-sync whole slot fallback carrier block ([9c7505c](https://github.com/vuejs/core/commit/9c7505cb393d29fd9bb0fcf1b4853c06b4f09991))
* **runtime-vapor:** refresh v-for parent after keep-alive moves ([ad2393e](https://github.com/vuejs/core/commit/ad2393eb14078cf3775cbe6da66936c8b810f94c))
* **runtime-vapor:** remove teleport with insertion parent ([#14718](https://github.com/vuejs/core/issues/14718)) ([5f38cb5](https://github.com/vuejs/core/commit/5f38cb5cf8b68be31cef4175289213c2443831c3)), closes [#14717](https://github.com/vuejs/core/issues/14717)
* **runtime-vapor:** restore outer hydration cursor after prepended multi-root child ([8ff0136](https://github.com/vuejs/core/commit/8ff013662e27bcaca33bfccc7c96bfe440d32ea7))
* **runtime-vapor:** sync interop slot effective output for boundary validity ([122bb00](https://github.com/vuejs/core/commit/122bb0071948260ce7eb0bed9f02c3ecbf4ff018))
* **runtime-vapor:** use logical index for nthChild hydration ([83cee00](https://github.com/vuejs/core/commit/83cee00d1f9080002b3d67e1bf51fe2a0eed10b8))
* **types:** make generics with runtime props in defineVaporComponent work ([#14770](https://github.com/vuejs/core/issues/14770)) ([8c99b9a](https://github.com/vuejs/core/commit/8c99b9ab6547c1f3f0266e340421eb53f94ec7ce))


### Features

* **compiler-core:** resolve slot prop bindings as components ([#13573](https://github.com/vuejs/core/issues/13573)) ([e17e603](https://github.com/vuejs/core/commit/e17e603d21ba8b184665bfeac9ffa04e274a3684)), closes [#8553](https://github.com/vuejs/core/issues/8553)


### Performance Improvements

* **hydration:** add static template hydration fast path ([#14752](https://github.com/vuejs/core/issues/14752)) ([a93ae86](https://github.com/vuejs/core/commit/a93ae86974133790af8cf2e2045c6ba35484bda4))
* **runtime-vapor:** avoid unnecessary dynamic fragment key propagation ([735c9e1](https://github.com/vuejs/core/commit/735c9e13d785ce368ff178c3bd48e90ed4853fdd))
* **runtime-vapor:** optimize hydration cursor advance ([#14780](https://github.com/vuejs/core/issues/14780)) ([05a6644](https://github.com/vuejs/core/commit/05a6644e3ac93b19a8ae9deeb3cc4e6ca64865ac))
* **runtime-vapor:** skip unchanged primitive dynamic props ([0824a02](https://github.com/vuejs/core/commit/0824a028979f10e2bce00765331e0acb764dc220))
* **runtime-vapor:** stabilize unchanged dynamic props sources ([149746c](https://github.com/vuejs/core/commit/149746cf4dccbcf7923c24a1ad760c84dd7a548f))
* **runtime-vapor:** tree-shake slot fallback from non-slot bundles ([84626e9](https://github.com/vuejs/core/commit/84626e965d8210a7894649c2fe22e6046d843f69))
* **runtime-vapor:** tree-shake teleport checks from non-teleport bundles ([31477e7](https://github.com/vuejs/core/commit/31477e72c95cea831adc8b889a620f95362d350f))
* **runtime-vapor:** tree-shake transition operations from non-transition bundles ([09a485b](https://github.com/vuejs/core/commit/09a485b7b02a7ea211acda2f3d9dba9b9c4b300c))
* **runtime-vapor:** tree-shake unused keep-alive paths ([466ec98](https://github.com/vuejs/core/commit/466ec98c36ab7174e5cbe8c964bf41424972e031))
* **runtime-vapor:** tree-shake unused suspense paths ([9b3429e](https://github.com/vuejs/core/commit/9b3429e50fabf5169b356f6e7df2809d43eaaaa5))

# [3.6.0-beta.10](https://github.com/vuejs/core/compare/v3.6.0-beta.9...v3.6.0-beta.10) (2026-04-13)


### Bug Fixes

* **hydration:** avoid component double mount during hydration ([#14690](https://github.com/vuejs/core/issues/14690)) ([340af2c](https://github.com/vuejs/core/commit/340af2c2a6dba348412c32343f79d0442f2ba043))
* **hydration:** cleanup detached null branches at the end of owner ranges ([b0db001](https://github.com/vuejs/core/commit/b0db001f70bb1533657ff5ceef4f8ca3c3637cd3))
* **hydration:** clear inline teleport children when missing targets stop owning the main view ([1e828e4](https://github.com/vuejs/core/commit/1e828e489062d7fd35ab655eef65ad106c77c1eb))
* **hydration:** defer async multi-root hydration boundary cleanup ([55cfb3d](https://github.com/vuejs/core/commit/55cfb3d58de573634d365b3fd4c4d2d78b30bec8))
* **hydration:** defer forwarded slot fallback hydration cleanup ([1cc4870](https://github.com/vuejs/core/commit/1cc487077e1bcc564047c948bc00e425411a1a33))
* **hydration:** handle non-empty v-for over empty SSR ranges before trailing siblings ([108809a](https://github.com/vuejs/core/commit/108809a34dbf8b1ff23245b5076fe26e4d332316))
* **hydration:** keep late fragment inserts before their own hydration anchor ([59a27ef](https://github.com/vuejs/core/commit/59a27ef1f6ec4f6fec8c897c5659427d9309c371))
* **hydration:** keep lazy hydration on the async wrapper path ([d5cd4c8](https://github.com/vuejs/core/commit/d5cd4c8a587b7e41b9393f5fd1c33c696cba90f7))
* **hydration:** keep multi-root hydration cleanup inside component-owned close markers ([10325c0](https://github.com/vuejs/core/commit/10325c0ef42880be72d5433da1ca6807d18720fc))
* **hydration:** preserve teleport hydration anchors across empty ranges ([42ee3eb](https://github.com/vuejs/core/commit/42ee3ebc651d1eb549c707c0fd355e232c651200))
* **hydration:** respect text allow-mismatch during multi-root hydration cleanup ([b928e8a](https://github.com/vuejs/core/commit/b928e8ae19401c15f336a22a17fc24553013cbf2))
* **hydration:** reuse attached SSR anchors for empty dynamic fragments ([8ecf6e0](https://github.com/vuejs/core/commit/8ecf6e01b70ef11a8f1c2c5bd5ad0bc412911352))
* **hydration:** reuse next null-branch anchor during dynamic-component hydration ([df532ed](https://github.com/vuejs/core/commit/df532ed4478fb664a66f5ff9993e3e72004f68a4))
* **hydration:** scope slot boundary restoration to slot-owned close markers ([9579911](https://github.com/vuejs/core/commit/95799117d20645d2828bf10e5b7d0e233f02d15b))
* **runtime-vapor:** add a non-null check for parentComponent ([#14666](https://github.com/vuejs/core/issues/14666)) ([789b7f2](https://github.com/vuejs/core/commit/789b7f23297d4fd5b17b6ed0a86ba378794a5f32))
* **runtime-vapor:** align interop hydration mount hooks with vdom ([f260346](https://github.com/vuejs/core/commit/f26034686bcae263143de6c95782b7ba5137e9a0))
* **runtime-vapor:** align interop mount hook order with vdom ([b578a24](https://github.com/vuejs/core/commit/b578a248853e4d2028fd4d24bee1632c0b11a13a))
* **runtime-vapor:** align interop unmount hook order with vdom ([13147d9](https://github.com/vuejs/core/commit/13147d905dc3de122cf7721839d2ea2de1c64fca))
* **runtime-vapor:** align interop update hook order with vdom ([6c47c4d](https://github.com/vuejs/core/commit/6c47c4d7e383dc0d67034a1e4987fd54bbbd5718))
* **runtime-vapor:** align keepalive async behavior with vdom ([316c1fc](https://github.com/vuejs/core/commit/316c1fc2981e9cf828ed246cb2dc017c6fdb9ae7))
* **runtime-vapor:** avoid refreshing keep-alive recency on late async resolve ([fc1dd74](https://github.com/vuejs/core/commit/fc1dd74e06657c93829c3f0b7a9124a92462352d))
* **runtime-vapor:** avoid slot fallthrough in async Suspense error path ([22a0e1a](https://github.com/vuejs/core/commit/22a0e1af362eb0fbaedc18f56e4ecac9b1fc3209))
* **runtime-vapor:** cache interop slot wrappers by source slot ([80c551c](https://github.com/vuejs/core/commit/80c551c027ca9e456c2c32469d08a0b34094db5f))
* **runtime-vapor:** hydrate interop slot fallbacks with correct slot context ([62001b8](https://github.com/vuejs/core/commit/62001b8117c900411a7fb29aed934fb82c2a32e7))
* **runtime-vapor:** initialize hydrated vdom slot mount targets ([2f7d9dd](https://github.com/vuejs/core/commit/2f7d9dd2fa9fab15b551eca466e0c3d430eda057))
* **runtime-vapor:** invoke updated before activated on reactivation ([5086bdc](https://github.com/vuejs/core/commit/5086bdc131921e84e8a4960fb34b638d0724d95c))
* **runtime-vapor:** re-mount vapor slot when slot changes in vdom interop ([#14651](https://github.com/vuejs/core/issues/14651)) ([3552ec9](https://github.com/vuejs/core/commit/3552ec980746b8d073d116f887768f7b8974bfc6)), closes [#14650](https://github.com/vuejs/core/issues/14650)
* **runtime-vapor:** stop stale effects when remounting interop vapor slots ([3a1cfe4](https://github.com/vuejs/core/commit/3a1cfe4bb7585d881d74db6fecd692ccde90a342))
* **runtime-vapor:** stop stale slot outlet effects on unmount ([cb05b9a](https://github.com/vuejs/core/commit/cb05b9a154165b46e2f97ffbe59e0d0f20a3a8e7))
* **runtime-vapor:** support render vapor async wrapper in vdom suspense ([3b2167d](https://github.com/vuejs/core/commit/3b2167d1c2c4a5233e245eba5c3f5686a058cfe4))
* **runtime-vapor:** sync interop vnode el after root changes ([798f842](https://github.com/vuejs/core/commit/798f842dcf689b9f16f5d5f9a9edddae793ae9a6))
* **runtime-vapor:** sync vnode hooks and el on interop self-update ([820b470](https://github.com/vuejs/core/commit/820b4700c7a474b2fadc532aa05376a93f279b8e))
* **runtime-vapor:** tree-shake ssr runtime from defineVaporCustomElement ([#14705](https://github.com/vuejs/core/issues/14705)) ([d85bed2](https://github.com/vuejs/core/commit/d85bed21636fb8c9d8b1704b87f661719bc24e92))
* **runtime-vapor:** unmount hydrated interop slot content before first insert ([adee943](https://github.com/vuejs/core/commit/adee943aa5a272ae1988629fa70b552c69b02775))
* **runtime-vapor:** update interop slot patch target after moves ([ba9cd6e](https://github.com/vuejs/core/commit/ba9cd6ee7793d7a0cf57afd27f6c3a82986d2b5b))
* **runtime-vapor:** use last-wins semantics for duplicate dynamic slot names ([#14649](https://github.com/vuejs/core/issues/14649)) ([9304551](https://github.com/vuejs/core/commit/9304551e3c7367e29aaae029a0d4e7d684bc768f)), closes [#14648](https://github.com/vuejs/core/issues/14648)
* **transition:** handle dynamic slot update ([#14634](https://github.com/vuejs/core/issues/14634)) ([74acb7d](https://github.com/vuejs/core/commit/74acb7dd0a93ae911b911e14794503bd110ae87b))
* **transition:** handle transition appear with slotted v-show at runtime ([#14632](https://github.com/vuejs/core/issues/14632)) ([4f5ad60](https://github.com/vuejs/core/commit/4f5ad60edcd76846f2e7aa9b8e6e924074fa24c2))


### Features

* **runtime-vapor:** hydrate async setup component under VDOM Suspense ([#14691](https://github.com/vuejs/core/issues/14691)) ([3be149e](https://github.com/vuejs/core/commit/3be149e26586d7c5437155b8fbc93c176c0df036))


# [3.6.0-beta.9](https://github.com/vuejs/core/compare/v3.6.0-beta.8...v3.6.0-beta.9) (2026-03-26)


### Bug Fixes

* **compiler-vapor:** avoid delegating same-event handlers when sibling uses `stop` modifiers ([#14610](https://github.com/vuejs/core/issues/14610)) ([bf7a066](https://github.com/vuejs/core/commit/bf7a0666253697a6dfbd92c34a4047c7328174d5)), closes [#14609](https://github.com/vuejs/core/issues/14609)
* **compiler-vapor:** handle template children in Transition ([#14606](https://github.com/vuejs/core/issues/14606)) ([5fb8b33](https://github.com/vuejs/core/commit/5fb8b338db624c0d466fe0fa6d785e2972c58228))
* **compiler-vapor:** ignore comments when checking extraneous default slot children ([#14601](https://github.com/vuejs/core/issues/14601)) ([5af41dd](https://github.com/vuejs/core/commit/5af41dd36bac49be027941e33d6006915cc37f1b))
* **compiler-vapor:** normalize default dynamic slot names in transform ([#14619](https://github.com/vuejs/core/issues/14619)) ([c615e05](https://github.com/vuejs/core/commit/c615e0586cd68d8cf890df25d15e1f9117853f6b))
* **compiler-vapor:** preserve comment-only default slots while ignoring mixed slot comments ([#14604](https://github.com/vuejs/core/issues/14604)) ([c245dae](https://github.com/vuejs/core/commit/c245dae45cd6050082b69480c5650f17ec4e38ad))
* **hydration:** align vapor teleport null-target fallback with vdom ([5d6814f](https://github.com/vuejs/core/commit/5d6814f5c42be2d0622b7d31e2bc512d3eb22da7)), closes [#14586](https://github.com/vuejs/core/issues/14586)
* **hydration:** avoid setting targetStart to placeholder when target is null ([#14589](https://github.com/vuejs/core/issues/14589)) ([5f38d73](https://github.com/vuejs/core/commit/5f38d7331a410cb4dad32d83ee1af08e96d3b6a6))
* **hydration:** consume target anchors for disabled teleports ([#14592](https://github.com/vuejs/core/issues/14592)) ([a0ba73b](https://github.com/vuejs/core/commit/a0ba73bbe0b8a5043e25e73f14468e2ded62c10a))
* **hydration:** handle enabled teleport hydration with null target ([#14586](https://github.com/vuejs/core/issues/14586)) ([715b40f](https://github.com/vuejs/core/commit/715b40f2b599c54e4c9fdb949f98bfbcc32171f1))
* **hydration:** handle nested disabled teleport anchor location ([#14587](https://github.com/vuejs/core/issues/14587)) ([befc127](https://github.com/vuejs/core/commit/befc127597e87ae5e3a8e0fdcd0823e12e2040f2))
* **hydration:** pass nextSibling to locateTeleportEndAnchor for null target ([abe8fcd](https://github.com/vuejs/core/commit/abe8fcd79cd2186ef3494ce5a04e55364b349400))
* **keep-alive:** avoid allocating composite keys on cache lookup ([981bd83](https://github.com/vuejs/core/commit/981bd83a5119b5c5da4837ca9496123db885257d))
* **keep-alive:** fix keyed branch scope leak in KeepAlive ([cbe905e](https://github.com/vuejs/core/commit/cbe905e1f35fb86ba73c0edddb3165f4000fa754))
* **keep-alive:** handle KeepAlive teardown for keyed live branches ([340ef37](https://github.com/vuejs/core/commit/340ef37b2d55172d88b3dd8f38df9eab03197e1b))
* **keep-alive:** prevent stale cacheBlock() calls when VDOM async component resolves after being unmounted or witched ([3b2ffb7](https://github.com/vuejs/core/commit/3b2ffb71c6bb3e9359dee71c518b561021a40f26))
* **keep-alive:** support VDOM async components in VaporKeepAlive ([6123f9b](https://github.com/vuejs/core/commit/6123f9b262ddc74339ea7f42d643796d7aa0a09b))
* **runtime-vapor:** align KeepAlive interop directives with non-element root bailout ([1a91660](https://github.com/vuejs/core/commit/1a91660fb88f73986b5556030e23ca2de47be56d))
* **runtime-vapor:** clean up keptAliveScopes in pruneCacheEntry ([2e78d1e](https://github.com/vuejs/core/commit/2e78d1eb372ebfaa258ab83b99e696e3844ed927))
* **runtime-vapor:** clear template ref when switching to unresolved async component ([e09b67a](https://github.com/vuejs/core/commit/e09b67ab15303902a13b00691a4f0b9c8c2007c7))
* **runtime-vapor:** clear template refs on KeepAlive deactivation ([4c5a620](https://github.com/vuejs/core/commit/4c5a620459e1aa8c2684d7e6973ed2b3cb1b3cf1))
* **runtime-vapor:** delay teleport child init until target is available ([#14593](https://github.com/vuejs/core/issues/14593)) ([3941eab](https://github.com/vuejs/core/commit/3941eaba6eee94c5ad7abde4a617fcd05a852190))
* **runtime-vapor:** ensure KeepAlive onBeforeUnmount cleans up all cached entries ([d978639](https://github.com/vuejs/core/commit/d978639235e27dd2a7d0c485f6462391b096db58))
* **runtime-vapor:** fix compositeKeyCachePrimitive memory leak in KeepAlive ([16c071c](https://github.com/vuejs/core/commit/16c071cc49468363abeaf4ef8f01f8b63c1bf878))
* **runtime-vapor:** fix keptAliveScopes key mismatch causing scope leak on prune ([3f2603d](https://github.com/vuejs/core/commit/3f2603da58cfef929f76f427bef529bd1fe040e8))
* **runtime-vapor:** handle async component names in KeepAlive pruneCache ([b210f01](https://github.com/vuejs/core/commit/b210f010b8d667d4bf25ca74e72d1c912df6495a))
* **runtime-vapor:** handle KeepAlive template ref cleanup for async branches ([5239691](https://github.com/vuejs/core/commit/5239691b9e3b5ed3cf15ec1d84e5936305453776))
* **runtime-vapor:** invalidate pending mount hooks on deactivate/unmount ([0d8c519](https://github.com/vuejs/core/commit/0d8c519e83a0e177c5cc637edfad54af9a327021))
* **runtime-vapor:** invoke directive update hooks on KeepAlive reactivation ([a2e32e0](https://github.com/vuejs/core/commit/a2e32e08bad89f46700e63d4ea96ebb6413d6824))
* **runtime-vapor:** invoke onVnodeBeforeMount for vapor components in interop ([68c405c](https://github.com/vuejs/core/commit/68c405c078503f0aec95fe3b91756ba4921d839b))
* **runtime-vapor:** invoke vnode lifecycle hooks in vdom interop ([b7c9fc2](https://github.com/vuejs/core/commit/b7c9fc20ecc13ffd2add056fb467966ceb7c0b4b))
* **runtime-vapor:** invoke vnode update hooks on KeepAlive reactivation ([446b21b](https://github.com/vuejs/core/commit/446b21b5e40d069ffac90d2dc34e171a3406af99))
* **runtime-vapor:** preserve async wrapper keys across dynamic fragment updates ([fea9fd9](https://github.com/vuejs/core/commit/fea9fd9676c37c235b5dfeae48c45ab2c8fe9c5c))
* **runtime-vapor:** preserve KeepAlive keyed scope cache for falsy keys ([f0c9478](https://github.com/vuejs/core/commit/f0c947829d83becc214ccdfa9e9f43fc85cabe45))
* **runtime-vapor:** prune KeepAlive composite cache keys ([e2cf58a](https://github.com/vuejs/core/commit/e2cf58a95e3c55e857b4b19bac5cfe3717a714d9))
* **runtime-vapor:** restore render context for interop slot fallbacks ([#14596](https://github.com/vuejs/core/issues/14596)) ([f6952b2](https://github.com/vuejs/core/commit/f6952b25db9dd3fffb94cbb7230744cc6b45d762))
* **runtime-vapor:** reuse teleport anchors when keyed roots reorder ([#14591](https://github.com/vuejs/core/issues/14591)) ([df8e1eb](https://github.com/vuejs/core/commit/df8e1eb0b6ef56f5f0f8f906e24018013bee806e))
* **runtime-vapor:** TransitionGroup with v-for + v-if not applying transition hooks ([#14590](https://github.com/vuejs/core/issues/14590)) ([1916785](https://github.com/vuejs/core/commit/191678557e33bf3debbfbc9dc4efb56c72a0905b))
* **runtime-vapor:** update props/slots on vapor child reactivation in vdom KeepAlive ([ed276a9](https://github.com/vuejs/core/commit/ed276a95308c9dc31a78f17937057b3d23396187))
* **teleport:** clean up old anchors when teleport target changes ([#14588](https://github.com/vuejs/core/issues/14588)) ([d614897](https://github.com/vuejs/core/commit/d614897b5cf6e502223369b8b1716d2344f5be1c))
* **teleport:** ensure target anchor is removed only if it exists ([b671f4b](https://github.com/vuejs/core/commit/b671f4b01c9c3bf35e60836f7b41b7b19269eed7))
* **teleport:** handle missing slots edge case ([#14597](https://github.com/vuejs/core/issues/14597)) ([e79b814](https://github.com/vuejs/core/commit/e79b814b9c68c995dcad81aec95df8aaee5ed782))
* **teleport:** reapply teleport css vars after root replacement ([#14594](https://github.com/vuejs/core/issues/14594)) ([caea24d](https://github.com/vuejs/core/commit/caea24de56093b54f8a0a889e13ee0b3db92f2f3))
* **teleport:** remove stale target anchors after invalid target updates ([#14600](https://github.com/vuejs/core/issues/14600)) ([e7828d4](https://github.com/vuejs/core/commit/e7828d438cb4266b0e05255902e2b2c3f6021946))
* **teleport:** should not mount deferred teleport after unmount ([#14598](https://github.com/vuejs/core/issues/14598)) ([e473e23](https://github.com/vuejs/core/commit/e473e23b4cf0476793b1c35e1132957c228ac3d8))
* **transition-group:** align key inheritance with vdom ([bb63124](https://github.com/vuejs/core/commit/bb631244bd6b72e66e9a369b5a1ac79b3a4cc373))
* **transition-group:** align transition-group dynamic tag updates with vdom ([5348391](https://github.com/vuejs/core/commit/53483917b99870179f2cdc3a46f89d0a66b2ffbb))
* **transition-group:** avoid invalid hooks on unkeyed interop children ([82c1223](https://github.com/vuejs/core/commit/82c12230648f73b3de02c0a34d9f0f5b5d4cfc22))
* **transition-group:** handle v-if dynamic slots ([#14628](https://github.com/vuejs/core/issues/14628)) ([9ac929a](https://github.com/vuejs/core/commit/9ac929a48139033c50fb85bdbdb7169c443f6f10))
* **transition-group:** support vdom children with comment roots ([9830c4a](https://github.com/vuejs/core/commit/9830c4a43c6684f2a766a4a80246fca3cc10b29f))
* **transition:** align interop transition vnode identity with vdom ([efda719](https://github.com/vuejs/core/commit/efda719263dc14ed4d5b932db8fe9980c1b296aa))
* **transition:** isolate transition leaving cache by resolved child type ([cc0d96f](https://github.com/vuejs/core/commit/cc0d96fa419fb0a895d21f2a41c6462dfc65c8f2))
* **transition:** treat null transition keys as absent in child fallback ([724fd88](https://github.com/vuejs/core/commit/724fd889c9b261101662b8fd77752d65e9500239))
* **vdomInterop:** keep interop fragment nodes in sync after vnode updates ([c62dc1f](https://github.com/vuejs/core/commit/c62dc1f2845a71fa31196a0a0910748d32a82d55))
* **vdomInterop:** keep vdom slot fragment nodes in sync with child updates ([26e4a81](https://github.com/vuejs/core/commit/26e4a812f6cdba9a83b87d441cad4b41ee486d43))


### Features

* **vapor:** preserve static keys ([62cb2ce](https://github.com/vuejs/core/commit/62cb2ce8f1b8e26d392a6548f1d3644bcb0204f7))
# [3.6.0-beta.8](https://github.com/vuejs/core/compare/v3.6.0-beta.7...v3.6.0-beta.8) (2026-03-16)


### Bug Fixes

* **compiler-vapor:** avoid cache name collisions in expression dedupe ([#14568](https://github.com/vuejs/core/issues/14568)) ([9101686](https://github.com/vuejs/core/commit/9101686980f95707bf6cbe4cfee1535d604b922c))
* **compiler-vapor:** do not cache expressions with globally allowed identifiers ([#14562](https://github.com/vuejs/core/issues/14562)) ([cc2f3f5](https://github.com/vuejs/core/commit/cc2f3f5365eb895563abd53834795328c6c4a717)), closes [#14560](https://github.com/vuejs/core/issues/14560)
* **compiler-vapor:** fix circular reference in repeated call expression cache ([#14567](https://github.com/vuejs/core/issues/14567)) ([62f2ab4](https://github.com/vuejs/core/commit/62f2ab4ab3f07fa3876dc494d4f49d59cd210597))
* **compiler-vapor:** preserve :is prop on normal components ([#14491](https://github.com/vuejs/core/issues/14491)) ([c763388](https://github.com/vuejs/core/commit/c763388867606657cca0de0157968a1359a89ae3))
* **custom-element:** should properly patch as props for vapor custom elements ([#14583](https://github.com/vuejs/core/issues/14583)) ([c4b51d8](https://github.com/vuejs/core/commit/c4b51d81882b500ae67b7c4125d62f0c863fe9e5)), closes [#12409](https://github.com/vuejs/core/issues/12409)
* **hmr:** child reload in dynamic branch should not break subsequent parent reload ([#14527](https://github.com/vuejs/core/issues/14527)) ([abefa0c](https://github.com/vuejs/core/commit/abefa0c4604d8076acabb48833a7b3742d5f484a))
* **hmr:** preserve appContext on root HMR reload ([#14528](https://github.com/vuejs/core/issues/14528)) ([714151e](https://github.com/vuejs/core/commit/714151ebe01fc7d52ee2f2b0ae590fcff4408df1))
* **runtime-vapor:** cleanup stale refs when dynamic vdom component ref target changes ([#14501](https://github.com/vuejs/core/issues/14501)) ([178b77f](https://github.com/vuejs/core/commit/178b77f41b98be6750a5566aa02b75272b4fb71d))
* **runtime-vapor:** correct vapor slot props proxy has/ownKeys semantics ([#14522](https://github.com/vuejs/core/issues/14522)) ([8a64a19](https://github.com/vuejs/core/commit/8a64a192b781e1a8ae9010d4f3fb260ec6681498))
* **runtime-vapor:** enable hydration capability for createSSRApp + vdomInterop ([#14505](https://github.com/vuejs/core/issues/14505)) ([5c320b7](https://github.com/vuejs/core/commit/5c320b7da43ffe2b9d603c506b055ae01556a27c))
* **runtime-vapor:** ensure vapor slot unmounting removes vnode slot content ([#14520](https://github.com/vuejs/core/issues/14520)) ([eff4cab](https://github.com/vuejs/core/commit/eff4cabc8255ebccc0d808de691ae4078dc40174))
* **runtime-vapor:** fix interop hydration anchor handling for Teleport/Suspense dynamic VNodes ([#14517](https://github.com/vuejs/core/issues/14517)) ([7d079d5](https://github.com/vuejs/core/commit/7d079d50ff01eb2554226d1e99d60c9ef1344571))
* **runtime-vapor:** fix VDOM interop hydration for multi-node vnode ranges ([#14513](https://github.com/vuejs/core/issues/14513)) ([6a53e41](https://github.com/vuejs/core/commit/6a53e413c03a6bafda07fc211cb9872abf2a50e6))
* **runtime-vapor:** handle null/undefined dynamic template refs without warning ([#14502](https://github.com/vuejs/core/issues/14502)) ([b7a3356](https://github.com/vuejs/core/commit/b7a3356dbf0fd947be5a787a9a60c215a9ca1822))
* **runtime-vapor:** handle out-in transition with empty leaving branch ([#14538](https://github.com/vuejs/core/issues/14538)) ([70647b6](https://github.com/vuejs/core/commit/70647b61b45a49580179fb4fd930ab75748f440d))
* **runtime-vapor:** handle Static/Fragment vnode ranges in interop block nodes ([#14510](https://github.com/vuejs/core/issues/14510)) ([8ec6b64](https://github.com/vuejs/core/commit/8ec6b64318d7d95e4a8f10d671dfc96151f317f9))
* **runtime-vapor:** handle transition in-out leave without incoming branch ([#14535](https://github.com/vuejs/core/issues/14535)) ([191a1e1](https://github.com/vuejs/core/commit/191a1e1d8ecf6dc25720dd116aa2783543db6808)), closes [#14533](https://github.com/vuejs/core/issues/14533)
* **runtime-vapor:** hydrate vapor slot in vdom component with sibling nodes ([#14512](https://github.com/vuejs/core/issues/14512)) ([fe613c7](https://github.com/vuejs/core/commit/fe613c787534ff4d076ea4be09146bc0ba846341))
* **runtime-vapor:** keep vdom child attrs in sync with vapor parent updates ([#14521](https://github.com/vuejs/core/issues/14521)) ([11cb112](https://github.com/vuejs/core/commit/11cb1126eb7be79f454f4604e92c9dc00fe9e91f))
* **runtime-vapor:** pass parentComp to _injectChildStyle for correct style ordering ([79190e8](https://github.com/vuejs/core/commit/79190e845bbe4f56d2cc44c3204d76a29dc51533))
* **runtime-vapor:** properly resolve event handler in dynamic props ([#14514](https://github.com/vuejs/core/issues/14514)) ([6764170](https://github.com/vuejs/core/commit/67641706ba4571859b92ce28e2f45f0bc5f5af6e))
* **runtime-vapor:** properly set ref on dynamic component + vdom component ([#14496](https://github.com/vuejs/core/issues/14496)) ([e05c850](https://github.com/vuejs/core/commit/e05c8503363247c59983209ca51034bf7fb04e2f))
* **runtime-vapor:** should not pass reserved props into vapor attrs on update ([#14524](https://github.com/vuejs/core/issues/14524)) ([91f1483](https://github.com/vuejs/core/commit/91f14836692f67177e4fc84866b372220160d6df))
* **runtime-vapor:** TransitionGroup with v-if + v-for not applying transition hooks ([#14571](https://github.com/vuejs/core/issues/14571)) ([508edbe](https://github.com/vuejs/core/commit/508edbe3c22d6050d269d09a1219ad671c98f7ee)), closes [#14564](https://github.com/vuejs/core/issues/14564) [#14569](https://github.com/vuejs/core/issues/14569)
* **transition:** handle rapid in-out transition toggles ([#14540](https://github.com/vuejs/core/issues/14540)) ([452290d](https://github.com/vuejs/core/commit/452290ddaab2b490ad8116c1592ccc356664e548)), closes [#14539](https://github.com/vuejs/core/issues/14539)
* **vapor:** infer component multi-root metadata from SFC templates for hydration ([#14530](https://github.com/vuejs/core/issues/14530)) ([c531937](https://github.com/vuejs/core/commit/c531937c5caacb67751b9b2c380d41684b9a6ea8))


# [3.6.0-beta.7](https://github.com/vuejs/core/compare/v3.6.0-beta.6...v3.6.0-beta.7) (2026-02-27)


### Bug Fixes

* **runtime-vapor:** allow renderEffect to self re-queue on sync state mutation ([#14477](https://github.com/vuejs/core/issues/14477)) ([e0003aa](https://github.com/vuejs/core/commit/e0003aab5d2e5b11c15a7b02b8ce19d89a9b9ecc))
* **runtime-vapor:** apply template ref on dynamic fragment ([#14471](https://github.com/vuejs/core/issues/14471)) ([2fb57c4](https://github.com/vuejs/core/commit/2fb57c412f923bae9b840c4c018426d90a2e0e3f))
* **runtime-vapor:** avoid exposing built-in components internals via template ref ([#14448](https://github.com/vuejs/core/issues/14448)) ([3badf50](https://github.com/vuejs/core/commit/3badf505cab395d2641b33b91cb50f26d61fac6c))
* **runtime-vapor:** preserve slot owner rendering context in resolveDynamicComponent ([#14475](https://github.com/vuejs/core/issues/14475)) ([a779531](https://github.com/vuejs/core/commit/a7795310f62a801082e71c776fba30ac044e7009)), closes [#14474](https://github.com/vuejs/core/issues/14474)
* **runtime-vapor:** preserve slot-owner css vars for teleported slot content ([#14476](https://github.com/vuejs/core/issues/14476)) ([24f20e8](https://github.com/vuejs/core/commit/24f20e8a3f5a18c214c812ade6b18e6498a4ba96)), closes [#14473](https://github.com/vuejs/core/issues/14473)
* **runtime-vapor:** restore KeepAlive branch key even for falsy previous values ([4859f89](https://github.com/vuejs/core/commit/4859f8901dcbf8295bb52228a02b9c4deb9781ef))
* **runtime-vapor:** widen FunctionalVaporComponent props typing ([#14470](https://github.com/vuejs/core/issues/14470)) ([74645bb](https://github.com/vuejs/core/commit/74645bb0fb972b8f00f5ed818fa2d514a8ad5f3a)), closes [#14467](https://github.com/vuejs/core/issues/14467)


### Features

* **vapor:** support rendering vdom suspense in vapor ([#14485](https://github.com/vuejs/core/issues/14485)) ([f0367b0](https://github.com/vuejs/core/commit/f0367b0e0c46f9cf1a65d6d3fe5b82f79b81f175))
* **vapor:** support rendering vdom teleport in vapor ([#14484](https://github.com/vuejs/core/issues/14484)) ([9923f11](https://github.com/vuejs/core/commit/9923f11a765b6fa0923583743091030b5a183611)), closes [#14481](https://github.com/vuejs/core/issues/14481)



# [3.6.0-beta.6](https://github.com/vuejs/core/compare/v3.6.0-beta.5...v3.6.0-beta.6) (2026-02-12)


### Bug Fixes

* **compiler-vapor:** always keyed if fragment when the branch can change ([9f7d73d](https://github.com/vuejs/core/commit/9f7d73d701faa0a0f9c46479ffdd93995cf71653))
* **compiler-vapor:** handle invalid table nesting with dynamic child ([#14394](https://github.com/vuejs/core/issues/14394)) ([cd00cb8](https://github.com/vuejs/core/commit/cd00cb814561c8ba7f124eeea932752dcfdf9120)), closes [#14392](https://github.com/vuejs/core/issues/14392)
* **compiler-vapor:** keep literal interpolation in component slot templates ([#14405](https://github.com/vuejs/core/issues/14405)) ([c18e1e2](https://github.com/vuejs/core/commit/c18e1e2b0be6f06209f8487ca6f0d271deb06e2e))
* **compiler-vapor:** properly handling of class and style bindings on SVG ([#14383](https://github.com/vuejs/core/issues/14383)) ([3019448](https://github.com/vuejs/core/commit/301944831babdc1eff121319e5f49c3c39fb3b85)), closes [#14382](https://github.com/vuejs/core/issues/14382)
* **runtime-vapor:** guard attrs proxy traps for symbol keys ([#14447](https://github.com/vuejs/core/issues/14447)) ([1219d7d](https://github.com/vuejs/core/commit/1219d7d0d6691a2d4eed20434ffa355211915290))
* **runtime-vapor:** guard default slot for createPlainElement ([#14422](https://github.com/vuejs/core/issues/14422)) ([6a64941](https://github.com/vuejs/core/commit/6a6494190cb2117edcd4f35cf6edb6f9db5a7b11))
* **runtime-vapor:** isolate slotProps per fragment in v-for slots ([#14406](https://github.com/vuejs/core/issues/14406)) ([9db9f1e](https://github.com/vuejs/core/commit/9db9f1e1740285b40d31438de463afc7bb17f3ea)), closes [#14397](https://github.com/vuejs/core/issues/14397)
* **runtime-vapor:** stabilize KeepAlive cache keys with branch-scoped composite keys ([d207e9e](https://github.com/vuejs/core/commit/d207e9ee17ebd4f02dbc563c356194283cd116a3))
* **runtime-vapor:** update setCurrentBranchKey to return previous key and handle context correctly ([c9e52bc](https://github.com/vuejs/core/commit/c9e52bc0cc89a3fe7316139c69e1d07d35ea0693))
* **teleport:** ignore to prop changes while disabled ([#14438](https://github.com/vuejs/core/issues/14438)) ([102b32b](https://github.com/vuejs/core/commit/102b32b8fa457f4d9676db82bb6b2c53429e4125))
* **teleport:** optimize props handling and prevent unnecessary updates ([#14440](https://github.com/vuejs/core/issues/14440)) ([90ea8ce](https://github.com/vuejs/core/commit/90ea8ce6634a7dfeac44438dc7de1eff3286e652)), closes [#14438](https://github.com/vuejs/core/issues/14438)
* **templateRef:** don't update setup ref for useTemplateRef key ([#14444](https://github.com/vuejs/core/issues/14444)) ([ccd1ddf](https://github.com/vuejs/core/commit/ccd1ddf87d275c2cb057e5ee3e71e554206a34ba))
* **templateRef:** avoid setting direct ref of useTemplateRef in dev ([#14442](https://github.com/vuejs/core/issues/14442)) ([78eb86c](https://github.com/vuejs/core/commit/78eb86ccd227c831d499c89754e2842549cf0158))

### Features

* **compiler-vapor:** add keyed block handling for dynamic keys ([862ab17](https://github.com/vuejs/core/commit/862ab176e3a64a78a98be96581924c051dd5abc3))



# [3.6.0-beta.5](https://github.com/vuejs/core/compare/v3.6.0-beta.4...v3.6.0-beta.5) (2026-01-30)

### Bug Fixes

- **runtime-vapor:** preserve slot owner to ensure correct scopeId inheritance for nested components within v-for loops with slots. ([#14353](https://github.com/vuejs/core/issues/14353)) ([cb2a17c](https://github.com/vuejs/core/commit/cb2a17c81dd761ad451ef56dc66a398e448f7acc))
- **transition:** add key for transition if-branches ([#14374](https://github.com/vuejs/core/issues/14374)) ([e08308e](https://github.com/vuejs/core/commit/e08308e04354b663313bbefa5d7238422961c640)), closes [#14368](https://github.com/vuejs/core/issues/14368)
- **vapor:** properly move vapor component / slot ([#14363](https://github.com/vuejs/core/issues/14363)) ([b0c04eb](https://github.com/vuejs/core/commit/b0c04eb6c2d18a36ca46bfef7a33bfb1798760e8))
- **vapor:** support directives on vapor components in vdom parent ([#14355](https://github.com/vuejs/core/issues/14355)) ([9add6d7](https://github.com/vuejs/core/commit/9add6d7b4f4720e9d9092724d071971708cef47d))

# [3.6.0-beta.4](https://github.com/vuejs/core/compare/v3.6.0-beta.3...v3.6.0-beta.4) (2026-01-23)

### Bug Fixes

- **compile-vapor:** optimize always close tag on rightmost ([0db578b](https://github.com/vuejs/core/commit/0db578b1995d934dba9b36f0e6c50ed60e2cae94))
- **compiler-vapor:** allow multiple children in Transition v-if branch elements ([#14317](https://github.com/vuejs/core/issues/14317)) ([212bee4](https://github.com/vuejs/core/commit/212bee43b921d80b164490b7cf47716ebed7ec62)), closes [#14316](https://github.com/vuejs/core/issues/14316)
- **compiler-vapor:** do not escape quotes in root-level text nodes ([#14310](https://github.com/vuejs/core/issues/14310)) ([3fc8e4a](https://github.com/vuejs/core/commit/3fc8e4af5d61d69ef82fbee20cf78ada6ec4a99e)), closes [#14309](https://github.com/vuejs/core/issues/14309)
- **compiler-vapor:** prevent end tag omission for scope boundary elements ([3d550db](https://github.com/vuejs/core/commit/3d550db31ab40293179e099469e39eaa74b5071d))
- **keep-alive:** fix caching nested dynamic fragments ([#14307](https://github.com/vuejs/core/issues/14307)) ([bd9aa97](https://github.com/vuejs/core/commit/bd9aa970232ca0591d4c1bfb496b9427a6e777e2))
- **runtime-core:** queue mounted hooks added during mount ([#14349](https://github.com/vuejs/core/issues/14349)) ([d3b1de3](https://github.com/vuejs/core/commit/d3b1de320a50b0696c537ec2a3a4a07e3507681b))
- **runtime-dom:** ensure css vars deps tracking when component has no DOM on mount ([#14299](https://github.com/vuejs/core/issues/14299)) ([084389e](https://github.com/vuejs/core/commit/084389ed39855140054e96315e0dde95429d9429))
- **runtime-vapor:** handle component scopeid on nested slot ([#14326](https://github.com/vuejs/core/issues/14326)) ([7324791](https://github.com/vuejs/core/commit/732479182ab01706d95d3108f95e93fd07a44d74))
- **runtime-vapor:** prevent v-for crash on looping through null or undefined array ([#14328](https://github.com/vuejs/core/issues/14328)) ([e77b6e1](https://github.com/vuejs/core/commit/e77b6e1fb977c7c52b4d7c8e3f98e3aa6899c576))
- **teleport:** apply css vars after hydration ([#14343](https://github.com/vuejs/core/issues/14343)) ([b117d11](https://github.com/vuejs/core/commit/b117d116ec1eb9b0d3029d9f77a665a2326cb87d))
- **transition:** handle transition on pre-resolved async components ([#14314](https://github.com/vuejs/core/issues/14314)) ([9d30aff](https://github.com/vuejs/core/commit/9d30aff79e0125140b7f8d90b0d6e4cd125b7c66))
- **vapor:** refined inline-block nesting check for html abbreviation ([9220643](https://github.com/vuejs/core/commit/92206430286d0b88c7364d14d5a83bbbf0a415ca))

# [3.6.0-beta.3](https://github.com/vuejs/core/compare/v3.6.0-beta.2...v3.6.0-beta.3) (2026-01-12)

### Bug Fixes

- **compiler-vapor:** support `v-if` and `v-for` on the same `<template>` element by correctly wrapping structural directives. ([#14289](https://github.com/vuejs/core/issues/14289)) ([ea1c978](https://github.com/vuejs/core/commit/ea1c97874b4eb3f969f104ee092a4d4080317324))
- **keep-alive:** improve KeepAlive caching behavior for async components by re-evaluating caching after resolution ([#14285](https://github.com/vuejs/core/issues/14285)) ([6fc638f](https://github.com/vuejs/core/commit/6fc638ffa805407377b00b60c9c55d29c1004481))
- **runtime-vapor:** prevent event handler execution during emits lookup ([#14281](https://github.com/vuejs/core/issues/14281)) ([15f6652](https://github.com/vuejs/core/commit/15f66529995c03d4788f3e6851aa741dbf862427)), closes [#14218](https://github.com/vuejs/core/issues/14218) [#14280](https://github.com/vuejs/core/issues/14280)
- **teleport:** handle css var update on nested fragment ([#14284](https://github.com/vuejs/core/issues/14284)) ([9bb5046](https://github.com/vuejs/core/commit/9bb5046937959ccfd01ca665efb57ebbc619c430))

### Features

- **runtime-vapor:** allow VDOM components to directly invoke vapor slots via `slots.name()` ([#14273](https://github.com/vuejs/core/issues/14273)) ([6ffd55a](https://github.com/vuejs/core/commit/6ffd55aba2cacaeb61dabeb402ade02e68966896))
- **vapor:** support rendering VNodes in dynamic components ([#14278](https://github.com/vuejs/core/issues/14278)) ([b074a81](https://github.com/vuejs/core/commit/b074a81b2a80b8d856a622fc764d0a830be23bf4))

# [3.6.0-beta.2](https://github.com/vuejs/core/compare/v3.6.0-beta.1...v3.6.0-beta.2) (2026-01-04)

### Bug Fixes

- **compiler-sfc:** avoid duplicated unref import for vapor mode ([#14267](https://github.com/vuejs/core/issues/14267)) ([f9e87ce](https://github.com/vuejs/core/commit/f9e87cecb6d6ac810133f909721281e4f2d9a08d)), closes [#14265](https://github.com/vuejs/core/issues/14265)
- **compiler-vapor:** avoid cache declarations for call expression member access ([#14245](https://github.com/vuejs/core/issues/14245)) ([cef372b](https://github.com/vuejs/core/commit/cef372bce1df82dda1d9a8344ae2170453f09df0)), closes [#14244](https://github.com/vuejs/core/issues/14244)
- **compiler-vapor:** cache optional call expression ([#14246](https://github.com/vuejs/core/issues/14246)) ([7a0cbc0](https://github.com/vuejs/core/commit/7a0cbc0e059dc47108e987755a2ed9d9d328baf8))
- **runtime-core:** support `uid` key for `useInstanceOption` ([#14272](https://github.com/vuejs/core/issues/14272)) ([55bdced](https://github.com/vuejs/core/commit/55bdcedfc567b1a697b4424102194ffbf51cd50c)), closes [vuejs/rfcs#814](https://github.com/vuejs/rfcs/issues/814)
- **runtime-vapor:** correctly check slot existence in ownKeys ([#14252](https://github.com/vuejs/core/issues/14252)) ([1d376e0](https://github.com/vuejs/core/commit/1d376e06b6377a015b4208fd606819e0415d4a84))
- **runtime-vapor:** handle css vars work with empty VaporFragment ([#14268](https://github.com/vuejs/core/issues/14268)) ([8aa3714](https://github.com/vuejs/core/commit/8aa371453054a926e6c226729003dc5a723624a0)), closes [#14266](https://github.com/vuejs/core/issues/14266)
- **templateRef:** handling template ref on vdom child with insertion state ([#14243](https://github.com/vuejs/core/issues/14243)) ([cc872d6](https://github.com/vuejs/core/commit/cc872d6180836b7ec140d6d2b6e84e2f2f9a4418)), closes [#14242](https://github.com/vuejs/core/issues/14242)

# [3.6.0-beta.1](https://github.com/vuejs/core/compare/v3.6.0-alpha.7...v3.6.0-beta.1) (2025-12-23)

Vue 3.6 is now entering beta phase as we have completed the intended feature set for Vapor Mode as outlined in the [roadmap](https://github.com/vuejs/core/issues/13687)! Vapor Mode now has feature parity with all stable features in Virtual DOM mode. Suspense is not supported in Vapor-only mode, but you can render Vapor components inside a VDOM Suspense.

3.6 also includes a major refactor of `@vue/reactivity` based on [alien-signals](https://github.com/stackblitz/alien-signals), which significantly improves the reactivity system's performance and memory usage.

For more details about Vapor Mode, see [About Vapor Mode](#about-vapor-mode) section at the end of this release note.

### Features

- **runtime-vapor:** support render block in createDynamicComponent ([#14213](https://github.com/vuejs/core/issues/14213)) ([ddc1bae](https://github.com/vuejs/core/commit/ddc1baecb974721e1b6f2570ffab4e783c397418))

### Performance Improvements

- **runtime-vapor:** implement dynamic props/slots source caching ([#14208](https://github.com/vuejs/core/issues/14208)) ([1428c06](https://github.com/vuejs/core/commit/1428c06466b3c69385d4755213ef1dfc604d3f97))

### Bug Fixes

- **compiler-vapor:** camelize kebab-case component event handlers ([#14211](https://github.com/vuejs/core/issues/14211)) ([b205408](https://github.com/vuejs/core/commit/b205408ff0b0a611fc4f93c7e12b89bbae506a04))
- **compiler-vapor:** merge component v-model onUpdate handlers ([#14229](https://github.com/vuejs/core/issues/14229)) ([e6bff23](https://github.com/vuejs/core/commit/e6bff23a4a1e25fc405d2392dd3d083f08651c2b))
- **compiler-vapor:** wrap handler values in functions for dynamic v-on ([#14218](https://github.com/vuejs/core/issues/14218)) ([1e3e1ef](https://github.com/vuejs/core/commit/1e3e1ef2bf5d61e82c3220f6e2f3414333fdef8b))
- **hmr:** suppress `provide()` warning during HMR updates for mounted instances ([#14195](https://github.com/vuejs/core/issues/14195)) ([d823d6a](https://github.com/vuejs/core/commit/d823d6a325e173192c1c5635e892656cb2550cd3))
- **keep-alive:** preserve fragment's scope only if it include a component that should be cached ([26b0b37](https://github.com/vuejs/core/commit/26b0b374e1cf1d31a4db09df5e1a9e9ed023675a))
- **runtime-core:** remove constructor props for defineComponent ([#14223](https://github.com/vuejs/core/issues/14223)) ([ad0a237](https://github.com/vuejs/core/commit/ad0a237138ab87143dd3728128b2f784b676e840))
- **runtime-vapor:** implement v-once caching for props and attrs ([#14207](https://github.com/vuejs/core/issues/14207)) ([be2b79d](https://github.com/vuejs/core/commit/be2b79dedd67c11b26510f9f7eafdd0848839f39))
- **runtime-vapor:** optimize prop handling in VaporTransitionGroup using Proxy ([0ceebeb](https://github.com/vuejs/core/commit/0ceebebf58c8f7ea686e96c79763f8b01672ddfd))
- **transition:** move kept-alive node before v-show transition leave finishes ([e393552](https://github.com/vuejs/core/commit/e393552feb1176a878ef1852289d5c8563822770))
- **transition:** optimize prop handling in VaporTransition using Proxy ([b092624](https://github.com/vuejs/core/commit/b0926246f1e8d5ff4ada7416bb641e025b4846c8))
- **transition:** prevent unmounted block from being inserted after transition leave ([f9a9fad](https://github.com/vuejs/core/commit/f9a9fadc6d0e89d8eb82c0b4702d514e4c303634))

### About Vapor Mode

Vapor Mode is a new compilation mode for Vue Single-File Components (SFC) with the goal of reducing baseline bundle size and improved performance. It is 100% opt-in, and supports a subset of existing Vue APIs with mostly identical behavior.

Vapor Mode has demonstrated the same level of performance with Solid and Svelte 5 in [3rd party benchmarks](https://github.com/krausest/js-framework-benchmark).

#### General Stability Notes

Vapor Mode is feature-complete in Vue 3.6 beta, but is still considered unstable. For now, we recommend using it for the following cases:

- Partial usage in existing apps, e.g. implementing a perf-sensitive sub page in Vapor Mode.
- Build small new apps entirely in Vapor Mode.

#### Opting in to Vapor Mode

Vapor Mode only works for Single File Components using `<script setup>`. To opt-in, add the `vapor` attribute to `<script setup>`:

```vue
<script setup vapor>
// ...
</script>
```

Vapor Mode components are usable in two scenarios:

1. Inside a Vapor app instance create via `createVaporApp`. Apps created this way avoids pulling in the Virtual DOM runtime code and allows bundle baseline size to be drastically reduced.

2. To use Vapor components in a VDOM app instance created via `createApp`, the `vaporInteropPlugin` must be installed:

   ```js
   import { createApp, vaporInteropPlugin } from "vue";
   import App from "./App.vue";

   createApp(App)
     .use(vaporInteropPlugin) // enable vapor interop
     .mount("#app");
   ```

   A Vapor app instance can also install `vaporInteropPlugin` to allow vdom components to be used inside, but it will pull in the vdom runtime and offset the benefits of a smaller bundle.

#### VDOM Interop Limitations

When the interop plugin is installed, Vapor and non-Vapor components can be nested inside each other. This currently covers standard props, events, and slots usage, but does not yet account for all possible edge cases. For example, there will most likely still be rough edges when using a VDOM-based component library in Vapor Mode.

A know issue is that vapor slots cannot be rendered with `slots.default()` inside a VDOM component. `renderSlot` must be used instead. [[Example](https://play.vuejs.org/#eNp9UsGO0zAQ/ZWRL02lkCAtcKi6KwHaAxwAsUgcMEJWMm2y69iWPclWqvLvjJ02pRXbkz0zb948z/NevHeuGHoUK7EOlW8dQUDqHQzKWX8nTdvxSbCHn145hx5G2HjbwaIoK9u5gsJCmnU59TKeA8LOaUXIEcD60JcCgAa1thNDmgCRxBo0lMDlCb0uZx6RCwqVNZt2WzwGa1jsPsKliN2tRv/VUWtNkGIFqRJriic9f0458j3mx3zVYPX0n/xj2MWcFN88BvQDSjHXSPkt0lS+f/iCO77Pxc7WvWb0leJ3DFb3UeME+9CbmmX/g0tqP6Vlt2b7I9zvCE04PioKjcgx4aVgxz5eefpJ7k3xJvVJM/IWD47x/mZba9y0JpElF3KPpkb/oC3l0Mxm8zy2WRrcpTb2ItD8I24vSbIkJP2jzHnrQs6DFJHnS2DmAOPyKLYswViCZ+uf+N1TznOnN5At4fYOmmxRt8MiPxIkyarXtJq4ikPInDPjGcEZKmPQDDsbetl2WkSWGHLe64FEihdGXWr9dZ3kd6KJno5LdufPgD46zvbcFO+K16+Udo0q3orxLxb6NNM=)]

This is expected to improve over time, but in general, we recommend having distinct "regions" in your app where it's one mode or another, and avoid mixed nesting as much as possible.

In the future, we may provide support tooling to enforce Vapor usage boundaries in codebases.

#### Feature Compatibility

By design, Vapor Mode supports a **subset** of existing Vue features. For the supported subset, we aim to deliver the exact same behavior per API specifications. At the same time, this means there are some features that are explicitly not supported in Vapor Mode:

- Options API
- `app.config.globalProperties`
- `getCurrentInstance()` returns `null` in Vapor components
- `@vue:xxx` per-element lifecycle events

Custom directives in Vapor also have a different interface:

```ts
type VaporDirective = (
  node: Element | VaporComponentInstance,
  value?: () => any,
  argument?: string,
  modifiers?: DirectiveModifiers,
) => (() => void) | void;
```

`value` is a reactive getter that returns the binding value. The user can set up reactive effects using `watchEffect` (auto released when component unmounts), and can optionally return a cleanup function. Example:

```ts
const MyDirective = (el, source) => {
  watchEffect(() => {
    el.textContent = source();
  });
  return () => console.log("cleanup");
};
```

#### Behavior Consistency

Vapor Mode attempts to match VDOM Mode behavior as much as possible, but there could still be minor behavior inconsistencies in edge cases due to how fundamentally different the two rendering modes are. In general, we do not consider a minor inconsistency to be breaking change unless the behavior has previously been documented.

# [3.6.0-alpha.7](https://github.com/vuejs/core/compare/v3.6.0-alpha.6...v3.6.0-alpha.7) (2025-12-12)

### Bug Fixes

- **hmr:** handle reload for template-only components switching between vapor and vdom ([bfd4f18](https://github.com/vuejs/core/commit/bfd4f1887a458316bedd0f23e52d9ca87aa521ed))
- **hmr:** refactor scope cleanup to use reset method for stale effects management ([918b50f](https://github.com/vuejs/core/commit/918b50fd5f9e88132248c75688586158bc621536))
- **hmr:** track original `__vapor` state during component mode switching ([#14187](https://github.com/vuejs/core/issues/14187)) ([158e706](https://github.com/vuejs/core/commit/158e706e48ea2d16d4e4dca19adb73a55c4bf883))
- **runtime-vapor:** enable injection from VDOM parent to slotted Vapor child ([#14167](https://github.com/vuejs/core/issues/14167)) ([2f0676f](https://github.com/vuejs/core/commit/2f0676f1ed38d8e132b8bea33ca15bf49338dfed))
- **runtime-vapor:** track and restore slot owner context for DynamicFragment rendering ([#14193](https://github.com/vuejs/core/issues/14193)) ([79aa9db](https://github.com/vuejs/core/commit/79aa9dbf68a59585ca9593d60efaa719bb91b3d5)), closes [#14192](https://github.com/vuejs/core/issues/14192)
- **runtime-vapor:** use computed to cache the result of dynamic slot function to avoid redundant calls. ([#14176](https://github.com/vuejs/core/issues/14176)) ([92c2d8c](https://github.com/vuejs/core/commit/92c2d8ccbb643397ab95741d24f2dd0513c3a402))

### Features

- **runtime-vapor:** implement `defineVaporCustomElement` type inference ([#14183](https://github.com/vuejs/core/issues/14183)) ([6de8f68](https://github.com/vuejs/core/commit/6de8f689a6b3407c2ae1ad2e2362fcfd8be1d938))
- **runtime-vapor:** implement `defineVaporComponent` type inference ([#13831](https://github.com/vuejs/core/issues/13831)) ([9d9efd4](https://github.com/vuejs/core/commit/9d9efd493ebc59be8ae3969148ce4a26ce53b413))

# [3.6.0-alpha.6](https://github.com/vuejs/core/compare/v3.6.0-alpha.5...v3.6.0-alpha.6) (2025-12-04)

### Bug Fixes

- **compiler-vapor:** enhance v-slot prop destructuring support ([#14165](https://github.com/vuejs/core/issues/14165)) ([5db15cf](https://github.com/vuejs/core/commit/5db15cfe5e09faef0d9c1889e964465ad0da9ded))
- **compiler-vapor:** only apply v-on key modifiers to keyboard events ([#14136](https://github.com/vuejs/core/issues/14136)) ([8e83197](https://github.com/vuejs/core/commit/8e83197bc7068b8217af92de41ed3fd920e91b80))
- **compiler-vapor:** prevent `_camelize` from receiving nullish value for dynamic `v-bind` keys with `.camel` modifier. ([#14138](https://github.com/vuejs/core/issues/14138)) ([313d172](https://github.com/vuejs/core/commit/313d17278e24305f45432ddd5ff054f79fe72e00))
- **compiler-vapor:** prevent nested components from inheriting parent slots ([#14158](https://github.com/vuejs/core/issues/14158)) ([0668ea3](https://github.com/vuejs/core/commit/0668ea3c87e53e2c5601f1ac32acae9c0111bf0a))
- **compiler-vapor:** support merging multiple event handlers on components ([#14137](https://github.com/vuejs/core/issues/14137)) ([f2152d2](https://github.com/vuejs/core/commit/f2152d2dec0c8cc5dafa4b7d2a7af3e396431144))
- **KeepAlive:** correct condition for caching inner blocks to handle null cases ([71e2495](https://github.com/vuejs/core/commit/71e2495e468d21b37d7b57c3013be9da3ce59c5b))
- **KeepAlive:** remove unnecessary null check in getInnerBlock call ([50602ec](https://github.com/vuejs/core/commit/50602eca5a67150ac6feb079b2f5876e27e83f3c))
- **runtime-vapor:** add dev-only warning for non-existent property access during render ([#14162](https://github.com/vuejs/core/issues/14162)) ([9bef3be](https://github.com/vuejs/core/commit/9bef3be1bf6550e0d7f6fc5c72027a3777613aed))
- **runtime-vapor:** expose raw setup state to devtools via `devtoolsRawSetupState` ([0ab7e1b](https://github.com/vuejs/core/commit/0ab7e1bc8634d9be5b54cb59574f7032c5ec3bb6))
- **templateRef:** prevent duplicate onScopeDispose registrations for dynamic template refs ([#14161](https://github.com/vuejs/core/issues/14161)) ([750e7cd](https://github.com/vuejs/core/commit/750e7cd47c6381419883af8d07c8b91971a546cb))
- **TransitionGroup:** simplify dev-only warning condition for unkeyed children ([e70ca5d](https://github.com/vuejs/core/commit/e70ca5da5ed158e1b23f5544cbe22acb946d8cf9))

### Features

- **runtime-vapor:** support attrs fallthrough ([#14144](https://github.com/vuejs/core/issues/14144)) ([53ab5d5](https://github.com/vuejs/core/commit/53ab5d52716a9842d4505c8bb4322fb08cb42a83))
- **runtime-vapor:** support custom directives on vapor components ([#14143](https://github.com/vuejs/core/issues/14143)) ([e405557](https://github.com/vuejs/core/commit/e4055574072ce1e28e249b96c417d87fe67b5c80))
- **suspense:** support rendering of Vapor components ([#14157](https://github.com/vuejs/core/issues/14157)) ([0dcc98f](https://github.com/vuejs/core/commit/0dcc98fb3afaca4a1e4a58d01d3dfbc2d9676b5c))
- **vapor:** implement `v-once` support for slot outlets ([#14141](https://github.com/vuejs/core/issues/14141)) ([498ce69](https://github.com/vuejs/core/commit/498ce69a58fa0c2dfca0881e091a398597846408))

# [3.6.0-alpha.5](https://github.com/vuejs/core/compare/v3.6.0-alpha.4...v3.6.0-alpha.5) (2025-11-25)

### Bug Fixes

- **compiler-vapor:** handle `TSNonNullExpression` and improve expression processing ([#14097](https://github.com/vuejs/core/issues/14097)) ([092c73a](https://github.com/vuejs/core/commit/092c73ae28486ca8746fdcef2da41f4fdd8c73f9))
- **compiler-vapor:** improve expression caching for shared member roots ([#14132](https://github.com/vuejs/core/issues/14132)) ([25ec4f4](https://github.com/vuejs/core/commit/25ec4f43065c3ade0e5b899a2675c12666cfffbf))
- **compiler-vapor:** prevent duplicate processing of member expressions in expression analysis ([#14105](https://github.com/vuejs/core/issues/14105)) ([35d135e](https://github.com/vuejs/core/commit/35d135ee14195f26257b46b8c46831dc9facc724))
- **runtime-vapor:** prevent infinite recursion in `vShow`'s `setDisplay` when handling Vapor components. ([005ba04](https://github.com/vuejs/core/commit/005ba04c343d5546689d3cd2b1b3515a0d69236a))
- **vapor:** more accurate fallthrough attr support ([#13972](https://github.com/vuejs/core/issues/13972)) ([584f25f](https://github.com/vuejs/core/commit/584f25f7a89671c0510d4ccc84b7716ba5d58181))
- **runtime-vapor:** prevent fragment `updated` hooks from running before the fragment is mounted. ([#14123](https://github.com/vuejs/core/issues/14123)) ([b07fa60](https://github.com/vuejs/core/commit/b07fa60d5f723c2f84c3840f9e05768c89c2fd11))

### Features

- **vapor:** support `v-bind()` in CSS ([#12621](https://github.com/vuejs/core/issues/12621)) ([b9dca57](https://github.com/vuejs/core/commit/b9dca57c205be99d08690ab24d3c5420ec166f85))

# [3.6.0-alpha.4](https://github.com/vuejs/core/compare/v3.6.0-alpha.3...v3.6.0-alpha.4) (2025-11-14)

### Bug Fixes

- **compiler-vapor:** handle boolean as constant node ([#13994](https://github.com/vuejs/core/issues/13994)) ([c1f2289](https://github.com/vuejs/core/commit/c1f228913b5849ea8a548313c9c0603ccf07d6af))
- **compiler-vapor:** handle numbers as static text ([#13957](https://github.com/vuejs/core/issues/13957)) ([4b9399a](https://github.com/vuejs/core/commit/4b9399ae8243abda99cd73dfdb178887284c69d6))
- **compiler-vapor:** wrap event handler in parentheses for TSExpression ([#14061](https://github.com/vuejs/core/issues/14061)) ([0f4edb4](https://github.com/vuejs/core/commit/0f4edb47cbab64c304d79b7565985c02dec877b6))
- **runtime-dom:** useCssModule vapor support ([#13711](https://github.com/vuejs/core/issues/13711)) ([abe8fc2](https://github.com/vuejs/core/commit/abe8fc29e493e1e5f7bd92df4c26b5ca835526be))
- **runtime-vapor:** force defer mount when teleport has insertion state ([#14049](https://github.com/vuejs/core/issues/14049)) ([b005811](https://github.com/vuejs/core/commit/b005811f65016b199b5bc426e67cd9d8b825a3f7))
- **runtime-vapor:** preserve correct parent instance for slotted content ([#14095](https://github.com/vuejs/core/issues/14095)) ([fe3a998](https://github.com/vuejs/core/commit/fe3a998b4182ef5712c8dddd0ba9459d86ce818c))
- **transition-group:** support reusable transition group ([#14077](https://github.com/vuejs/core/issues/14077)) ([171f3f5](https://github.com/vuejs/core/commit/171f3f56947d668072e6a811b4b1f1c045f6ea1d))
- **vapor:** v-model and v-model:model co-usage ([#13070](https://github.com/vuejs/core/issues/13070)) ([bf2d2b2](https://github.com/vuejs/core/commit/bf2d2b2fde3315c575628a7462a0397c8b49d076))

### Features

- **compiler-vapor:** handle asset imports ([#13630](https://github.com/vuejs/core/issues/13630)) ([7d4ab91](https://github.com/vuejs/core/commit/7d4ab91e9cac5dc177f1a55ac1137246fee9407c))
- **vapor:** implement defineVaporCustomElement ([#14017](https://github.com/vuejs/core/issues/14017)) ([615db5e](https://github.com/vuejs/core/commit/615db5e95986c6fedfa7936c3c3bb71dc87bf1e6))
- **runtime-vapor:** dynamic component fallback work with dynamic slots ([#14064](https://github.com/vuejs/core/issues/14064)) ([f4b3613](https://github.com/vuejs/core/commit/f4b3613f66d4604186e3008231a44b68196a45c7))
- **vapor:** support svg and MathML ([#13703](https://github.com/vuejs/core/issues/13703)) ([f0d0cfd](https://github.com/vuejs/core/commit/f0d0cfd1d48a61ea5f5e094f6546272a758363c9))
- **vapor:** dom event error handling ([#13769](https://github.com/vuejs/core/issues/13769)) ([d2eebe4](https://github.com/vuejs/core/commit/d2eebe45a87e8af2c19f4e2792d8aff0fb0fff24))

# [3.6.0-alpha.3](https://github.com/vuejs/core/compare/v3.6.0-alpha.2...v3.6.0-alpha.3) (2025-11-06)

### Bug Fixes

- **compiler-vapor:** adjust children generation order for hydration ([#13729](https://github.com/vuejs/core/issues/13729)) ([248b394](https://github.com/vuejs/core/commit/248b394e15d20f3f9a6195833a0b93f97b27916d))
- **compiler-vapor:** escape html for safer template output ([#13919](https://github.com/vuejs/core/issues/13919)) ([3c31b71](https://github.com/vuejs/core/commit/3c31b71abcee08d913582a71fca665a3e7e8c298))
- **compiler-vapor:** treat template v-for with single component child as component ([#13914](https://github.com/vuejs/core/issues/13914)) ([3b5e13c](https://github.com/vuejs/core/commit/3b5e13c7eba5a7dddc33aa725ceaa775faff6fff))
- **hmr:** properly stop render effects during hmr re-render ([#14023](https://github.com/vuejs/core/issues/14023)) ([34c6ebf](https://github.com/vuejs/core/commit/34c6ebfd7a226e0c83fe16317b096dbcba6973c3))
- **runtime-vapor:** sync parent component block reference during HMR reload ([#13866](https://github.com/vuejs/core/issues/13866)) ([b65a6b8](https://github.com/vuejs/core/commit/b65a6b869e25846716960eb25b0a6c5b8ae5a429))
- **runtime-vapor:** apply v-show to vdom child ([#13767](https://github.com/vuejs/core/issues/13767)) ([def21b6](https://github.com/vuejs/core/commit/def21b67800abdaffabb7314732e74538119e263)), closes [#13765](https://github.com/vuejs/core/issues/13765)
- **runtime-vapor:** fix readonly warning when useTemplateRef has same variable name as template ref ([#13672](https://github.com/vuejs/core/issues/13672)) ([e56997f](https://github.com/vuejs/core/commit/e56997f0d5eda6f8c15a628f8ddb6d838ecc6200)), closes [#13665](https://github.com/vuejs/core/issues/13665)
- **runtime-vapor:** handle vapor attrs fallthrough to vdom component ([#13551](https://github.com/vuejs/core/issues/13551)) ([5ce227b](https://github.com/vuejs/core/commit/5ce227bd22494e6910116e04a9d57eebeb2eda5a))
- **runtime-vapor:** pass plain object props to createVNode during vdom interop ([#13382](https://github.com/vuejs/core/issues/13382)) ([6c50e20](https://github.com/vuejs/core/commit/6c50e20332a9f4807ec41de70694492117f8a965)), closes [#14027](https://github.com/vuejs/core/issues/14027)
- **runtime-vapor:** properly handle consecutive prepend operations with insertionState ([#13558](https://github.com/vuejs/core/issues/13558)) ([6a801de](https://github.com/vuejs/core/commit/6a801de36bb9ad1cad5b224127b218643ee3259d)), closes [#13764](https://github.com/vuejs/core/issues/13764)
- **runtime-vapor:** properly handle fast remove in keyed diff ([07fd7e4](https://github.com/vuejs/core/commit/07fd7e4d418c48502f572d77bee0384fb44aba40))
- **runtime-vapor:** remove v-cloak and add data-v-app after app mount ([#14035](https://github.com/vuejs/core/issues/14035)) ([172cb8b](https://github.com/vuejs/core/commit/172cb8b1a1508de5a2d0cf33aba347b08a0aa958))
- **runtime-vapor:** resolve multiple vFor rendering issues ([#13714](https://github.com/vuejs/core/issues/13714)) ([348ffaf](https://github.com/vuejs/core/commit/348ffafbc67b684249a576ae66b7f626abe99ae7))
- **runtime-vapor:** setting innerHTML should go through trusted types ([#13825](https://github.com/vuejs/core/issues/13825)) ([23bc91c](https://github.com/vuejs/core/commit/23bc91ca599ba206f3b0d7a5c24b4fa3436cf0f3))
- **runtime-vapor:** setting innerHTML should go through trusted types ([#14000](https://github.com/vuejs/core/issues/14000)) ([a3453e3](https://github.com/vuejs/core/commit/a3453e31da629223e641398e872c38b109bb40ad))
- **runtime-vapor:** avoid unnecessary block movement in renderList ([#13722](https://github.com/vuejs/core/issues/13722)) ([c4f41ee](https://github.com/vuejs/core/commit/c4f41ee75053916f774764b6430fbdf3735494b2))
- **runtime-core:** handle next host node for vapor component ([#13823](https://github.com/vuejs/core/issues/13823)) ([96ca3b0](https://github.com/vuejs/core/commit/96ca3b02438fe78186b79c90e8636a3a3f43d29b)), closes [#13824](https://github.com/vuejs/core/issues/13824)

### Features

- **compiler-vapor:** support keys and nonKeys modifier for component event ([#13053](https://github.com/vuejs/core/issues/13053)) ([a697871](https://github.com/vuejs/core/commit/a69787187ed4e85ab9c3fa10d92bbaef92b54bdc))
- **hydration:** hydrate vapor async component ([#14003](https://github.com/vuejs/core/issues/14003)) ([1e1e13a](https://github.com/vuejs/core/commit/1e1e13a64e6d29d0ab3858fce68a14e85d110aae))
- **hydration:** hydrate VaporTeleport ([#14002](https://github.com/vuejs/core/issues/14002)) ([a886dfc](https://github.com/vuejs/core/commit/a886dfc4d2889d196705e0c98d2663dc9cacdcdb))
- **hydration:** hydrate VaporTransition ([#14001](https://github.com/vuejs/core/issues/14001)) ([f1fcada](https://github.com/vuejs/core/commit/f1fcada83fde0d02494cfc3a7ab0934e8d468e4e))
- **runtime-vapor:** add support for async components in VaporKeepAlive ([#14040](https://github.com/vuejs/core/issues/14040)) ([e4b147a](https://github.com/vuejs/core/commit/e4b147a24fb64a258f3372de299a2b8486bb8e21))
- **runtime-vapor:** add support for v-once ([#13459](https://github.com/vuejs/core/issues/13459)) ([ff5a06c](https://github.com/vuejs/core/commit/ff5a06cf5dd6962e157a68be87166e82e1c58b31))
- **runtime-vapor:** add withVaporCtx helper to manage currentInstance context in slot blocks ([#14007](https://github.com/vuejs/core/issues/14007)) ([d381c2f](https://github.com/vuejs/core/commit/d381c2f804d914394644406bb96ef6c7e3dccc57))
- **runtime-vapor:** v-html and v-text work with component ([#13496](https://github.com/vuejs/core/issues/13496)) ([7870fc0](https://github.com/vuejs/core/commit/7870fc08a148c4a1e7ac60e7bdc759b56e589de5))
- **runtime-vapor:** vapor transition work with vapor async component ([#14053](https://github.com/vuejs/core/issues/14053)) ([0f4d7fb](https://github.com/vuejs/core/commit/0f4d7fbf6d557523e6e74269cd5c5539f3499107))
- **runtime-vapor:** vapor transition work with vapor keep-alive ([#14050](https://github.com/vuejs/core/issues/14050)) ([c6bbc4a](https://github.com/vuejs/core/commit/c6bbc4a75ec37c94a85716840583043b0532c4ac))
- **runtime-vapor:** vapor transition work with vapor teleport ([#14047](https://github.com/vuejs/core/issues/14047)) ([d14c5a2](https://github.com/vuejs/core/commit/d14c5a2322c555a64483dba44d99c45a534026a5))
- **vapor:** defineVaporAsyncComponent ([#13059](https://github.com/vuejs/core/issues/13059)) ([6ec403f](https://github.com/vuejs/core/commit/6ec403f09795fad0a061bf360479b6eccc435c5f))
- **vapor:** forwarded slots ([#13408](https://github.com/vuejs/core/issues/13408)) ([2182e88](https://github.com/vuejs/core/commit/2182e88e1bb835ebd5f0ed87d1c759f1e81e02b3))
- **vapor:** hydration ([#13226](https://github.com/vuejs/core/issues/13226)) ([d1d35cb](https://github.com/vuejs/core/commit/d1d35cbcea47a0878153b5d08b364dd57054b5b9))
- **vapor:** set scopeId ([#14004](https://github.com/vuejs/core/issues/14004)) ([5bdcd81](https://github.com/vuejs/core/commit/5bdcd81ad63c769d7430423f7bd83c681d30e6e0))
- **vapor:** template ref vdom interop ([#13323](https://github.com/vuejs/core/issues/13323)) ([436eda7](https://github.com/vuejs/core/commit/436eda776395b2ff473057652bc3a6bef2991c1e))
- **vapor:** vapor keepalive ([#13186](https://github.com/vuejs/core/issues/13186)) ([35475c0](https://github.com/vuejs/core/commit/35475c0c2b08546858d00684a8f91923c0d1f748))
- **vapor:** vapor teleport ([#13082](https://github.com/vuejs/core/issues/13082)) ([7204cb6](https://github.com/vuejs/core/commit/7204cb614eb8f04b96d6f7099566ceb9637e1026))
- **vapor:** vapor transition + transition-group ([#12962](https://github.com/vuejs/core/issues/12962)) ([bba328a](https://github.com/vuejs/core/commit/bba328adf5b448b75a975e1195cbc088d333939f))

# [3.6.0-alpha.2](https://github.com/vuejs/core/compare/v3.6.0-alpha.1...v3.6.0-alpha.2) (2025-07-18)

### Bug Fixes

- **compiler-vapor:** handle empty interpolation ([#13592](https://github.com/vuejs/core/issues/13592)) ([d1f2915](https://github.com/vuejs/core/commit/d1f2915cfe7915fa73624485ff3dd443176a31a9))
- **compiler-vapor:** handle special characters in cached variable names ([#13626](https://github.com/vuejs/core/issues/13626)) ([a5e106d](https://github.com/vuejs/core/commit/a5e106d96eb17d73c8673e826393c910d5594a2f))
- **compiler-vapor:** selectors was not initialized in time when the initial value of createFor source was not empty ([#13642](https://github.com/vuejs/core/issues/13642)) ([f04c9c3](https://github.com/vuejs/core/commit/f04c9c342d398c11111c873143dc437f588578ee))
- **reactivity:** allow collect effects in EffectScope ([#13657](https://github.com/vuejs/core/issues/13657)) ([b9fb79a](https://github.com/vuejs/core/commit/b9fb79a1fd099b67e01c5fe5941551c0da3a0cae)), closes [#13656](https://github.com/vuejs/core/issues/13656)
- **reactivity:** remove link check to align with 3.5 ([#13654](https://github.com/vuejs/core/issues/13654)) ([3cb27d1](https://github.com/vuejs/core/commit/3cb27d156f6a30e8f950616a53a3726519eaf216)), closes [#13620](https://github.com/vuejs/core/issues/13620)
- **runtime-core:** use \_\_vapor instead of vapor to identify Vapor components ([#13652](https://github.com/vuejs/core/issues/13652)) ([ad21b1b](https://github.com/vuejs/core/commit/ad21b1b7e96bc894f5df0d95fbd77c9ba6b15c2e))
- **runtime-vapor:** component emits vdom interop ([#13498](https://github.com/vuejs/core/issues/13498)) ([d95fc18](https://github.com/vuejs/core/commit/d95fc186c26e81345cd75037c3c1304b0eae13b4))
- **runtime-vapor:** handle v-model vdom interop error ([#13643](https://github.com/vuejs/core/issues/13643)) ([2be828a](https://github.com/vuejs/core/commit/2be828a0c165c7f1533ace0bd81fba43a2af16d6))
- **runtime-vapor:** remove access globalProperties warning ([#13609](https://github.com/vuejs/core/issues/13609)) ([fca74b0](https://github.com/vuejs/core/commit/fca74b00a86c6039aa05591618539a77aaa72daf))

# [3.6.0-alpha.1](https://github.com/vuejs/core/compare/v3.5.17...v3.6.0-alpha.1) (2025-07-12)

### Features

- **vapor mode** ([#12359](https://github.com/vuejs/core/issues/12359)) ([bfe5ce3](https://github.com/vuejs/core/commit/bfe5ce309c6fc16bb49cca78e141862bc12708ac))

  Please see [About Vapor Mode](#about-vapor-mode) section below for details.

### Performance Improvements

- **reactivity:** refactor reactivity core by porting [alien-signals](https://github.com/stackblitz/alien-signals) ([#12349](https://github.com/vuejs/core/issues/12349)) ([313dc61](https://github.com/vuejs/core/commit/313dc61bef59e6869aaec9b5ea47c0bf9044a3fc))

### Bug Fixes

- **css-vars:** nullish v-bind in style should not lead to unexpected inheritance ([#12461](https://github.com/vuejs/core/issues/12461)) ([c85f1b5](https://github.com/vuejs/core/commit/c85f1b5a132eb8ec25f71b250e25e65a5c20964f)), closes [#12434](https://github.com/vuejs/core/issues/12434) [#12439](https://github.com/vuejs/core/issues/12439) [#7474](https://github.com/vuejs/core/issues/7474) [#7475](https://github.com/vuejs/core/issues/7475)
- **reactivity:** ensure multiple effectScope `on()` and `off()` calls maintains correct active scope ([#12641](https://github.com/vuejs/core/issues/12641)) ([679cbdf](https://github.com/vuejs/core/commit/679cbdf4806cf8c325098f2b579abab60fffb1bb))
- **reactivity:** queuing effects in an array ([#13078](https://github.com/vuejs/core/issues/13078)) ([826550c](https://github.com/vuejs/core/commit/826550cd629c59dd91aeb5abdbe101a483497358))
- **reactivity:** toRefs should be allowed on plain objects ([ac43b11](https://github.com/vuejs/core/commit/ac43b118975b17d7ce7d9e6886f8806af11bee55))
- **scheduler:** improve error handling in job flushing ([#13587](https://github.com/vuejs/core/issues/13587)) ([94b2ddc](https://github.com/vuejs/core/commit/94b2ddc6f97170f4169d9d81b963c6bcaab08be2))
- **scheduler:** recover nextTick from error in post flush cb ([2bbb6d2](https://github.com/vuejs/core/commit/2bbb6d2fc56896e64a32b4421822d12bde2bb6e8))

### About Vapor Mode

Vapor Mode is a new compilation mode for Vue Single-File Components (SFC) with the goal of reducing baseline bundle size and improved performance. It is 100% opt-in, and supports a subset of existing Vue APIs with mostly identical behavior.

Vapor Mode has demonstrated the same level of performance with Solid and Svelte 5 in [3rd party benchmarks](https://github.com/krausest/js-framework-benchmark).

#### General Stability Notes

Vapor Mode is available starting in Vue 3.6 alpha. Please note it is still incomplete and unstable during the alpha phase. The current focus is making it available for wider stability and compatibility testing. For now, we recommend using it for the following cases:

- Partial usage in existing apps, e.g. implementing a perf-sensitive sub page in Vapor Mode.
- Build small new apps entirely in Vapor Mode.

We do not recommend migrating existing components to Vapor Mode yet.

#### Pending Features

Things that do not work in this version yet:

- SSR hydration\* (which means it does not work with Nuxt yet)
- Async Component\*
- Transition\*
- KeepAlive\*
- Suspense

Features marked with \* have pending PRs which will be merged during the alpha phase.

#### Opting in to Vapor Mode

Vapor Mode only works for Single File Components using `<script setup>`. To opt-in, add the `vapor` attribute to `<script setup>`:

```vue
<script setup vapor>
// ...
</script>
```

Vapor Mode components are usable in two scenarios:

1. Inside a Vapor app instance create via `createVaporApp`. Apps created this way avoids pulling in the Virtual DOM runtime code and allows bundle baseline size to be drastically reduced.

2. To use Vapor components in a VDOM app instance created via `createApp`, the `vaporInteropPlugin` must be installed:

   ```js
   import { createApp, vaporInteropPlugin } from "vue";
   import App from "./App.vue";

   createApp(App)
     .use(vaporInteropPlugin) // enable vapor interop
     .mount("#app");
   ```

   A Vapor app instance can also install `vaporInteropPlugin` to allow vdom components to be used inside, but it will pull in the vdom runtime and offset the benefits of a smaller bundle.

#### VDOM Interop Limitations

When the interop plugin is installed, Vapor and non-Vapor components can be nested inside each other. This currently covers standard props, events, and slots usage, but does not yet account for all possible edge cases. For example, there will most likely still be rough edges when using a VDOM-based component library in Vapor Mode.

This is expected to improve over time, but in general, we recommend having distinct "regions" in your app where it's one mode or another, and avoid mixed nesting as much as possible.

In the future, we may provide support tooling to enforce Vapor usage boundaries in codebases.

#### Feature Compatibility

By design, Vapor Mode supports a **subset** of existing Vue features. For the supported subset, we aim to deliver the exact same behavior per API specifications. At the same time, this means there are some features that are explicitly not supported in Vapor Mode:

- Options API
- `app.config.globalProperties`
- `getCurrentInstance()` returns `null` in Vapor components
- Implicit instance properties like `$slots` and `$props` are not available in Vapor template expressions
- `@vue:xxx` per-element lifecycle events

Custom directives in Vapor also have a different interface:

```ts
type VaporDirective = (
  node: Element | VaporComponentInstance,
  value?: () => any,
  argument?: string,
  modifiers?: DirectiveModifiers,
) => (() => void) | void;
```

`value` is a reactive getter that returns the binding value. The user can set up reactive effects using `watchEffect` (auto released when component unmounts), and can optionally return a cleanup function. Example:

```ts
const MyDirective = (el, source) => {
  watchEffect(() => {
    el.textContent = source();
  });
  return () => console.log("cleanup");
};
```

#### Behavior Consistency

Vapor Mode attempts to match VDOM Mode behavior as much as possible, but there could still be minor behavior inconsistencies in edge cases due to how fundamentally different the two rendering modes are. In general, we do not consider a minor inconsistency to be breaking change unless the behavior has previously been documented.

## Previous Changelogs

### 3.5.x (2024-04-29 - 2025-06-18)

See [3.5 changelog](./changelogs/CHANGELOG-3.5.md)

### 3.4.x (2023-10-28 - 2024-08-15)

See [3.4 changelog](./changelogs/CHANGELOG-3.4.md)

### 3.3.x (2023-02-05 - 2023-12-29)

See [3.3 changelog](./changelogs/CHANGELOG-3.3.md)

### 3.2.x (2021-07-16 - 2023-02-02)

See [3.2 changelog](./changelogs/CHANGELOG-3.2.md)

### 3.1.x (2021-05-08 - 2021-07-16)

See [3.1 changelog](./changelogs/CHANGELOG-3.1.md)

### 3.0.x (2019-12-20 - 2021-04-01)

See [3.0 changelog](./changelogs/CHANGELOG-3.0.md)
