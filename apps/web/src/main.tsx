import { setAssetBridge, setNetworkBridge } from '@lifeboard/node-kit'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { startExtensionStores } from './app/extensionStores'
import { restoreLastPlace } from './app/useTabs'
import { startDesktop } from './desktop/desktop'
import { createAssetBridge } from './persistence/assetStore'
import { fetchServerAsset } from './server/serverVault'
import { PlatformProvider } from './platform/PlatformContext'
import { createWebPlatformAdapter } from './platform/WebPlatformAdapter'
import { registerServiceWorker } from './pwa/registerServiceWorker'
import './styles.css'

startDesktop()
const platform = createWebPlatformAdapter()
// Before the first render: extensions resolve `asset:` srcs from their components' first paint.
// The server fallback answers only once a server vault has answered, so local-only use never asks.
setAssetBridge(createAssetBridge(platform.blobs, fetchServerAsset))
// Outbound requests stay behind the adapter, the one place that makes them (§4.5).
setNetworkBridge({
	getJson: (url) => platform.fetchExternalJson(url),
	getBlob: (url) => platform.fetchExternalBlob(url),
	getText: (url) => platform.fetchExternalText(url),
	getServerJson: (path) => platform.fetchServerJson(path),
})

// After App's import above, which registers the extensions whose records these are.
void startExtensionStores(platform.kv)

// Before the first render, which reads the address: a new visit opens where the last one was.
restoreLastPlace()

const container = document.getElementById('root')
if (!container) throw new Error('Missing #root element')

createRoot(container).render(
	<StrictMode>
		<PlatformProvider platform={platform}>
			<App />
		</PlatformProvider>
	</StrictMode>
)

registerServiceWorker()
