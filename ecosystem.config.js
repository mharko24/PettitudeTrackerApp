module.exports = {
  apps: [
    {
      name: 'pettitude-api',
      script: 'src/server.js',
      env: {
        NODE_ENV: 'production',
      },
    },
  ],
};
