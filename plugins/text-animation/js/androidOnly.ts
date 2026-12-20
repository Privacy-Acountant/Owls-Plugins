import { Platform } from 'react-native'

export function isAndroid(): boolean {
	try { return Platform.OS !== 'ios' } catch { return true }
}

export function stopUnlessAndroid(plugin: { disable(): Promise<void> }, _name: string): boolean {
	if (isAndroid()) return false
	setTimeout(() => { plugin.disable().catch(() => {}) }, 0)
	return true
}
