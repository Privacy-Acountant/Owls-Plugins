import { Design } from '@valenced/discord/design'
import * as ReactNative from 'react-native'

export function Credit() {
	const { Text } = Design as any
	const { View } = ReactNative
	return (
		<View style={{ alignItems: 'center', gap: 2, opacity: 0.8 }}>
			<Text color="text-muted" variant="text-sm/semibold">Made by bleelblep</Text>
			<Text color="text-muted" variant="text-xxs/normal">Ported by Privacy-Acountant</Text>
		</View>
	)
}
