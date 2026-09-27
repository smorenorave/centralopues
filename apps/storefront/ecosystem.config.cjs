module.exports = {
  apps: [{
    name: "centralopues-storefront",
    cwd: __dirname,
    script: require.resolve("next/dist/bin/next"),
    args: "start -p 3200",
    interpreter: process.execPath,
    env: {
      NODE_ENV: "production",
      NEXT_DIST_DIR: ".next-landing-shop-release",
      CENTRALOPUES_API_ORIGIN: "http://127.0.0.1:3100"
    },
    autorestart: true,
    restart_delay: 3000,
    max_restarts: 10
  }]
};
