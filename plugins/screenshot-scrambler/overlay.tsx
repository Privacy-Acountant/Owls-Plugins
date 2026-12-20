import { getAssetIdByName } from '@valenced/assets'
import {
	AlertActionCreators,
	ToastActionCreators,
} from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { Tokens } from '@valenced/discord/common/tokens'
import { Stores } from '@valenced/discord/flux'
import { getModules } from '@valenced/modules/finders'
import {
	lookupGeneratedIconComponent,
	withGeneratedIconComponent,
} from '@valenced/utils/discord'
import {
	createElement,
	useEffect,
	useState,
	useSyncExternalStore,
} from 'react'

import { ScrollView, useWindowDimensions } from 'react-native'
import {
	getVersion,
	isActive,
	rescramble,
	setScrambled,
	subscribeScramble,
	Unscrambled,
} from './scramble'
import { CATEGORIES, updateSettings, useSettings } from './storage'

const ALERT_KEY = 'dev.benjii.screenshot-scrambler.options'

// Resolve the active theme's real colour value, following Valenced's own plugin pattern.
function getHeaderIconColor() {
	try {
		const tokens: any = (Tokens as any).default
		const theme = (Stores as any).ThemeStore?.theme ?? 'dark'
		for (const name of ['TEXT_STRONG', 'HEADER_PRIMARY', 'TEXT_DEFAULT']) {
			const key = tokens?.colors?.[name]
			if (!key) continue
			const color = tokens.internal.resolveSemanticColor(theme, key)
			if (typeof color === 'string' && color) return color
		}
	} catch {}
	return '#dbdee1'
}

export function startScramble() {
	setScrambled(true)
	ToastActionCreators.open('SCREENSHOT_SCRAMBLER', {
		text: 'Tap a message to reveal it. Tap the button again to restore.',
	})
}

export function stopScramble() {
	setScrambled(false)
}

function toggleScramble() {
	if (isActive()) stopScramble()
	else startScramble()
}

export function closeOptions() {
	AlertActionCreators.dismissAlert(ALERT_KEY)
}

export function ScrambleOptions() {
	const current = useSettings()
	return (
		<Design.TableRowGroup title="Scramble">
			{CATEGORIES.map(category => (
				<Design.TableSwitchRow
					key={category.key}
					label={category.label}
					subLabel={category.subLabel}
					value={current.categories[category.key]}
					onValueChange={(value: boolean) => {
						updateSettings({
							categories: { ...current.categories, [category.key]: value },
						})
						rescramble()
					}}
				/>
			))}
		</Design.TableRowGroup>
	)
}

function OptionsAlert() {
	const { height } = useWindowDimensions()
	return (
		<Unscrambled.Provider value={true}>
			<Design.AlertModal
				title="Screenshot Scrambler"
				content="Pick what to scramble. Tap the header button to scramble; long press it to change these options."
				extraContent={
					<ScrollView style={{ maxHeight: Math.max(200, height - 420) }}>
						<ScrambleOptions />
					</ScrollView>
				}
				actions={
					<Design.AlertActionButton
						text="Done"
						variant="primary"
						onPress={closeOptions}
					/>
				}
			/>
		</Unscrambled.Provider>
	)
}

export function openOptions() {
	AlertActionCreators.openAlert(ALERT_KEY, <OptionsAlert />)
}

export function HeaderButton(_props: {
	variant?: 'default' | 'server'
	nativeAction?: any
	nativeProps?: Record<string, any>
} = {}) {
	const iconColor = getHeaderIconColor()
	const current = useSettings()
	useSyncExternalStore(subscribeScramble, getVersion)
	const active = isActive()
	const isServerButton = _props.variant === 'server'
	const [EyeSlashIcon, setEyeSlashIcon] = useState<
		ReturnType<typeof lookupGeneratedIconComponent>
	>()

	// Subscribe to the icon module instead of relying on a one-time lookup.
	// Keep the native asset as a visible fallback until the generated component resolves.
	useEffect(() => {
		const cancel = getModules(
			withGeneratedIconComponent('EyeSlashIcon'),
			module => setEyeSlashIcon(() => module.EyeSlashIcon),
			{ max: 1, returnNamespace: true },
		)
		return cancel
	}, [])

	if (!current.showButton) return null

	if (isServerButton) {
		return (
			<Design.IconButton
				icon={getAssetIdByName('EyeSlashIcon')}
				accessibilityRole="button"
				accessibilityLabel={active ? 'Disable Screenshot Scrambler' : 'Enable Screenshot Scrambler'}
				onPress={toggleScramble}
				onLongPress={openOptions}
				delayLongPress={500}
				size="sm"
				variant="secondary"
			/>
		)
	}

	if (_props.nativeAction) {
		if (!EyeSlashIcon) return null
		// Reuse Discord's own header action component and its inherited icon tint.
		// Copying the search action's props preserves the exact native sizing,
		// hit target, and theme-aware icon rendering.
		return createElement(_props.nativeAction, {
			..._props.nativeProps,
			IconComponent: EyeSlashIcon,
			accessibilityRole: 'button',
			accessibilityLabel: active
				? 'Disable Screenshot Scrambler'
				: 'Enable Screenshot Scrambler',
			label: 'Screenshot Scrambler',
			tooltip: 'Screenshot Scrambler',
			title: 'Screenshot Scrambler',
			onPress: toggleScramble,
			onLongPress: openOptions,
			delayLongPress: 500,
			key: 'screenshot-scrambler-native-header-action',
		})
	}


	if (!EyeSlashIcon) {
		return (
			<Design.IconButton
				icon={getAssetIdByName('EyeSlashIcon')}
				accessibilityRole="button"
				accessibilityLabel={active ? 'Disable Screenshot Scrambler' : 'Enable Screenshot Scrambler'}
				onPress={toggleScramble}
				onLongPress={openOptions}
				delayLongPress={500}
				size="sm"
				variant="secondary-overlay"
				style={{ opacity: 0.7 }}
			/>
		)
	}


	return (
		<Design.Button
			text=""
			iconPosition="start"
			renderIcon={() => <EyeSlashIcon color={iconColor} size="sm" />}
			accessibilityRole="button"
			accessibilityLabel={active ? 'Disable Screenshot Scrambler' : 'Enable Screenshot Scrambler'}
			onPress={toggleScramble}
			onLongPress={openOptions}
			delayLongPress={500}
			size="sm"
			variant="secondary-overlay"
			style={{ opacity: 0.7 }}
		/>
	)
}
