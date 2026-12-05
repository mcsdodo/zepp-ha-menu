// Stub of BasePage of zml for the page smoke test: request() goes to the
// Side Service handler that the test puts in globalThis.__zos.handler.
// Not a test file.
export function BasePage(opts) {
  return Object.assign({}, opts, {
    request(data) {
      const z = globalThis.__zos
      z.requests.push(data)
      return z.handler.handle(data)
    }
  })
}
