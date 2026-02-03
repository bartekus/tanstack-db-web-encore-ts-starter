import Client, { Local, type ClientOptions } from "@/lib/client"

// Thin wrapper around the generated Encore client.
// This mirrors the tRPC client's behavior of forwarding the Better Auth
// session cookie on each request, so that server-side auth can continue
// to rely on the existing cookie-based model.

function createOptions(): ClientOptions {
  if (typeof document === `undefined`) {
    // In non-browser environments we don't have access to cookies.
    return {}
  }

  return {
    requestInit: {
      headers: {
        cookie: document.cookie,
      },
    },
  }
}

export function getEncoreClient() {
  return new Client(Local, createOptions())
}

