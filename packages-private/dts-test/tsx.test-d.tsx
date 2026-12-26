// TSX w/ defineComponent is tested in defineComponent.test-d.tsx
import {
  Fragment,
  KeepAlive,
  Suspense,
  Teleport,
  type VNode,
  useAttrs,
} from 'vue'
import { expectAssignable, expectType, type IsUnion } from './utils'

expectType<VNode>(<div />)
expectType<JSX.Element>(<div />)
expectType<JSX.Element>(<div id="foo" />)
expectType<JSX.Element>(<div>hello</div>)
expectType<JSX.Element>(<input value="foo" />)
expectType<JSX.Element>(<textarea value={null} />)

expectType<JSX.Element>(<input type="file" webkitdirectory />)
expectType<JSX.Element>(<input type="file" webkitdirectory={false} />)
// @ts-expect-error webkitdirectory is a boolean attribute
;<input type="file" webkitdirectory={1} />

// @ts-expect-error style css property validation
;<div style={{ unknown: 123 }} />

// allow array styles and nested array styles
expectType<JSX.Element>(<div style={[{ color: 'red' }]} />)
expectType<JSX.Element>(
  <div style={[{ color: 'red' }, [{ fontSize: '1em' }]]} />,
)

// allow undefined, string, object, array and nested array classes
expectType<JSX.Element>(<div class={undefined} />)
expectType<JSX.Element>(<div class={'foo'} />)
expectType<JSX.Element>(<div class={['foo', undefined, 'bar']} />)
expectType<JSX.Element>(<div class={[]} />)
expectType<JSX.Element>(<div class={['foo', ['bar'], [['baz']]]} />)
expectType<JSX.Element>(<div class={{ foo: true, bar: false, baz: true }} />)
expectType<JSX.Element>(<div class={{}} />)
expectType<JSX.Element>(
  <div class={['foo', ['bar'], { baz: true }, [{ qux: true }]]} />,
)
expectType<JSX.Element>(
  <div
    class={[
      { foo: false },
      { bar: 0 },
      { baz: -0 },
      { qux: '' },
      { quux: null },
      { corge: undefined },
      { grault: NaN },
    ]}
  />,
)
expectType<JSX.Element>(
  <div
    class={[
      { foo: true },
      { bar: 'not-empty' },
      { baz: 1 },
      { qux: {} },
      { quux: [] },
    ]}
  />,
)

// allow class/style passthrough from attrs
const attrs = useAttrs()
expectType<JSX.Element>(<div class={attrs.class} />)
expectType<JSX.Element>(<div style={attrs.style} />)

// @ts-expect-error invalid class value
;<div class={0} />

// #7955
expectType<JSX.Element>(<div style={[undefined, '', null, false]} />)

expectType<JSX.Element>(<div style={undefined} />)

expectType<JSX.Element>(<div style={null} />)

expectType<JSX.Element>(<div style={''} />)

expectType<JSX.Element>(<div style={false} />)

// @ts-expect-error
;<div style={[0]} />

// @ts-expect-error
;<div style={0} />

// @ts-expect-error unknown prop
;<div foo="bar" />

// allow key/ref on arbitrary element
expectType<JSX.Element>(<div key="foo" />)
expectType<JSX.Element>(<div ref="bar" />)

expectType<JSX.Element>(
  <input
    onInput={e => {
      // infer correct event type
      expectType<EventTarget | null>(e.target)
    }}
  />,
)

// allow promise and sync expression return types for native event listeners (#16337)
expectType<true>(
  {} as IsUnion<NonNullable<JSX.IntrinsicElements['button']['onClick']>>,
)
expectAssignable<
  Extract<
    NonNullable<JSX.IntrinsicElements['button']['onClick']>,
    (payload: MouseEvent) => Promise<unknown>
  >
>(async (_e: MouseEvent) => {})
expectType<JSX.Element>(
  <button
    onClick={async e => {
      expectType<MouseEvent>(e)
    }}
  />,
)
expectType<JSX.Element>(<button onClick={async () => 1} />)
expectType<JSX.Element>(<button onClick={() => 1} />)
const asyncClickHandler: (payload: MouseEvent) => Promise<void> =
  async () => {}
expectType<JSX.Element>(<button onClick={asyncClickHandler} />)
// @ts-expect-error wrong event payload type
;<button onClick={async (_e: KeyboardEvent) => {}} />

// built-in types
expectType<JSX.Element>(<Fragment />)
expectType<JSX.Element>(<Fragment key="1" />)

expectType<JSX.Element>(<Teleport to="#foo" />)
expectType<JSX.Element>(<Teleport to="#foo" key="1" />)

// @ts-expect-error
;<Teleport />
// @ts-expect-error
;<Teleport to={1} />

// KeepAlive
expectType<JSX.Element>(<KeepAlive include="foo" exclude={['a']} />)
expectType<JSX.Element>(<KeepAlive key="1" />)
// @ts-expect-error
;<KeepAlive include={123} />

// Suspense
expectType<JSX.Element>(<Suspense />)
expectType<JSX.Element>(<Suspense key="1" />)
expectType<JSX.Element>(
  <Suspense onResolve={() => {}} onFallback={() => {}} onPending={() => {}} />,
)
// @ts-expect-error
;<Suspense onResolve={123} />

// svg
expectType<JSX.Element>(
  <svg
    xmlnsXlink="http://www.w3.org/1999/xlink"
    xmlns="http://www.w3.org/2000/svg"
  />,
)
// details
expectType<JSX.Element>(<details name="details" />)

// dialog
expectType<JSX.Element>(<dialog closedby="any" />)
expectType<JSX.Element>(<dialog closedby="closerequest" />)
expectType<JSX.Element>(<dialog closedby="none" />)
expectType<JSX.Element>(<dialog closedby={undefined} />)
// @ts-expect-error invalid dialog close behavior
;<dialog closedby="invalid" />
// @ts-expect-error closedby is an enumerated attribute, not a boolean attribute
;<dialog closedby />

// aria-description
expectType<JSX.Element>(<div aria-description="A description" />)
expectType<JSX.Element>(<div aria-description={undefined} />)
// @ts-expect-error aria-description must be a string
;<div aria-description={123} />
