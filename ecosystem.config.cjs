module.exports = {
  apps: [
    {
      name: 'centralopues-web',
      cwd: 'C:/Medplay/centro-operaciones',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 3100',
      interpreter: 'node',
      env: {
        NODE_ENV: 'production',
        PORT: '3100',
        NEXT_DIST_DIR: '.next-landing-shop-release'
      },
      autorestart: true,
      restart_delay: 3000,
      max_restarts: 10
    },
    {
      name: 'centralopues-worker',
      cwd: 'C:/Medplay/centro-operaciones',
      script: 'scripts/run-tsx.cjs',
      args: '--env-file=.env scripts/job-worker.ts',
      interpreter: 'node',
      env: {
        NODE_ENV: 'production',
        JOB_WORKER_CONCURRENCY: '2'
      },
      autorestart: true,
      restart_delay: 3000,
      max_restarts: 10
    },
    {
      name: 'centralopues-tunnel',
      script: 'C:/Users/juanz/AppData/Local/Microsoft/WinGet/Packages/Cloudflare.cloudflared_Microsoft.Winget.Source_8wekyb3d8bbwe/cloudflared.exe',
      args: [
        'tunnel',
        'run',
        '--token',
        process.env.CENTRALOPUES_TUNNEL_TOKEN
      ],
      interpreter: 'none',
      autorestart: true,
      restart_delay: 5000,
      max_restarts: 20
    }
  ]
};

