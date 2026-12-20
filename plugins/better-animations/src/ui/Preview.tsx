import { useEffect, useMemo, useState } from 'react'
import { LayoutAnimation, Platform, UIManager, View } from 'react-native'
import type { ModuleKey } from '../effects'
import type { ModuleSettings } from '../settings'
import { palette } from './colors'

const HEIGHT = 170

// Avoid Animated.View in settings previews: some Valenced/Discord builds fail
// while resolving the native Animated component's internal React context.
if (
	Platform.OS === 'android' &&
	typeof UIManager.setLayoutAnimationEnabledExperimental === 'function'
) {
	UIManager.setLayoutAnimationEnabledExperimental(true)
}

export default function Preview({
	module,
	settings,
}: {
	module: ModuleKey
	settings: ModuleSettings
}) {
	const c = useMemo(palette, [])
	const [phase, setPhase] = useState(0)
	const duration = Math.max(280, Math.min(900, (settings.duration || 420) * 0.55))

	useEffect(() => {
		let active = true
		let timer: ReturnType<typeof setTimeout>
		const advance = () => {
			if (!active) return
			LayoutAnimation.configureNext({
				duration,
				create: {
					type: LayoutAnimation.Types.easeInEaseOut,
					property: LayoutAnimation.Properties.opacity,
				},
				update: { type: LayoutAnimation.Types.easeInEaseOut },
				delete: {
					type: LayoutAnimation.Types.easeInEaseOut,
					property: LayoutAnimation.Properties.opacity,
				},
			})
			setPhase(current => (current + 1) % 5)
			timer = setTimeout(advance, duration + 450)
		}
		timer = setTimeout(advance, 180)
		return () => {
			active = false
			clearTimeout(timer)
		}
	}, [duration, module, settings.effect])

	const rowCount = module === 'messages' ? Math.max(1, phase) : 4
	const widths = ['84%', '62%', '73%', '48%']
	const isScreen = ['stack', 'push', 'modal', 'panel'].includes(module)

	return (
		<View
			style={{
				height: HEIGHT,
				borderRadius: 14,
				overflow: 'hidden',
				backgroundColor: isScreen ? c.surface : c.base,
				padding: 14,
				justifyContent: 'center',
				gap: 10,
			}}
		>
			<View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 4 }}>
				<View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: c.brand }} />
				<View style={{ height: 8, width: phase % 2 ? '42%' : '58%', borderRadius: 4, backgroundColor: c.text }} />
			</View>
			{Array.from({ length: rowCount }, (_, index) => {
				const highlighted = index === (phase + 1) % 4
				const compact = module === 'messages' && index === 2 && phase === 4
				return (
					<View
						key={index}
						style={{
							height: compact ? 4 : 20,
							borderRadius: 7,
							backgroundColor: highlighted ? c.raised : c.surface,
							flexDirection: 'row',
							alignItems: 'center',
							paddingHorizontal: 8,
							gap: 8,
							overflow: 'hidden',
						}}
					>
						<View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: highlighted ? c.brand : c.muted }} />
						<View
							style={{
								height: 6,
								width: phase % 2 === 0 ? widths[index] : widths[(index + 1) % widths.length],
								borderRadius: 3,
								backgroundColor: c.text,
							}}
						/>
					</View>
				)
			})}
		</View>
	)
}
