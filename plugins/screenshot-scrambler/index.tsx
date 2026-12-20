import { getModuleWithImportedPath } from '@valenced/discord/utils/modules/finders'
import { getModules } from '@valenced/modules/finders'
import {
	createFilterGenerator,
	withName,
} from '@valenced/modules/finders/filters'
import { after, instead } from '@valenced/patcher'
import { beforeJSX } from '@valenced/react/jsx-runtime'
import {
	Children,
	cloneElement,
	createElement,
	Fragment,
	isValidElement,
	useContext,
	useSyncExternalStore,
} from 'react'
import { closeOptions, HeaderButton, NativeDmHeaderAction, openOptions, stopScramble, toggleScramble } from './overlay'
import {
	getVersion,
	isActive,
	scrambleAs,
	scrambleChildren,
	scrambleRow,
	scrambleString,
	subscribeScramble,
	toggleReveal,
	Unscrambled,
} from './scramble'
import Settings from './settings'
import { configureStorage, defaults, loadSettings } from './storage'
import type { ReactElement, ReactNode } from 'react'
import { getAssetIdByName } from '@valenced/assets'
import type { ScramblerSettings } from './storage'

type Props = Record<string, any>
type Render = (props: Props, ...rest: unknown[]) => ReactNode
type ButtonAudit = (label: string, details: unknown) => void

// Captured from Discord's own channel-header action module and reused in server chat.
let NativeIconActionButton: Render | undefined
let NativeIconActionButtonProps: Props | undefined

// Log component structure and styling-relevant props without recording channel,
// server, user, or message identifiers.
function componentName(type: any): string {
	if (typeof type === 'string') return type
	return type?.displayName || type?.name || type?.render?.displayName || type?.render?.name || 'unknown'
}

function styleSummary(style: any): unknown {
	const allowed = new Set([
		'color', 'tintColor', 'backgroundColor', 'opacity', 'width', 'height',
		'borderRadius', 'padding', 'paddingHorizontal', 'paddingVertical',
		'margin', 'marginHorizontal', 'marginVertical',
	])
	const entries = (Array.isArray(style) ? style : [style])
		.filter(value => value && typeof value === 'object')
		.map(value => Object.fromEntries(
			Object.entries(value).filter(([key]) => allowed.has(key)),
		))
		.filter(value => Object.keys(value).length > 0)
	return entries.length ? entries : undefined
}

function nodeSummary(node: any, depth = 0): unknown {
	if (Array.isArray(node)) return node.slice(0, 8).map(item => nodeSummary(item, depth))
	if (!node || typeof node !== 'object' || !('props' in node)) return node == null ? null : typeof node
	const props = node.props ?? {}
	const icon = props.IconComponent ?? props.icon
	const summary: Props = {
		type: componentName(node.type),
		propKeys: Object.keys(props),
		icon: typeof icon === 'number' ? 'asset-id' : componentName(icon?.type ?? icon),
		style: styleSummary(props.style),
		buttonStyle: styleSummary(props.buttonStyle),
		iconStyle: styleSummary(props.iconStyle),
	}
	for (const key of ['variant', 'size', 'color', 'iconColor', 'buttonColor', 'backgroundColor', 'tintColor', 'opacity', 'iconSize', 'accessibilityRole', 'disabled', 'active', 'selected']) {
		if (props[key] !== undefined && ['string', 'number', 'boolean'].includes(typeof props[key]))
			summary[key] = props[key]
	}
	if (depth < 2 && props.children !== undefined)
		summary.children = nodeSummary(props.children, depth + 1)
	return summary
}

// Matches a module whose default export is React.memo(<function named `name`>).
const withMemoOf = createFilterGenerator<[name: string]>(
	([name], _id, exports) =>
		(exports as { default?: { type?: { name?: string } } } | undefined)?.default
			?.type?.name === name,
	([name]) => `screenshot-scrambler.memoOf(${name})`,
)

// DM list previews put a markup renderer inside the Text, and its output never
// reaches a Text patch, so scramble the markup it is given.
function withScrambledMarkup(node: unknown) {
	if (!isValidElement<Props>(node) || typeof node.props.markup !== 'string')
		return node
	return cloneElement(node, {
		markup: scrambleAs(node.props.markup, 'messages'),
	})
}

// Passes through untouched unless scrambling is active.
function scrambledText(
	this: unknown,
	args: Parameters<Render>,
	original: Render,
): ReactNode {
	useSyncExternalStore(subscribeScramble, getVersion)
	const unscrambled = useContext(Unscrambled)
	const [props, ...rest] = args
	if (!isActive() || unscrambled) return Reflect.apply(original, this, args)
	const children = scrambleChildren(props.children)
	return Reflect.apply(original, this, [
		{
			...props,
			children: Array.isArray(children)
				? children.map(withScrambledMarkup)
				: withScrambledMarkup(children),
		},
		...rest,
	])
}

// React Native's Text renders almost every string outside the chat list. Discord's own
// Text components capture it before plugins start, so patch it while this script is
// evaluated.
getModules(
	withName('TextImpl'),
	module => {
		instead(module as { default: Render }, 'default', scrambledText)
	},
	{ returnNamespace: true },
)

