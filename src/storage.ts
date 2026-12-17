// Pages serves the preview and release on the same origin. Keep the original
// release database and preference names unchanged.
export const previewBuild = import.meta.env?.VITE_RIFT_PREVIEW === '1'
export const storageName = previewBuild ? 'rift-preview' : 'rift'
