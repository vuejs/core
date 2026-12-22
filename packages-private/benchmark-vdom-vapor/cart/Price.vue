<script setup>
import { computed } from 'vue'

const props = defineProps({
  amount: Number,
  currency: { type: String, default: 'USD' },
})
const price = computed(() =>
  props.currency === 'EUR' ? props.amount * 0.9 : props.amount,
)
</script>

<template>
  <output>{{ currency }} {{ price.toFixed(2) }}</output>
</template>