// While scrambled, tapping a message reveals it like a spoiler instead of opening it.
function withRevealOnTap(node: ReactNode): ReactNode {
	if (!isValidElement<Props>(node)) return node
	const onTapMessage = node.props.onTapMessage
	if (typeof onTapMessage === 'function')
		return cloneElement(node, {
			onTapMessage: (event: { nativeEvent?: Props }) => {
				const id = event?.nativeEvent?.messageId
				if (isActive() && id != null) toggleReveal(String(id))
				else onTapMessage(event)
			},
		})
	if (node.type !== Fragment) return node
	return cloneElement(
		node,
		undefined,
		Children.map(node.props.children, withRevealOnTap),
	)
}


// Discord's compiled DM header may contain legacy React elements that
// React.isValidElement does not recognize. Accept the element shape used by
// Discord so the traversal can reach the native search PressableOpacity.
function isReactElementLike(value: unknown): value is ReactElement<Props> {
	return typeof value === 'object' && value !== null &&
		'$$typeof' in value && 'props' in value &&
		typeof (value as { props?: unknown }).props === 'object'
}

// Insert the toggle immediately before the native search action.
function withDmHeaderButton(node: ReactNode, audit: ButtonAudit): ReactNode {
	if (!isReactElementLike(node)) return node
	const child = node.props.children
	const iconName = isReactElementLike(child) ? componentName(child.type) : ''
	if (/MagnifyingGlassIcon/i.test(iconName)) {
		audit('DM header search action and neighboring structure', {
			action: nodeSummary(node),
			icon: nodeSummary(child),
		})
		return <NativeDmHeaderAction key="screenshot-scrambler-dm-header-button" action={node} />
	}
	const children = node.props.children
	if (Array.isArray(children)) {
		const next = children.map(item => withDmHeaderButton(item, audit))
		return cloneElement(node, undefined, ...next)
	}
	if (children != null) {
		const next = withDmHeaderButton(children, audit)
		return next === children ? node : cloneElement(node, undefined, next)
	}
	return node
}

