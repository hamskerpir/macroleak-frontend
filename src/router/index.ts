import { createRouter, createWebHistory } from 'vue-router'
import FeedView from '../views/FeedView.vue'
import MacroDeskView from '../views/MacroDeskView.vue'
import ThemeView from '../views/ThemeView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'feed',
      component: FeedView,
    },
    {
      path: '/desk',
      name: 'desk',
      component: MacroDeskView,
    },
    {
      path: '/usage',
      name: 'usage',
      component: () => import('../views/UsageView.vue'),
    },
    {
      path: '/theme',
      name: 'theme',
      component: ThemeView,
    },
  ],
})

export default router
