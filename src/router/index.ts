import { createRouter, createWebHistory } from 'vue-router'
import MacroDeskView from '../views/MacroDeskView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'desk',
      component: MacroDeskView,
      meta: { title: 'Workbench' },
    },
    {
      path: '/desk',
      redirect: (to) => ({ path: '/', query: to.query }),
    },
    {
      path: '/feed',
      name: 'feed',
      component: () => import('../views/FeedView.vue'),
      meta: { title: 'Central Bank Feed' },
    },
    {
      path: '/reference',
      name: 'reference',
      component: () => import('../views/ReferenceView.vue'),
      meta: { title: 'Dataset & Methodology Reference' },
    },
    {
      path: '/usage',
      name: 'usage',
      component: () => import('../views/UsageView.vue'),
      meta: { title: 'System Telemetry' },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('../views/NotFoundView.vue'),
      meta: { title: 'Not Found' },
    },
  ],
})

router.afterEach((to) => {
  const section = typeof to.meta.title === 'string' ? to.meta.title : null
  document.title = section ? `${section} · Macroleak` : 'Macroleak'
})

export default router
