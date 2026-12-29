import { spawn } from 'node:child_process'

const api = spawn(process.execPath, ['server/index.mjs'], {
  stdio: 'inherit',
  env: { ...process.env, PAWS_API_ONLY: '1', PORT: '8787' },
})

const vite = spawn('pnpm', ['exec', 'vite', '--host', '0.0.0.0', '--port', '5173'], {
  stdio: 'inherit',
  shell: true,
})

function shutdown() {
  api.kill()
  vite.kill()
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

api.on('exit', (code) => {
  if (code) process.exit(code)
})

vite.on('exit', (code) => {
  api.kill()
  process.exit(code ?? 0)
})
