import {
	ActionSheetActionCreators,
	ToastActionCreators,
} from '@valenced/discord/actions'
import { Design } from '@valenced/discord/design'
import { Stores } from '@valenced/discord/flux'
import { getModules } from '@valenced/modules/finders'
import {
	withName,
	withProps,
} from '@valenced/modules/finders/filters'
import { instead } from '@valenced/patcher'
import { lookupGeneratedIconComponent } from '@valenced/utils/discord'
import { cloneElement, createElement, isValidElement } from 'react'
import { StyleSheet, View } from 'react-native'
import ReplySheet from './reply-sheet'
import type { FC, ReactElement } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'

const ALERT_KEY = 'k1ngop.profile-replies'
const CUSTOM_STATUS = 4

interface Target {
	userId: string
	text: string
}

interface StatusActivity {
	type?: number
	state?: string
	emoji?: { id?: string; name?: string; animated?: boolean } | null
}

interface StatusPillProps {
	customStatusActivity?: StatusActivity
	user?: { id: string }
}

type Pill<P> = (
	props: P,
) => ReactElement<{ style?: StyleProp<ViewStyle> }> | null

interface PresenceStore {
	getActivities(userId: string): StatusActivity[]
}

interface RelationshipStore {
	getFriendIDs(): string[]
}

interface UserStore {
	getUser(id: string): { globalName?: string; username?: string } | undefined
	getCurrentUser(): { id: string } | undefined
}

interface MessageActions {
	sendMessage(
		channelId: string,
		message: object,
		waitForChannelReady?: boolean,
		extra?: object,
	): Promise<{ ok?: boolean; status?: number; body?: unknown } | undefined>
}

interface ChannelActions {
	ensurePrivateChannel(userId: string): Promise<string | { id: string }>
}

const styles = StyleSheet.create({
	statusRow: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 6,
	},
})

const PLACEMENT_KEYS = new Set([
	'margin',
	'marginLeft',
	'marginRight',
	'marginTop',
	'marginBottom',
	'marginHorizontal',
	'marginVertical',
	'marginStart',
	'marginEnd',
	'position',
	'left',
	'right',
	'top',
	'bottom',
	'alignSelf',
	'transform',
])

// Unicode status emoji can be quoted directly. Discord custom emoji are not
// rendered inside the reply quote, so leave those out of the quoted text.
function statusText({ emoji, state }: StatusActivity) {
	const unicode = emoji && !emoji.id ? (emoji.name ?? '') : ''
	return `${unicode} ${state ?? ''}`.trim().replace(/\r?\n/g, ' ')
}

const snowflake = () => (BigInt(Date.now() - 1420070400000) << 22n).toString()

function withButton(
	el: ReactElement<{ style?: StyleProp<ViewStyle> }>,
	icon: ReturnType<typeof lookupGeneratedIconComponent>,
	onPress: () => void,
) {
	const style = (StyleSheet.flatten(el.props.style) ?? {}) as Record<
		string,
		unknown
	>
	const outer: Record<string, unknown> = { alignSelf: 'flex-start' }
	const inner: Record<string, unknown> = {}

	for (const key in style)
		(PLACEMENT_KEYS.has(key) ? outer : inner)[key] = style[key]

	return (
		<View style={outer}>
			<View style={styles.statusRow}>
				{cloneElement(el, { style: inner })}
				<Design.IconButton
					icon={icon}
					onPress={onPress}
					accessibilityLabel="Reply to status"
				/>
			</View>
		</View>
	)
}

