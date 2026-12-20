import { Credit } from './credit'
import { FieldRow } from './fieldGroup'
import { callNative } from '../native'
import { rowIcon } from './icon'
import { useBottomPadding } from './safeArea'
import { isCursorSupported, update, useSettings } from './state'
import * as components from '@valenced/components'
import { Design } from '@valenced/discord/design'
import * as React from 'react'
import * as ReactNative from 'react-native'
import type { PluginApi } from '@valenced/plugins/types'
import type { TextAnimationStorage } from '../native'

export default function Settings({ api }: { api: PluginApi<{ jsonStorage: TextAnimationStorage }> }) {
	const { Page } = components
	const { ScrollView, View } = ReactNative
	const { Stack, Text, TableRowGroup, TableSwitchRow, TableRadioGroup, TableRadioRow, Slider, TextInput } = Design as any

	const s = useSettings(api.jsonStorage)
	const change = (patch: Partial<TextAnimationStorage>) => update(patch, api.jsonStorage)
	const [sample, setSample] = React.useState('')
	// Local slider values keep labels responsive while Valenced's native Slider
	// reports changes through either callback alias.
	const [duration, setDuration] = React.useState(s.duration)
	const [slideDp, setSlideDp] = React.useState(s.slideDp)
	const [popAmount, setPopAmount] = React.useState(s.popAmount)
	const [tiltAmount, setTiltAmount] = React.useState(s.tiltAmount)
	const [cursorSpeed, setCursorSpeed] = React.useState(s.cursorSpeed)

	React.useEffect(() => {
		setDuration(s.duration)
		setSlideDp(s.slideDp)
		setPopAmount(s.popAmount)
		setTiltAmount(s.tiltAmount)
		setCursorSpeed(s.cursorSpeed)
	}, [s.duration, s.slideDp, s.popAmount, s.tiltAmount, s.cursorSpeed])

	const updateDuration = (v: number) => { const next = Math.max(120, Math.min(900, Math.round(v / 20) * 20)); setDuration(next); change({ duration: next }) }
	const updateSlideDp = (v: number) => { const next = Math.max(2, Math.min(30, Math.round(v))); setSlideDp(next); change({ slideDp: next }) }
	const updatePopAmount = (v: number) => { const next = Math.max(25, Math.min(200, Math.round(v / 5) * 5)); setPopAmount(next); change({ popAmount: next }) }
	const updateTiltAmount = (v: number) => { const next = Math.max(25, Math.min(200, Math.round(v / 5) * 5)); setTiltAmount(next); change({ tiltAmount: next }) }
	const updateCursorSpeed = (v: number) => { const next = Math.max(6, Math.min(40, Math.round(v))); setCursorSpeed(next); change({ cursorSpeed: next }) }


	// While this page is open every text field animates, so the try-it box below does too.
	React.useEffect(() => {
		callNative('setPreview', [true]).catch(() => {})
		return () => {
			callNative('setPreview', [false]).catch(() => {})
		}
	}, [])

	const cursorWorks = isCursorSupported()

	return (
		<Page>
			<ScrollView contentContainerStyle={{ paddingBottom: useBottomPadding() }} keyboardShouldPersistTaps="handled">
				<Stack spacing={24}>
					<TableRowGroup title="Try it">
						<FieldRow label="Type here" description="Or open any chat: the message box animates the same way.">
							<TextInput placeholder="Typing smoothly…" value={sample} onChange={setSample} />
						</FieldRow>
					</TableRowGroup>

					<TableRowGroup title="Typing" hasIcons>
						<TableSwitchRow
							label="Animate new letters"
							subLabel="Each letter fades in at its spot. Pastes ripple in one after another."
							icon={rowIcon('TextIcon')}
							value={s.typing}
							onValueChange={(typing: boolean) => change({ typing })}
						/>
						{/* The effects only work on animated letters, so they show with that switch. */}
						{s.typing ? (
							<>
								<TableSwitchRow
									label="Slide up"
									subLabel="Rises into place from a little below."
									icon={rowIcon('ArrowLargeUpIcon', 'ArrowUpIcon')}
									value={s.slide}
									onValueChange={(slide: boolean) => change({ slide })}
								/>
								<TableSwitchRow
									label="Unblur"
									subLabel="Starts blurry and comes into focus."
									icon={rowIcon('EyeIcon')}
									value={s.blur}
									onValueChange={(blur: boolean) => change({ blur })}
								/>
								<TableSwitchRow
									label="Pop"
									subLabel="Grows in with a little bounce."
									icon={rowIcon('MagicWandIcon')}
									value={s.pop}
									onValueChange={(pop: boolean) => change({ pop })}
								/>
								<TableSwitchRow
									label="Tilt"
									subLabel="Swings upright as it lands."
									icon={rowIcon('RefreshIcon', 'RetryIcon')}
									value={s.tilt}
									onValueChange={(tilt: boolean) => change({ tilt })}
								/>
							</>
						) : null}
					</TableRowGroup>

					{/* Related sliders share one group (settings design guide §3.6). */}
					{s.typing ? (
						<TableRowGroup title="Adjust">
							<FieldRow label={`Speed — ${duration} ms per letter`}>
								<Slider
									step={20}
									value={duration}
									minimumValue={120}

									minValue={120}
									maximumValue={900}

									maxValue={900}
									onValueChange={updateDuration}
									onChange={updateDuration}
									onSlidingComplete={updateDuration}
									onChangeEnd={updateDuration}
								/>
							</FieldRow>
							{s.slide ? (
								<FieldRow label={`Slide distance — ${slideDp}`}>
									<Slider
										step={1}
										value={slideDp}
										minimumValue={2}

										minValue={2}
										maximumValue={30}

										maxValue={30}
										onValueChange={updateSlideDp}
									onChange={updateSlideDp}
									onSlidingComplete={updateSlideDp}
									onChangeEnd={updateSlideDp}
									/>
								</FieldRow>
							) : null}
							{s.pop ? (
								<FieldRow label={`Pop strength — ${popAmount}%`}>
									<Slider
										step={5}
										value={popAmount}
										minimumValue={25}

										minValue={25}
										maximumValue={200}

										maxValue={200}
										onValueChange={updatePopAmount}
									onChange={updatePopAmount}
									onSlidingComplete={updatePopAmount}
									onChangeEnd={updatePopAmount}
									/>
								</FieldRow>
							) : null}
							{s.tilt ? (
								<FieldRow label={`Tilt strength — ${tiltAmount}%`}>
									<Slider
										step={5}
										value={tiltAmount}
										minimumValue={25}

										minValue={25}
										maximumValue={200}

										maxValue={200}
										onValueChange={updateTiltAmount}
									onChange={updateTiltAmount}
									onSlidingComplete={updateTiltAmount}
									onChangeEnd={updateTiltAmount}
									/>
								</FieldRow>
							) : null}
						</TableRowGroup>
					) : null}

					<TableRadioGroup
						key={`delete-${s.deleteFx}`}
						title="Deleting"
						hasIcons
						defaultValue={s.deleteFx}
						onChange={(deleteFx: 'off' | 'drop' | 'dust') => change({ deleteFx })}
					>
						<TableRadioRow label="Letters fall away" icon={rowIcon('ArrowLargeDownIcon', 'ArrowDownIcon')} value="drop" />
						<TableRadioRow label="Turn to dust" icon={rowIcon('MagicWandIcon')} value="dust" />
						<TableRadioRow label="Nothing" icon={rowIcon('CloseSmallIcon', 'XSmallIcon')} value="off" />
					</TableRadioGroup>

					<TableRowGroup title="Cursor" hasIcons>
						<TableSwitchRow
							label="Gliding cursor"
							subLabel={
								cursorWorks
									? 'The cursor slides to where you type or tap, and fades instead of blinking.'
									: "Needs Android 10 or newer, which this phone doesn't have."
							}
							icon={rowIcon('PencilIcon')}
							value={s.cursor && cursorWorks}
							disabled={!cursorWorks}
							onValueChange={(cursor: boolean) => change({ cursor })}
						/>
						{s.cursor && cursorWorks ? (
							<>
								<TableSwitchRow
									label="Stretchy trail"
									subLabel="Stretches out behind itself as it moves."
									icon={rowIcon('WaveIcon', 'MagicWandIcon')}
									value={s.cursorTrail}
									onValueChange={(cursorTrail: boolean) => change({ cursorTrail })}
								/>
								<FieldRow label={`Cursor speed — ${cursorSpeed}`} description="Higher catches up faster.">
									<Slider
										step={1}
										value={cursorSpeed}
										minimumValue={6}

										minValue={6}
										maximumValue={40}

										maxValue={40}
										onValueChange={updateCursorSpeed}
									onChange={updateCursorSpeed}
									onSlidingComplete={updateCursorSpeed}
									onChangeEnd={updateCursorSpeed}
									/>
								</FieldRow>
							</>
						) : null}
					</TableRowGroup>

					<TableRowGroup hasIcons>
						<TableSwitchRow
							label="Every text field"
							subLabel="Search, profile and settings boxes too, not just the message box. Password fields never animate."
							icon={rowIcon('GlobeEarthIcon', 'SearchIcon')}
							value={s.everywhere}
							onValueChange={(everywhere: boolean) => change({ everywhere })}
						/>
					</TableRowGroup>
					<Credit />
				</Stack>
			</ScrollView>
		</Page>
	)
}
