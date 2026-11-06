import { createRouter, createWebHistory } from 'vue-router'
import MacroDeskView from '../views/MacroDeskView.vue'
import ThemeView from '../views/ThemeView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: MacroDeskView,
    },
    {
      path: '/theme',
      name: 'theme',
      component: ThemeView,
    },
  ],
})

export default router
