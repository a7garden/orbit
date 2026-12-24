const repo = 'a7garden/orbit'
const releases = 'https://github.com/' + repo + '/releases'
function newer(current, tag) {
  if (!/^windows-v\d+\.\d+\.\d+$/.test(tag)) throw Error('Unexpected release tag')
  const installed = current.split('.').map(Number)
  const next = tag.slice('windows-v'.length).split('.').map(Number)
  const index = next.findIndex((n, i) => n !== installed[i])
  return index !== -1 && next[index] > installed[index]
}
module.exports = { repo, releases, newer }
