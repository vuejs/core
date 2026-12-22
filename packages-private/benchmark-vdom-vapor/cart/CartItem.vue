<script setup>
import Price from './Price.vue'

defineProps({
  name: String,
  quantity: Number,
  price: Number,
  currency: String,
})
const emit = defineEmits(['increment', 'remove'])
</script>

<template>
  <li>
    <span>{{ name }}</span>
    <button class="increment" @click="emit('increment')">
      {{ quantity }} +
    </button>
    <Price :amount="quantity * price" :currency="currency" />
    <button class="remove" @click="emit('remove')">Remove</button>
  </li>
</template>
