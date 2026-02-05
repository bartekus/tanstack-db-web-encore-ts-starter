import { spawn, spawnSync, type ChildProcess } from "child_process"
import { writeFileSync } from "fs"
import type { Plugin } from "vite"

interface CaddyPluginOptions {
  host?: string
  httpsPort?: number
  encoding?: boolean
  autoStart?: boolean
  configPath?: string

  // New: optional API/Encore TLS fronting
  api?: {
    enabled?: boolean

    // Where Caddy listens for HTTPS
    httpsHost?: string
    httpsPort?: number

    // Where Caddy proxies to (Encore)
    upstreamHost?: string
    upstreamPort?: number
  }
}

export function caddyPlugin(options: CaddyPluginOptions = {}): Plugin {
  const {
    host = `localhost`,
    httpsPort = 5173,
    encoding = true,
    autoStart = true,
    configPath = `Caddyfile`,
    api = {
      enabled: true,
      httpsPort: 4000,     // Caddy listens here
      upstreamPort: 4001,  // Encore must listen here
    },
  } = options

  const apiEnabled = api.enabled ?? true

  // Recommended defaults: keep Encore on 4000, expose TLS on 4443
  // If you want https://localhost:4000, set api.httpsPort=4000 and move Encore to upstreamPort=4001
  const apiHttpsHost = api.httpsHost ?? `localhost`
  const apiHttpsPort = api.httpsPort ?? 4443
  const apiUpstreamHost = api.upstreamHost ?? `localhost`
  const apiUpstreamPort = api.upstreamPort ?? 4000

  let caddyProcess: ChildProcess | null = null
  let vitePort: number | undefined
  let caddyStarted = false

  const encodeBlock = encoding
    ? `
  encode {
    gzip
  }`
    : ``

  const generateCaddyfile = (vitePort: number) => {
    const webBlock = `localhost:${httpsPort} {
  reverse_proxy ${host}:${vitePort}${encodeBlock}
  tls internal
}
`

    const apiBlock = apiEnabled
      ? `
${apiHttpsHost}:${apiHttpsPort} {
  reverse_proxy ${apiUpstreamHost}:${apiUpstreamPort}${encodeBlock}
  tls internal
}
`
      : ``

    return webBlock + apiBlock
  }

  const startCaddy = (configPath: string) => {
    if (caddyProcess) return

    caddyProcess = spawn(`caddy`, [`run`, `--config`, configPath], {})

    caddyProcess.on(`error`, (error) => {
      console.error(`Failed to start Caddy:`, error.message)
    })

    caddyProcess.on(`exit`, (code) => {
      if (code !== 0 && code !== null) {
        console.error(`Caddy exited with code ${code}`)
      }
      caddyProcess = null
    })

    const cleanup = () => {
      if (caddyProcess && !caddyProcess.killed) {
        caddyProcess.kill(`SIGTERM`)
        setTimeout(() => {
          if (caddyProcess && !caddyProcess.killed) {
            caddyProcess.kill(`SIGKILL`)
            process.exit()
          } else {
            process.exit()
          }
        }, 1000)
      }
    }

    process.on(`SIGINT`, cleanup)
    process.on(`SIGTERM`, cleanup)
    process.on(`exit`, cleanup)
  }

  const stopCaddy = () => {
    if (caddyProcess && !caddyProcess.killed) {
      caddyProcess.kill(`SIGTERM`)
      setTimeout(() => {
        if (caddyProcess && !caddyProcess.killed) {
          caddyProcess.kill(`SIGKILL`)
        }
      }, 3000)
      caddyProcess = null
    }
  }

  const startCaddyIfReady = () => {
    if (autoStart && vitePort && !caddyStarted) {
      caddyStarted = true

      try {
        const check = spawnSync(`caddy`, [`--version`], { stdio: `ignore` })
        if (check.error || check.status !== 0) {
          throw new Error(`caddy check failed`)
        }
      } catch {
        console.error(
          `\`caddy\` binary not found or is not working. Please ensure Caddy is installed and available in your PATH.`,
          `\nCaddy is required to serve local development with HTTP2 support.`,
          `\n  - Install Caddy: https://caddyserver.com/docs/install`
        )
        process.exit(1)
      }

      const caddyConfig = generateCaddyfile(vitePort)
      writeFileSync(configPath, caddyConfig)
      startCaddy(configPath)
    }
  }

  return {
    name: `vite-plugin-caddy`,
    configureServer(server) {
      server.printUrls = function () {
        console.log()
        console.log(`  ➜  Web:   https://localhost:${httpsPort}/`)
        if (apiEnabled) {
          console.log(`  ➜  API:   https://${apiHttpsHost}:${apiHttpsPort}/`)
          console.log(
            `       (proxy -> http://${apiUpstreamHost}:${apiUpstreamPort})`
          )
        }
        console.log()
        console.log(
          `  Note: running through Caddy. You might be prompted for password to install HTTPS certificates for local development.`
        )
      }

      server.middlewares.use((_req, _res, next) => {
        if (!vitePort && server.config.server.port) {
          vitePort = server.config.server.port
          startCaddyIfReady()
        }
        next()
      })

      const originalListen = server.listen
      server.listen = function (port?: number, isRestart?: boolean) {
        if (port) vitePort = port
        const result = originalListen.call(this, port, isRestart)

        if (result && typeof (result as any).then === `function`) {
          ;(result as any).then(() => {
            if (!vitePort && server.config.server.port) {
              vitePort = server.config.server.port
            }
            startCaddyIfReady()
          })
        } else {
          startCaddyIfReady()
        }

        return result
      }
    },
    buildEnd() {
      stopCaddy()
    },
  }
}
