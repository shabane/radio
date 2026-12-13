import { createApp } from "vue";
import App from "./App.vue";
import router from "./router";
import "./assets/style.css";
import "./registerServiceWorker";

let Vue = createApp(App);
Vue.use(router);
Vue.mount("#app");
