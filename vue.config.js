const { defineConfig } = require("@vue/cli-service");
module.exports = defineConfig({
  transpileDependencies: true,
  lintOnSave: false,
  pwa: {
    workboxOptions: {
      exclude: [/\.gif$/, /\.webm$/, /\.mp4$/, /stations\.dat$/],
      runtimeCaching: [
        {
          urlPattern: /\/stations\.dat$/,
          handler: "NetworkFirst",
          options: {
            cacheName: "stations-data",
            networkTimeoutSeconds: 4,
            expiration: {
              maxEntries: 2,
              maxAgeSeconds: 24 * 60 * 60,
            },
          },
        },
      ],
    },
  },
});
