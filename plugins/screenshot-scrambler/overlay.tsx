import { getAssetIdByName } from '@valenced/assets'
import {
	AlertActionCreators,
	ToastActionCreators,
} from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { getModules } from '@valenced/modules/finders'
import { lookupGeneratedIconComponent, withGeneratedIconComponent } from '@valenced/utils/discord'
import { cloneElement, createElement, useEffect, useRef, useState, useSyncExternalStore } from 'react'

import { Pressable, ScrollView, useWindowDimensions } from 'react-native'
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

function swapSearchIcon(node: any, Icon: any, depth = 0): any {
	if (Array.isArray(node)) return node.map(item => swapSearchIcon(item, Icon, depth))
	if (!isReactElementLike(node)) return node
	const nameOf = (t: any) =>
		typeof t === 'string' ? t : t?.displayName || t?.name || t?.type?.name || ''
	const icon = node.props.IconComponent ?? node.props.icon
	if (/MagnifyingGlassIcon/i.test(nameOf(node.type)) || /MagnifyingGlassIcon/i.test(nameOf(icon?.type ?? icon)))
		return createElement(Icon, node.props)
	if (depth > 8 || node.props.children == null) return node
	return cloneElement(node, undefined, swapSearchIcon(node.props.children, Icon, depth + 1))
}

function lookupIcon(name: string) {
	try {
		return lookupGeneratedIconComponent(name)
	} catch {
		return undefined
	}
}

function useGeneratedIcon(name: string) {
	const [Icon, setIcon] = useState<any>(() => lookupIcon(name))
	useEffect(() => {
		if (Icon) return
		return getModules(
			withGeneratedIconComponent(name),
			module => setIcon(() => (module as any)[name]),
			{ max: 1, returnNamespace: true },
		)
	}, [Icon, name])
	return Icon
}

// Eye while off, crossed-out eye while scrambling.
function useToggleIcon(active: boolean) {
	const hidden = useGeneratedIcon('EyeSlashIcon')
	const shown = useGeneratedIcon('EyeIcon')
	return active ? (hidden ?? shown) : (shown ?? hidden)
}

export function NativeDmHeaderAction({ action }: { action: import('react').ReactNode }) {
	const current = useSettings()
	useSyncExternalStore(subscribeScramble, getVersion)
	const active = isActive()
	const EyeSlashIcon = useToggleIcon(active)

	if (!isReactElementLike(action)) return action
	if (!current.showButton) return action
	if (!EyeSlashIcon) return null
	const replacement: Record<string, any> = {
		accessibilityRole: 'button',
		accessibilityLabel: active ? 'Disable Screenshot Scrambler' : 'Enable Screenshot Scrambler',
		accessibilityState: { selected: active },
		onPress: toggleScramble,
		onLongPress: openOptions,
		delayLongPress: 500,
	}
	if (action.props.IconComponent !== undefined) replacement.IconComponent = EyeSlashIcon
	if (action.props.icon !== undefined && typeof action.props.icon !== 'number')
		replacement.icon = EyeSlashIcon
	const children = action.props.children
	return children != null
		? cloneElement(action as any, replacement, swapSearchIcon(children, EyeSlashIcon))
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

// Whichever header button renders first in a server keeps the slot, the rest stay empty.
let serverOwner: { id: symbol; guildId: string } | null = null

function useServerSlot(guildId?: string) {
	const id = useRef(Symbol()).current
	if (guildId && (!serverOwner || serverOwner.guildId !== guildId))
		serverOwner = { id, guildId }
	useEffect(
		() => () => {
			if (serverOwner?.id === id) serverOwner = null
		},
		[id],
	)
	return !guildId || serverOwner?.id === id
}

export function HeaderButton(_props: {
	variant?: 'default' | 'server'
	channelInfo?: boolean
	nativeAction?: any
	nativeProps?: Record<string, any>
	guildId?: string
} = {}) {
	const current = useSettings()
	useSyncExternalStore(subscribeScramble, getVersion)
	const active = isActive()
	const EyeSlashIcon = useToggleIcon(active)
	const ownsSlot = useServerSlot(_props.guildId)

	if (!current.showButton) return null

	if (_props.variant === 'server' && _props.nativeAction) {
		if (!ownsSlot) return null
		const {
			accessibilityActions,
			onAccessibilityAction,
			onLongPress,
			hitSlop,
			...sib
		} = _props.nativeProps ?? {}
		// Fall back to the crossed-out eye if there's no plain-eye asset.
		const asset =
			getAssetIdByName(active ? 'EyeSlashIcon' : 'EyeIcon') ??
			getAssetIdByName('EyeSlashIcon')
		const swap: Record<string, any> = {}
		if (typeof sib.icon === 'number' && asset != null) {
			swap.icon = asset
		} else if (typeof sib.icon === 'number') {
			// No eye asset exists, so draw the component icon ourselves, like the DM button.
			if (!EyeSlashIcon) return null
			return (
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={active ? 'Disable Screenshot Scrambler' : 'Enable Screenshot Scrambler'}
					accessibilityState={{ selected: active }}
					onPress={toggleScramble}
					onLongPress={openOptions}
					delayLongPress={500}
					hitSlop={8}
					style={{ borderRadius: 999, padding: 4 }}
					key="screenshot-scrambler-server-header-action"
				>
					<EyeSlashIcon size="sm" />
				</Pressable>
			)
		} else if (EyeSlashIcon) {
			if (sib.icon !== undefined) swap.icon = EyeSlashIcon
			else swap.IconComponent = EyeSlashIcon
		} else return null
		return createElement(_props.nativeAction, {
			...sib,
			...swap,
			accessibilityRole: 'button',
			accessibilityLabel: active ? 'Disable Screenshot Scrambler' : 'Enable Screenshot Scrambler',
			accessibilityState: { selected: active },
			onPress: toggleScramble,
			onLongPress: openOptions,
			delayLongPress: 500,
			key: 'screenshot-scrambler-server-header-action',
		})
	}

	// The channel-info row uses Discord's own IconActionButton implementation.
	// Keep its native layout, sizing, and theme tint; DM and server-chat buttons
	// continue using the clean shared baseline below.
	if (_props.channelInfo && _props.nativeAction && EyeSlashIcon) {
		return createElement(_props.nativeAction, {
			..._props.nativeProps,
			IconComponent: EyeSlashIcon,
			accessibilityRole: 'button',
			accessibilityLabel: active ? 'Disable Screenshot Scrambler' : 'Enable Screenshot Scrambler',
			accessibilityState: { selected: active },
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
