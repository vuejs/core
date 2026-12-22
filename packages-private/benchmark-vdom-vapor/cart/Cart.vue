<script setup>
import { computed, ref } from 'vue'
import CartItem from './CartItem.vue'
import Price from './Price.vue'

const props = defineProps({ items: Array })
const items = ref(props.items.map(item => ({ ...item, quantity: 1 })))
const currency = ref('USD')
const total = computed(() =>
  items.value.reduce((sum, item) => sum + item.price * item.quantity, 0),
)
</script>

<template>
  <section>
    <button @click="currency = currency === 'USD' ? 'EUR' : 'USD'">
      Change currency
    </button>
    <ul>
      <CartItem
        v-for="(item, index) in items"
        :key="item.id"
        :name="item.name"
        :quantity="item.quantity"
        :price="item.price"
        :currency="currency"
        @increment="item.quantity++"
        @remove="items.splice(index, 1)"
      />
    </ul>
    <footer>Total <Price :amount="total" :currency="currency" /></footer>
  </section>
</template>
