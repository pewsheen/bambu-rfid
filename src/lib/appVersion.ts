export interface AppBuildInfo {
  version: string
  commit: string
  commitDate: string
  repo: string
  commitUrl: string | null
}

const commit = typeof __APP_COMMIT__ === 'string' ? __APP_COMMIT__ : 'dev'
const commitDate = typeof __APP_COMMIT_DATE__ === 'string' ? __APP_COMMIT_DATE__ : ''
const version = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : commit
const repo = typeof __APP_REPO__ === 'string' ? __APP_REPO__ : 'pewsheen/bambu-rfid'

export const APP_BUILD: AppBuildInfo = {
  version,
  commit,
  commitDate,
  repo,
  commitUrl: commit && commit !== 'dev' ? `https://github.com/${repo}/commit/${commit}` : null,
}
