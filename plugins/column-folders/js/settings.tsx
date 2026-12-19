import { Design } from '@valenced/discord/design'
import { useState } from 'react'
import { ScrollView } from 'react-native'
import { setStorage, storage, useOptions } from './store'
import type { PluginApi } from '@valenced/plugins/types'
import type { Header, Options, RailLook } from './store'

export function Settings({
	api,
}: {
	api: PluginApi<{ jsonStorage: Options }>
}) {
	if (!storage) setStorage(api.jsonStorage)
	const loaded = api.jsonStorage.use()
	if (!loaded) return null
	return <Page />
}

function Page() {
	const {
		Stack,
		Slider,
		TableRadioGroup,
		TableRadioRow,
		TableRowGroup,
		TableSwitchRow,
	} = Design as any
	const s = useOptions()
	const [duration, setDuration] = useState(s.animationDuration)
	const set = (v: Partial<Options>) => storage.set(v)
	const updateDuration = (value: number) => {
		setDuration(Math.max(50, Math.min(800, Math.round(value))))
	}
	const saveDuration = (value: number) => {
		const next = Math.max(50, Math.min(800, Math.round(value)))
		setDuration(next)
		void storage.set({ animationDuration: next })
	}
	const off = !s.sidebar

	return (
		<ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 64 }}>
			<Stack spacing={24}>
				<TableRowGroup title="General">
					<TableSwitchRow
						label="Folder sidebar"
						subLabel="Open folders in their own column next to your servers"
						value={s.sidebar}
						onValueChange={(sidebar: boolean) => set({ sidebar })}
					/>
				</TableRowGroup>

				<TableRowGroup title="Layout">
					<TableSwitchRow
						label="Allow multiple folders open"
						subLabel="When off, opening a folder closes the previously open folder"
						disabled={off}
						value={!s.oneOpen}
						onValueChange={(multiple: boolean) => set({ oneOpen: !multiple })}
					/>
					<TableRowGroup title={`Folder column width · ${s.columnWidth ?? 72} pt`}>
						<Slider
							minimumValue={56}
							maximumValue={96}
							minValue={56}
							maxValue={96}
							step={2}
							value={s.columnWidth ?? 72}
							onValueChange={(value: number) => set({ columnWidth: Math.max(56, Math.min(96, Math.round(value / 2) * 2)) })}
							onChange={(value: number) => set({ columnWidth: Math.max(56, Math.min(96, Math.round(value / 2) * 2)) })}
							disabled={off}
						/>
					</TableRowGroup>
				</TableRowGroup>

				<TableRowGroup title="Appearance">
					<TableRadioGroup
						title="Folders in the server list"
						value={s.rail}
						onChange={(rail: RailLook) => set({ rail })}
					>
						<TableRadioRow
							label="Server icons"
							subLabel="Small server icons, folder icon while open"
							value="icons"
						/>
						<TableRadioRow
							label="Folder icon"
							subLabel="Always show the folder icon"
							value="folder"
						/>
					</TableRadioGroup>
					<TableRadioGroup
						title="Folder icon in the sidebar"
						value={s.header}
						onChange={(header: Header) => set({ header })}
					>
						<TableRadioRow label="Always" value="always" />
						<TableRadioRow
							label="When more than one folder is open"
							value="many"
						/>
						<TableRadioRow label="Never" value="never" />
					</TableRadioGroup>
					<TableSwitchRow
						label="Folder name"
						subLabel="Show the name under the folder icon in the sidebar"
						disabled={off || s.header === 'never'}
						value={s.names}
						onValueChange={(names: boolean) => set({ names })}
					/>
				</TableRowGroup>

				<TableRowGroup title="Animation">
					<TableSwitchRow
						label="Animate"
						subLabel="Slide the panel over like Discord does"
						disabled={off}
						value={s.animate}
						onValueChange={(animate: boolean) => set({ animate })}
					/>
					<TableRowGroup title={`Animation duration · ${duration} ms`}>
						<Slider
							minimumValue={50}
							maximumValue={800}
							minValue={50}
							maxValue={800}
							step={10}
							value={duration}
							onValueChange={updateDuration}
							onChange={updateDuration}
							onSlidingComplete={saveDuration}
							onChangeEnd={saveDuration}
							disabled={off || !s.animate}
						/>
					</TableRowGroup>
				</TableRowGroup>

				<TableRowGroup title="Navigation & behavior">
					<TableSwitchRow
						label="Swipe to close"
						subLabel="Swipe left on the sidebar to close it"
						disabled={off}
						value={s.swipe}
						onValueChange={(swipe: boolean) => set({ swipe })}
					/>
					<TableSwitchRow
						label="Close after picking a server"
						subLabel="Close the folder when you pick a server from it"
						value={s.closeOnPick}
						onValueChange={(closeOnPick: boolean) => set({ closeOnPick })}
					/>
					<TableSwitchRow
						label="Close on other servers"
						subLabel="Close folders when you pick a server that isn't in one"
						value={s.closeOutside}
						onValueChange={(closeOutside: boolean) => set({ closeOutside })}
					/>
					<TableSwitchRow
						label="Close on messages"
						subLabel="Close folders when you go to your DMs"
						value={s.closeOnHome}
						onValueChange={(closeOnHome: boolean) => set({ closeOnHome })}
					/>
					<TableSwitchRow
						label="Follow the open server"
						subLabel="Open a server's folder when you switch to it from somewhere else"
						value={s.followGuild}
						onValueChange={(followGuild: boolean) => set({ followGuild })}
					/>
				</TableRowGroup>
			</Stack>
		</ScrollView>
}