export default plugin({
	start({ cleanup, plugin }) {
		const refs: {
			presence?: PresenceStore
			friends?: RelationshipStore
			messages?: MessageActions
			channels?: ChannelActions
		} = {}

		cleanup(
			getModules(withProps<PresenceStore>('getActivities'), m => {
				refs.presence ??= m
			}),
			getModules(withProps<RelationshipStore>('getFriendIDs'), m => {
				refs.friends ??= m
			}),
			getModules(
				withProps<MessageActions>('sendMessage'),
				m => {
					refs.messages ??= m
				},
			),
			getModules(withProps<ChannelActions>('ensurePrivateChannel'), m => {
				refs.channels ??= m
			}),
		)

		const ownerOf = (activity: StatusActivity) =>
			refs.friends
				?.getFriendIDs()
				.find(id =>
					refs.presence
						?.getActivities(id)
						?.some(a => a.type === CUSTOM_STATUS && a === activity),
				)

		const isFriend = (userId: string) =>
			!!refs.friends?.getFriendIDs().includes(userId)

		const isSelf = (userId: string) =>
			(Stores.UserStore as unknown as UserStore).getCurrentUser()?.id === userId

		const isEditable = (props: object) =>
			Object.entries(props).some(
				([key, value]) => /^(on)?edit/i.test(key) && value,
			)

		const nameOf = (userId: string) => {
			const user = (Stores.UserStore as unknown as UserStore).getUser(userId)
			return user?.globalName || user?.username || 'user'
		}

		async function send(target: Target, body: string) {
			try {
				const { channels, messages } = refs
				if (!channels || !messages)
					throw new Error(
						`Missing Discord module: ${channels ? 'sendMessage' : 'ensurePrivateChannel'}`,
					)

				const dm = await channels.ensurePrivateChannel(target.userId)
				const quote = target.text.replace(/\r?\n/g, '\n> ')
				const res = await messages.sendMessage(
					typeof dm === 'string' ? dm : dm.id,
					{
						content: `> -# *Replied to ${nameOf(target.userId)}'s status*\n> ${quote}\n${body}`,
						tts: false,
						invalidEmojis: [],
						validNonShortcutEmojis: [],
					},
					true,
					{ nonce: snowflake() },
				)

				if (res?.ok === false)
					throw new Error(
						`Send failed (${res.status}): ${JSON.stringify(res.body)}`,
					)

				ToastActionCreators.open(ALERT_KEY, { text: 'Reply sent' })
			} catch (error) {
				plugin.reportError(error)
			}
		}

		function openReply(target: Target) {
			ActionSheetActionCreators.openLazy(
				Promise.resolve({ default: ReplySheet }),
				ALERT_KEY,
				{
					name: nameOf(target.userId),
					subject: 'status',
					quote: target.text,
					onSend: (reply: string) => {
						ActionSheetActionCreators.hideActionSheet(ALERT_KEY)
						void send(target, reply)
					},
				},
			)
		}

		const ReplyIcon = lookupGeneratedIconComponent('ArrowAngleLeftUpIcon')

		function StatusPillWithReplyButton(
			allProps: StatusPillProps & { Pill: Pill<StatusPillProps> },
		) {
			const { Pill } = allProps
			const props = Object.fromEntries(
				Object.entries(allProps).filter(([key]) => key !== 'Pill'),
			) as StatusPillProps
			const el = Pill(props)
			const activity = props.customStatusActivity
			const userId = props.user?.id ?? (activity && ownerOf(activity))

			if (
				!isValidElement(el) ||
				!activity ||
				isEditable(props) ||
				!userId ||
				isSelf(userId) ||
				!isFriend(userId)
			)
				return el

			return withButton(el, ReplyIcon, () =>
				openReply({ userId, text: statusText(activity) }),
			)
		}

		cleanup(
			getModules(
				withName<Pill<StatusPillProps>>('UserProfileCustomStatusBubble'),
				module => {
					const namespace = module as unknown as {
						default?: Pill<StatusPillProps>
					}
					if (typeof namespace?.default !== 'function') {
						plugin.reportError(
							new Error('UserProfileCustomStatusBubble has no default export.'),
						)
						return
					}

					cleanup(
						instead(
							namespace as { default: Pill<StatusPillProps> },
							'default',
							(args, original) =>
								createElement(StatusPillWithReplyButton, {
									...args[0],
									Pill: original,
								}) as ReturnType<Pill<StatusPillProps>>,
						),
					)
				},
				{ returnNamespace: true },
			),
		)
	},
})
