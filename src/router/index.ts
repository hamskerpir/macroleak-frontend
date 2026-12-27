import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'desk',
      component: () => import('../views/MacroDeskView.vue'),
      meta: { title: 'Workbench' },
    },
    {
      path: '/desk',
      redirect: (to) => ({ path: '/', query: to.query }),
    },
    {
      path: '/countries',
      name: 'countries',
      component: () => import('../views/CountryDossierView.vue'),
      meta: { title: 'Sovereign Dossier & Peer Matrix' },
    },
    {
      path: '/models',
      name: 'models',
      component: () => import('../views/ModelLabView.vue'),
      meta: { title: 'Econometric Model Lab' },
    },
    {
      path: '/lab',
      name: 'lab',
      component: () => import('../views/HypothesisLabView.vue'),
      meta: { title: 'Hypothesis & Vintages Lab' },
    },
    {
      path: '/dossier',
      name: 'dossier',
      component: () => import('../views/DossierView.vue'),
      meta: { title: 'Research Dossier' },
    },
    {
      path: '/feed',
      name: 'feed',
      component: () => import('../views/FeedView.vue'),
      meta: { title: 'Central bank feed' },
    },
    {
      path: '/reference',
      name: 'reference',
      component: () => import('../views/ReferenceView.vue'),
      meta: { title: 'Dataset & methodology reference' },
    },
    {
      path: '/usage',
      name: 'usage',
      component: () => import('../views/UsageView.vue'),
      meta: { title: 'Ops — Freshness, Cache & Reproducibility' },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('../views/NotFoundView.vue'),
      meta: { title: 'Page not found' },
    },
  ],
})

router.afterEach((to) => {
  const section = typeof to.meta.title === 'string' ? to.meta.title : null
  document.title = section ? `${section} — Macroleak` : 'Macroleak'
})

export default router
