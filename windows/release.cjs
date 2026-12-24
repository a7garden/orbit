const repo = 'a7garden/orbit'
const releases = 'https://github.com/' + repo + '/releases'
function newer(current, tag) {
  if (!/^windows-v\d+\.\d+\.\d+$/.test(tag)) throw Error('Unexpected release tag')
  const installed = current.split('.').map(Number)
  const next = tag.slice('windows-v'.length).split('.').map(Number)
  const index = next.findIndex((n, i) => n !== installed[i])
  return index !== -1 && next[index] > installed[index]
}
async function latestTag(request = fetch) {
  const response = await request('https://api.github.com/repos/' + repo + '/releases/latest', {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Orbit-Windows' },
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw Error('GitHub release unavailable')
  const { tag_name } = await response.json()
  if (typeof tag_name !== 'string') throw Error('Missing release tag')
  return tag_name
}
module.exports = { releases, newer, latestTag }
