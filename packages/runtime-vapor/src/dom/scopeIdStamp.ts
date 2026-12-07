export function setElementScopeIds(el: Element, scopeIds: string[]): void {
  for (let i = 0; i < scopeIds.length; i++) {
    el.setAttribute(scopeIds[i], '')
  }
}

export function setElementScopeIdsDeep(el: Element, scopeIds: string[]): void {
  setElementScopeIds(el, scopeIds)
  let child = el.firstElementChild
  while (child) {
    setElementScopeIdsDeep(child, scopeIds)
    child = child.nextElementSibling
  }
}
