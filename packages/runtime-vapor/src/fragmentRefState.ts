// Slot outlets and dynamic components can both be fragment ref targets.
export let isFragmentRefEnabled = false

export function enableFragmentRef(): void {
  isFragmentRefEnabled = true
}
