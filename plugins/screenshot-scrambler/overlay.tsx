import { getAssetIdByName } from '@valenced/assets'
import {
	AlertActionCreators,
	ToastActionCreators,
} from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { getModules } from '@valenced/modules/finders'
import { lookupGeneratedIconComponent, withGeneratedIconComponent } from '@valenced/utils/discord'
import { cloneElement, createElement, useEffect, useState, useSyncExternalStore } from 'react'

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

export function startScramble() {
	setScrambled(true)
	ToastActionCreators.open('SCREENSHOT_SCRAMBLER', {
		text: 'Tap a message to reveal it. Tap the button again to restore.',
	})
}

export function showButtonDiagnostic(message: string) {
	ToastActionCreators.open('SCREENSHOT_SCRAMBLER_DIAGNOSTICS', {
		text: message,
	})
}

export function stopScramble() {
	setScrambled(false)
}

export function toggleScramble() {
	if (isActive()) stopScramble()
	else startScramble()
}

function isReactElementLike(value: unknown): value is import('react').ReactElement<Record<string, any>> {
	return typeof value === 'object' && value !== null &&
		'$$typeof' in value && 'props' in value &&
		typeof (value as { props?: unknown }).props === 'object'
}

export function NativeDmHeaderAction({ action }: { action: import('react').ReactNode }) {
	const current = useSettings()
	useSyncExternalStore(subscribeScramble, getVersion)
	const active = isActive()
	const [EyeSlashIcon, setEyeSlashIcon] = useState<
		ReturnType<typeof lookupGeneratedIconComponent>
	>()
	useEffect(() => {
		const cancel = getModules(
			withGeneratedIconComponent('EyeSlashIcon'),
			module => setEyeSlashIcon(() => module.EyeSlashIcon),
			{ max: 1, returnNamespace: true },
		)
		return cancel
	}, [])

	if (!isReactElementLike(action)) return action
	if (!current.showButton || !EyeSlashIcon) return action
	const originalIcon = action.props.children
	const iconProps = isReactElementLike(originalIcon) ? originalIcon.props : {}
	const replacement: Record<string, any> = {
		accessibilityRole: 'button',
		accessibilityLabel: active ? 'Disable Screenshot Scrambler' : 'Enable Screenshot Scrambler',
		accessibilityState: { selected: active },
		onPress: toggleScramble,
		onLongPress: openOptions,
		delayLongPress: 500,
	}
	if (action.props.IconComponent !== undefined)
		replacement.IconComponent = EyeSlashIcon
	if (action.props.icon !== undefined && typeof action.props.icon !== 'number')
		replacement.icon = EyeSlashIcon
	const injectedIcon = createElement(EyeSlashIcon, iconProps)
	return originalIcon != null
		? cloneElement(action as any, replacement, injectedIcon)
		: cloneElement(action as any, replacement)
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
	channelInfo?: boolean
	nativeAction?: any
	nativeProps?: Record<string, any>
} = {}) {
	const current = useSettings()
	useSyncExternalStore(subscribeScramble, getVersion)
	const active = isActive()
	const [EyeSlashIcon, setEyeSlashIcon] = useState<
		ReturnType<typeof lookupGeneratedIconComponent>
	>()

	useEffect(() => {
		const cancel = getModules(
			withGeneratedIconComponent('EyeSlashIcon'),
			module => setEyeSlashIcon(() => module.EyeSlashIcon),
			{ max: 1, returnNamespace: true },
		)
		return cancel
	}, [])

	if (!current.showButton) return null

	// The channel-info row uses Discord's own IconActionButton implementation.
	// Keep its native layout, sizing, and theme tint; DM and server-chat buttons
	// continue using the clean shared baseline below.
	if (_props.channelInfo && _props.nativeAction && EyeSlashIcon) {
		return createElement(_props.nativeAction, {
			..._props.nativeProps,
			IconComponent: EyeSlashIcon,
			accessibilityRole: 'button',
			accessibilityLabel: active ? 'Disable Screenshot Scrambler' : 'Enable Screenshot Scrambler',
			label: 'Screenshot Scrambler',
			tooltip: 'Screenshot Scrambler',
			title: 'Screenshot Scrambler',
			onPress: toggleScramble,
			onLongPress: openOptions,
			delayLongPress: 500,
			key: 'screenshot-scrambler-channel-info-action',
		})
	}

	// Match the neighbouring button's icon source, variant, and size.
	const sibling = _props.nativeProps ?? {}
	const wantsAsset = typeof sibling.icon === 'number'
	const icon =
		(wantsAsset ? getAssetIdByName('EyeSlashIcon') : undefined) ?? EyeSlashIcon
	if (!icon) return null

	return (
		<Design.IconButton
			icon={icon}
			variant={active ? 'primary' : (sibling.variant ?? 'tertiary')}
			size={sibling.size ?? 'sm'}
			accessibilityRole="button"
			accessibilityLabel={active ? 'Disable Screenshot Scrambler' : 'Enable Screenshot Scrambler'}
			onPress={toggleScramble}
			onLongPress={openOptions}
			delayLongPress={500}
		/>
	)
}
