// Pages serves both demos on one origin. Keep the module preview's workspace
// and personal views separate, preserving existing local files and servers.
export function previewPrefix(location=globalThis.location) {
  return /^https?:$/.test(location?.protocol)&&/\/doors-ish-test\/(index\.html)?$/.test(location.pathname)
    ? 'doors-ish-test:' : '';
}
