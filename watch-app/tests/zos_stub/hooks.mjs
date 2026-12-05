// Module hooks of the page smoke test (tests/pages.test.mjs): every '@zos/*'
// module and '@zeppos/zml/base-page' resolve to the stubs of this folder.
// Not a test file.
const HERE = new URL('./', import.meta.url)

export async function resolve(specifier, context, next) {
  if (specifier.startsWith('@zos/')) return { url: new URL('zos.mjs', HERE).href, shortCircuit: true }
  if (specifier === '@zeppos/zml/base-page') return { url: new URL('base-page.mjs', HERE).href, shortCircuit: true }
  return next(specifier, context)
}
