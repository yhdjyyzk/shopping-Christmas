import { createRouter, createWebHistory } from "vue-router";
import ShowcaseView from "../views/ShowcaseView.vue";

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: "/",
      name: "showcase",
      component: ShowcaseView,
    },
  ],
});

export default router;
