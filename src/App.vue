<template>
  <NavBar />
  <router-view />
</template>

<style>
#app {
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

body {
  background-color: #1e1e1e;
  min-height: 100vh;
}

body.is-fullscreen .navbar-container {
  display: none !important;
}
</style>

<script>
import NavBar from "@/components/NavBar.vue";
export default {
  components: { NavBar },
};
</script>
