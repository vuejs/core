// Set when applyVShow is used so v-show transition hooks in block.ts and
// Transition.ts tree-shake completely in apps without v-show.
export let isVShowEnabled = false

export function enableVShow(): void {
  isVShowEnabled = true
}
