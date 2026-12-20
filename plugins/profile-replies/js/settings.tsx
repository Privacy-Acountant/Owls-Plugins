import Page from '@valenced/components/Page'
import TableRowAssetIcon from '@valenced/components/TableRowAssetIcon'
import { Design } from '@valenced/discord/design'
import type { PluginSettingsComponent } from '@valenced/plugins/types'
import type { ComponentProps } from 'react'
import type { Settings } from '.'

type SettingComponentProps = ComponentProps<
	PluginSettingsComponent<{ jsonStorage: Settings }>
>

export default function SettingsComponent({
	api: { jsonStorage: storage },
}: SettingComponentProps) {
	const { TableRowGroup, TableSwitchRow } = Design
	const { copy } = storage.use()!

	return (
		<Page>
			<TableRowGroup>
				<TableSwitchRow
					icon={<TableRowAssetIcon name="CopyIcon" />}
					label="Copy status"
					subLabel="Add a Copy option to each user's custom status menu."
					value={copy ?? true}
					onValueChange={copy => storage.set({ copy })}
				/>
			</TableRowGroup>
		</Page>
	)
}