export default plugin<{ jsonStorage: ScramblerSettings }>({
	jsonStorage: { load: true, default: defaults },
	SettingsComponent: Settings,
	stop({ plugin }) {
		plugin.requireReload()
	},
	start({ cleanup, jsonStorage, plugin, logger }) {
		const audited = new Set<string>()
		const audit: ButtonAudit = (label, details) => {
			if (audited.has(label)) return
			audited.add(label)
			logger.log(`[Screenshot Scrambler Button Audit] ${label}: ${JSON.stringify(details)}`)
		}
		if (plugin.startedLate) {
			plugin.requireReload()
			return
		}
		configureStorage(jsonStorage)
		void loadSettings().catch(error => plugin.reportError(error))
		cleanup(() => {
			stopScramble()
			closeOptions()
		})

		// Discord's design Text (server, channel and category names) renders the native
		// text view directly instead of going through React Native's Text.
		cleanup(
			getModuleWithImportedPath<{ Text: Render }>(
				'design/components/Text/native/Text.tsx',
				module => {
					cleanup(instead(module, 'Text', scrambledText))
				},
			),
		)

		// Bios and pronouns are free text, so they are never in the dictionary.
		for (const [name, prop] of [
			['BioText', 'bio'],
			['UserProfilePrimaryInfo', 'pronouns'],
		] as const)
			cleanup(
				getModules(
					withName(name),
					module => {
						cleanup(
							instead(
								module as { default: Render },
								'default',
								function (this: unknown, args, original) {
									useSyncExternalStore(subscribeScramble, getVersion)
									const [props, ...rest] = args
									const text = props[prop]
									if (!isActive() || typeof text !== 'string')
										return Reflect.apply(original, this, args)
									return Reflect.apply(original, this, [
										{ ...props, [prop]: scrambleAs(text, 'statuses') },
										...rest,
									])
								},
							),
						)
					},
					{ returnNamespace: true },
				),
			)

		// The chat screen keeps its own reference to the input, so swap it where the
		// element is created to scramble the "Message @name" placeholder.
		cleanup(
			getModules(
				withName('ChatInputNativeComponent'),
				module => {
					const ChatInput = (module as { default: Render }).default
					function ScrambledChatInput(props: Props) {
						useSyncExternalStore(subscribeScramble, getVersion)
						const { placeholder } = props
						return ChatInput(
							typeof placeholder === 'string'
								? { ...props, placeholder: scrambleString(placeholder) }
								: props,
						)
					}
					cleanup(
						beforeJSX(ChatInput, ([, props, key]) => [
							ScrambledChatInput,
							props,
							key,
						]),
					)
				},
				{ returnNamespace: true },
			),
		)

		// Chat messages are native rows built from data.
		cleanup(
			getModules(
				withName('RowManager'),
				module => {
					const proto = (
						module as {
							default: { prototype: { generate(...args: unknown[]): unknown } }
						}
					).default.prototype
					cleanup(after(proto, 'generate', row => scrambleRow(row)))
				},
				{ returnNamespace: true },
			),
		)

		// The chat only rebuilds rows when its options change. Nudge the width by a
		// fraction of a pixel on every toggle, and make taps reveal a message.
		cleanup(
			getModules(
				withMemoOf('MessagesRenderer'),
				module => {
					const memo = (module as { default: { type: Render } }).default
					cleanup(
						instead(memo, 'type', function (this: unknown, args, original) {
							const version = useSyncExternalStore(
								subscribeScramble,
								getVersion,
							)
							const [props, ...rest] = args as [Props, ...unknown[]]
							const width = props.containerWidth
							const result = Reflect.apply(original, this, [
								typeof width === 'number'
									? { ...props, containerWidth: width + (version % 2) * 0.001 }
									: props,
								...rest,
							]) as ReactNode
							return withRevealOnTap(result)
						}),
					)
				},
				{ returnNamespace: true },
			),
		)

		// GuildSearchAndInvite imports the IconButton module as a namespace and calls
		// its named IconButton export. getModuleWithImportedPath returns that module's
		// exports directly, so patch the named function (not a nested IconButton field).
		cleanup(
			getModuleWithImportedPath<{ IconButton: Render }>(
				'design/components/Button/native/IconButton.native.tsx',
				module => {
					if (typeof module.IconButton !== 'function') return
					cleanup(
						instead(
							module,
							'IconButton',
							function (this: unknown, args, original) {
								const [props, ...rest] = args
								const result = Reflect.apply(original, this, args)
								const label = props?.accessibilityLabel
								if (
									typeof label !== 'string' ||
									!/(invite|add friends)/i.test(label)
								)
									return result
								audit('Server-chat native IconButton action', {
									props: nodeSummary({ type: 'IconButton props', props }),
									result: nodeSummary(result),
								})
								if (!NativeIconActionButton || !NativeIconActionButtonProps) {
									audit('Server-chat native IconActionButton unavailable', {
										fallback: 'Original Invite action only; waiting for native component module',
									})
									return result
								}
								// Reuse the exact native IconActionButton component used by
								// the working channel-info placement.
								const injected = createElement(HeaderButton, {
									channelInfo: true,
									nativeAction: NativeIconActionButton,
									nativeProps: NativeIconActionButtonProps,
									key: 'screenshot-scrambler-server-header-button',
								})
								return (
									<Fragment>
										{injected}
										{result}
									</Fragment>
								)
							},
						),
					)
				},
			),
		)

		// IconActionButton is rendered inside the actual horizontal channel-header
		// action row. Add the toggle beside the Search action, not to ChannelActions'
		// outer wrapper (which places it on a separate line).
		cleanup(
			getModuleWithImportedPath<{ default: Render }>(
				'modules/main_tabs_v2/native/shared_components/IconActionButton.tsx',
				module => {
					NativeIconActionButton = module.default
					cleanup(
						instead(
							module,
							'default',
							function (this: unknown, args, original) {
								const [props, ...rest] = args
								const result = Reflect.apply(original, this, args)
								const icon = props?.IconComponent
								const name =
									typeof icon === 'function'
										? icon.displayName || icon.name
										: icon?.type?.displayName || icon?.type?.name
								const label = [
									props?.accessibilityLabel,
									props?.label,
									props?.tooltip,
									props?.title,
								].filter(value => typeof value === 'string').join(' ')
								const isSearch = typeof name === 'string' && /MagnifyingGlassIcon/i.test(name)
								const isInvite =
									typeof name === 'string' &&
									/(Invite|AddFriend|PersonAdd|UserPlus|Friends)/i.test(name) ||
									/Invite Friends/i.test(label)
								if (!isSearch && !isInvite) return result
								if (isSearch) NativeIconActionButtonProps = props
								audit(`Channel-info IconActionButton ${isSearch ? 'search' : 'invite'} action`, {
									props: nodeSummary({ type: 'IconActionButton props', props }),
									result: nodeSummary(result),
								})
								return (
									<Fragment>
										<HeaderButton
											channelInfo={isSearch}
											nativeAction={isSearch ? original : undefined}
											nativeProps={isSearch ? props : undefined}
											variant={isInvite ? "server" : "default"}
											key={isSearch
												? "screenshot-scrambler-header-button"
												: "screenshot-scrambler-server-header-button"}
										/>
										{result}
									</Fragment>
								)
							},
						),
					)
				},
			),
		)

		// Individual DM headers render call, video and search actions through
		// PrivateChannelButtons. Insert the scrambler immediately before Search.
		cleanup(
			getModules(
				withMemoOf('PrivateChannelButtons'),
				module => {
					const memo = (module as { default: { type: Render } }).default
					cleanup(
						instead(memo, 'type', function (this: unknown, args, original) {
							const result = Reflect.apply(original, this, args) as ReactNode
							return withDmHeaderButton(result, audit)
						}),
					)
				},
				{ returnNamespace: true },
			),
		)

	},
})