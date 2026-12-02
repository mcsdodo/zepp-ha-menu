// Node adapter with the shape of the Zepp Side Service fetch:
//   fetch({ url, method, headers, body }) -> { status, statusText, headers, body }
// The body is a string, as on the models where the docs say res.body is a
// JSON string. Network errors reject, as Node fetch does.

export function makeZeppFetch(realFetch = globalThis.fetch) {
  return async function zeppFetch({ url, method = 'GET', headers = {}, body }) {
    const res = await realFetch(url, { method, headers, body })
    const text = await res.text()
    return {
      status: res.status,
      statusText: res.statusText,
      headers: Object.fromEntries(res.headers.entries()),
      body: text
    }
  }
}
