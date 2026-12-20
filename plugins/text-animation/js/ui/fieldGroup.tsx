import { Design } from '@valenced/discord/design'
import * as ReactNative from 'react-native'

interface Props { label: string; description?: any; children: any }

export function FieldRow({ label, description, children }: Props) {
	const { TableRow, Text } = Design as any
	const { View } = ReactNative
	return (
		<TableRow
			label={label}
			subLabel={
				<View style={{ gap: 8, marginTop: 8 }}>
					{children}
					{description ? <Text variant="text-sm/normal" color="text-muted">{description}</Text> : null}
				</View>
			}
		/>
	)
}
