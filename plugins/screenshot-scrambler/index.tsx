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
import { closeOptions, HeaderButton, NativeDmHeaderAction, openOptions, showButtonDiagnostic, stopScramble, toggleScramble } from './overlay'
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

// Channel-info keeps Discord's native action component locally; server chat and DMs
// use their own independent button implementations.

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


function injectAfterPersistentSearch(node: ReactNode): ReactNode {
	if (Array.isArray(node)) {
		let changed = false
		const next = node.map(item => {
			const updated = injectAfterPersistentSearch(item)
			changed ||= updated !== item
			return updated
		})
		return changed ? next : node
	}
	if (!isReactElementLike(node)) return node
	const props = node.props ?? {}
	const children = props.children
	const styleEntries = (Array.isArray(props.style) ? props.style : [props.style])
		.filter(value => value && typeof value === 'object')
	const isHorizontalRow = styleEntries.some(style => style.flexDirection === 'row')
	if (
		isHorizontalRow &&
		Array.isArray(children) &&
		children.length > 0 &&
		!children.some(child =>
			isReactElementLike(child) &&
			(child.key === 'screenshot-scrambler-server-header-button' ||
				child.key === 'screenshot-scrambler-server-header-action' ||
				child.props?.accessibilityLabel === 'Enable Screenshot Scrambler' ||
				child.props?.accessibilityLabel === 'Disable Screenshot Scrambler'),
		)
	) {
		const search = children[0]
		const isSearchControl =
			isReactElementLike(search) &&
			(typeof search.props?.onPress === 'function' ||
				containsComponent(search, /SearchButtonContent|MagnifyingGlassIcon/i))
		if (isSearchControl) {
			// Duplicate Discord's actual Search pressable and replace only its icon.
			// This preserves the native button's shape, tint, sizing, and spacing.
			const nativeSearchAction = cloneElement(search, {
				key: 'screenshot-scrambler-server-header-action',
			})
			const injected = createElement(NativeDmHeaderAction, {
				action: nativeSearchAction,
				key: 'screenshot-scrambler-server-header-button',
			})
			return cloneElement(node, undefined, [search, injected, ...children.slice(1)])
		}
	}
	if (children == null) return node
	if (Array.isArray(children)) {
		let changed = false
		const next = children.map(child => {
			const updated = injectAfterPersistentSearch(child)
			changed ||= updated !== child
			return updated
		})
		return changed ? cloneElement(node, undefined, next) : node
	}
	const next = injectAfterPersistentSearch(children)
	return next === children ? node : cloneElement(node, undefined, next)
}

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

// Discord's compiled DM header can return arrays and nested legacy React
// elements. Search the whole subtree for the native search icon, then wrap only
// the Pressable that owns its onPress handler.
function containsComponent(node: unknown, pattern: RegExp, depth = 0): boolean {
	if (Array.isArray(node))
		return node.some(item => containsComponent(item, pattern, depth))
	if (!isReactElementLike(node)) return false
	const props = node.props ?? {}
	const icon = props.IconComponent ?? props.icon
	const iconName = componentName(icon?.type ?? icon)
	if (pattern.test(componentName(node.type)) || pattern.test(iconName)) return true
	return depth < 8 && containsComponent(props.children, pattern, depth + 1)
}

function withDmHeaderButton(node: ReactNode, audit: ButtonAudit): ReactNode {
	if (Array.isArray(node))
		return node.map(item => withDmHeaderButton(item, audit))
	if (!isReactElementLike(node)) return node

	const children = node.props.children
	const isSearchAction =
		typeof node.props.onPress === 'function' &&
		containsComponent(children, /MagnifyingGlassIcon/i)
	if (isSearchAction) {
		audit('DM native search Pressable found', {
			action: nodeSummary(node),
			iconTree: nodeSummary(children),
		})
		return (
			<Fragment key="screenshot-scrambler-dm-header">
				<NativeDmHeaderAction key="screenshot-scrambler-dm-header-button" action={node} />
				{node}
			</Fragment>
		)
	}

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
			showButtonDiagnostic(label)
		}
		showButtonDiagnostic('Screenshot Scrambler diagnostics armed; open each header to check its hook.')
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
					audit('DM PrivateChannelButtons module hook attached', { hasDefault: !!(module as any).default })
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

		// Anchor the server-chat button to GuildSearchAndInvite's persistent Search row.
		// The Invite action is conditional on canInvite, so it cannot be our insertion point.
		cleanup(
			getModules(
				withMemoOf('ConnectedGuildSearchAndInviteInner'),
				module => {
					const memo = (module as { default: { type: Render } }).default
					cleanup(
						instead(memo, 'type', function (this: unknown, args, original) {
							const element = Reflect.apply(original, this, args) as ReactNode
							if (!isReactElementLike(element) || componentName(element.type) !== 'GuildSearchAndInvite')
								return element
							const Inner = element.type as Render
						function ScramblerGuildSearchAndInvite(props: Props) {
							const rendered = Reflect.apply(Inner, this, [props]) as ReactNode
							return injectAfterPersistentSearch(rendered)
						}
						audit('Server-chat persistent Search row hook attached', {})
						return createElement(ScramblerGuildSearchAndInvite, element.props)
						}),
					)
				},
				{ returnNamespace: true },
			),
		)

		// IconActionButton is rendered inside the actual horizontal channel-header
		// action row. Add the toggle beside the Search action, not to ChannelActions'
		// outer wrapper (which places it on a separate line).
		cleanup(
			getModuleWithImportedPath<{ default: Render }>(
				'modules/main_tabs_v2/native/shared_components/IconActionButton.tsx',
				module => {
					audit('Channel-info IconActionButton module hook attached', { hasDefault: typeof module.default === 'function' })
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
								const isSearch =
									typeof name === 'string' && /MagnifyingGlassIcon/i.test(name)
								// This hook is exclusively for the channel-info search row.
								// Server-chat injection is handled separately above.
								if (!isSearch) return result
								audit('Channel-info native search action', {
									props: nodeSummary({ type: 'IconActionButton props', props }),
									result: nodeSummary(result),
								})
								return (
									<Fragment>
										<HeaderButton
											channelInfo
											nativeAction={original}
											nativeProps={props}
											key="screenshot-scrambler-channel-info-button"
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
							audit('DM PrivateChannelButtons render reached', {})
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