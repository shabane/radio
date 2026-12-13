const { defineConfig } = require("@vue/cli-service");
module.exports = defineConfig({
  transpileDependencies: true,
  lintOnSave: false,
  pwa: {
    workboxOptions: {
      exclude: [/\.gif$/, /\.webm$/, /\.mp4$/],
    },
  },
});
