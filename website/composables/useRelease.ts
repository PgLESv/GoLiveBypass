import {
  fallbackReleaseCatalog,
  parseReleaseCatalog,
  releaseApiCatalogUrl,
  releaseApiDownloadUrl,
  type ReleaseAlias,
  type ReleaseCatalog,
  type ReleaseStatus,
} from '~/data/release'

export function useRelease() {
  const runtimeConfig = useRuntimeConfig()
  const catalog = useState<ReleaseCatalog>('release-catalog', () => fallbackReleaseCatalog)
  const status = useState<ReleaseStatus>('release-status', () => 'fallback')
  const hasLoaded = useState('release-has-loaded', () => false)
  const isLoading = useState('release-is-loading', () => false)

  // Vazio por padrão: a API pública é do upstream e serviria as releases dele. Sem API, valem
  // os links diretos da release do fork (data/release.ts).
  const apiBaseUrl = computed(() => String(runtimeConfig.public.releaseApiBaseUrl ?? '').trim())

  const load = async () => {
    if (!apiBaseUrl.value || isLoading.value || hasLoaded.value) return
    isLoading.value = true
    status.value = 'loading'
    try {
      const payload = await $fetch<unknown>(releaseApiCatalogUrl(apiBaseUrl.value))
      const nextCatalog = parseReleaseCatalog(payload)
      if (!nextCatalog) throw new Error('catálogo de release inválido')
      catalog.value = nextCatalog
      status.value = nextCatalog.stale ? 'stale' : 'ready'
    } catch {
      status.value = 'error'
    } finally {
      hasLoaded.value = true
      isLoading.value = false
    }
  }

  if (import.meta.client) {
    onMounted(load)
  }

  const downloadUrl = (alias: ReleaseAlias) =>
    apiBaseUrl.value ? releaseApiDownloadUrl(apiBaseUrl.value, alias) : catalog.value.assets[alias]?.url
  const asset = (alias: ReleaseAlias) => catalog.value.assets[alias]

  return {
    catalog,
    status,
    apiBaseUrl,
    downloadUrl,
    asset,
    refresh: load,
  }
}
