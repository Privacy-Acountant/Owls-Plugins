import { getAssetIdByName } from '@valenced/assets'
import {
	AlertActionCreators,
	ToastActionCreators,
} from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { useSyncExternalStore } from 'react'
import {
	Image,
	Pressable,
	ScrollView,
	StyleSheet,
	useWindowDimensions,
} from 'react-native'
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

export function HeaderButton({ variant = 'default' }: { variant?: 'default' | 'server' } = {}) {
	const current = useSettings()
	useSyncExternalStore(subscribeScramble, getVersion)
	const active = isActive()

	if (!current.showButton) return null
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={active ? 'Disable Screenshot Scrambler' : 'Enable Screenshot Scrambler'}
			onPress={toggleScramble}
			onLongPress={openOptions}
			delayLongPress={500}
			style={[
				styles.button,
				variant === 'server' && styles.serverButton,
				active && (variant === 'server' ? styles.serverActive : styles.active),
				variant === 'server' && active && styles.serverActiveIcon,
			]}
		>
			<Image
				source={getAssetIdByName('EyeSlashIcon')}
				style={styles.icon}
			/>
		</Pressable>
	)
}

const styles = StyleSheet.create({
	button: {
		width: 32,
		height: 32,
		borderRadius: 16,
		marginEnd: 8,
		alignItems: 'center',
		justifyContent: 'center',
	},
	active: { backgroundColor: '#5865f2' },
	serverButton: {
		width: 40,
		height: 40,
		borderRadius: 8,
		marginEnd: 8,
	},
	serverActive: { backgroundColor: '#5865f2' },
	serverActiveIcon: { tintColor: '#ffffff' },
	icon: { width: 20, height: 20, tintColor: '#b5bac1' },
})
