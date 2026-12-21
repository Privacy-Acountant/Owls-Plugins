import { Tokens } from '@valenced/discord/common/tokens'
import { Design } from '@valenced/discord/design'
import { Stores } from '@valenced/discord/flux'
import { ReactNativeSafeAreaContext as SafeArea } from '@valenced/externals/react-native-safe-area-context'
import {
	createElement,
	Fragment,
	memo,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from 'react'
import { Dimensions, ScrollView, StyleSheet, View } from 'react-native'
import { buzz, gh, menus, ui } from './discord'
import {
	begin,
	DragLayer,
	dragging,
	end,
	InSidebar,
	move,
	moveNode,
	scroller,
	sideRefs,
	useDragging,
} from './drag'
import { icon } from './icon'
import {
	addAnimationListener,
	closeAll,
	getAnimationProgress,
	homeItem,
	slide,
	useDisplay,
	useSliding,
} from './state'
import { useOptions } from './store'
import type { Group } from './state'

const railWidth = () => {
	try {
		return ui.wrapSize?.() ?? 72
	} catch {
		return 72
	}
}

const usesDrawer = () => {
	try {
		return !!ui.drawer?.()
	} catch {
		return false
	}
}

const getColumnLayout = (rail: number, count: number, panelBase = rail) => {
	const screenWidth = Dimensions.get('window').width
	// Keep at least 160 points available for the channel/server panel.
	// Folder columns stay at their normal rail width; excess columns scroll.
	const available = Math.max(0, screenWidth - panelBase - 160)
	return { viewportWidth: Math.min(rail * count, available) }
}

export function Home({ real, p }: { real: any; p: any }) {
	const options = useOptions()
	const w = options.columnWidth ?? railWidth()
	const drawer = usesDrawer()
	useEffect(() => {
		if (drawer) return
		homeItem(true)
		return () => homeItem(false)
	}, [drawer])
	return (
		<>
			{/* Render the column first so the server rail draws over it while it is tucked underneath. */}
			{!drawer && <Sidebar w={w} />}
			{createElement(real, p)}
			{!drawer && <DragLayer />}
		</>
	)
}

export function Panel(p: any) {
	const options = useOptions()
	const w = options.columnWidth ?? railWidth()
	const drawer = usesDrawer()
	const originalStyle = StyleSheet.flatten(p.style)
	const base = typeof originalStyle?.left === 'number' ? originalStyle.left : w
	const list = useDisplay()
	const { viewportWidth } = getColumnLayout(w, list.length, base)
	const { moving, open } = slide()
	const shift = drawer ? 0 : viewportWidth
	const panelRef = useRef<View>(null)
	const originalRef = p.ref
	const attachPanel = useCallback((node: View | null) => {
		panelRef.current = node
		if (typeof originalRef === 'function') {
			const cleanup = originalRef(node)
			if (typeof cleanup === 'function') return () => {
				panelRef.current = null
				cleanup()
			}
		} else if (originalRef != null) originalRef.current = node
	}, [originalRef])
	const originalTransform = Array.isArray(originalStyle?.transform) ? originalStyle.transform : []
	useLayoutEffect(() => {
		if (!moving || !shift) return
		const update = (value: number) => {
			panelRef.current?.setNativeProps?.({
				style: { transform: [...originalTransform, { translateX: shift * value }] },
			})
		}
		const unsub = addAnimationListener(update)
		update(getAnimationProgress())
		return unsub
	}, [moving, shift, originalTransform])
	// Keep the original panel component compatible with Valenced. Only
	// translate during motion; change the layout's left at the boundaries.
	return createElement(View, {
		...p,
		bfPanel: true,
		ref: attachPanel,
		style: [
			p.style,
			{ left: base + (!moving && open ? shift : 0) },
			moving && shift !== 0
				? { transform: [...originalTransform, { translateX: shift * getAnimationProgress() }] }
				: null,
		],
	})
}

function Sidebar({ w }: { w: number }) {
	const o = useOptions()
	const G = gh()
	const list = useDisplay()
	const { viewportWidth } = getColumnLayout(w, list.length)
	const scrollRef = useRef<any>(null)
	const scrollX = useRef(0)
	const contentWidth = useRef(w * list.length)
	const viewportWidthRef = useRef(viewportWidth)
	const [hasHorizontalOverflow, setHasHorizontalOverflow] = useState(
		contentWidth.current - viewportWidth > 2,
	)
	const syncScrollBounds = () => {
		const max = Math.max(0, contentWidth.current - viewportWidthRef.current)
		const next = Math.min(scrollX.current, max)
		if (next !== scrollX.current) {
			scrollX.current = next
			scrollRef.current?.scrollTo?.({ x: next, animated: false })
		}
		setHasHorizontalOverflow(max > 2)
	}
	const horizontalScrollGesture = useMemo(() => {
		if (!G?.Gesture?.Native) return null
		// Give folder scrolling priority only when the strip actually overflows.
		// If all folders fit, leave Discord's swipe-to-chat gesture untouched.
		return G.Gesture.Native()
			.disallowInterruption(hasHorizontalOverflow)
			.shouldCancelWhenOutside(false)
	}, [G, hasHorizontalOverflow])
	// Only animate columns added after the initial sidebar has opened.
	const previousIds = useRef<number[]>(list.map(g => g.id))
	const animateIds = new Set(
		previousIds.current.length
			? list.filter(g => !previousIds.current.includes(g.id)).map(g => g.id)
			: [],
	)
	useEffect(() => {
		previousIds.current = list.map(g => g.id)
	}, [list])
	const top = SafeArea.useSafeAreaInsets().top
	const many = list.length > 1
	const header = o.header === 'always' || (o.header === 'many' && many)

	const bodyRef = useRef<View>(null)
	useLayoutEffect(() => {
		const update = (value: number) => {
			bodyRef.current?.setNativeProps?.({
				style: { opacity: value, transform: [{ translateX: -w * (1 - value) }] },
			})
		}
		const unsub = addAnimationListener(update)
		update(getAnimationProgress())
		return unsub
	}, [w])
	const progress = getAnimationProgress()
	const body = (
		<View
			ref={bodyRef}
			collapsable={false}
			style={{
				position: 'absolute', top: 0, bottom: 0, left: w,
				width: viewportWidth,
				opacity: progress,
				transform: [{ translateX: -w * (1 - progress) }],
			}}
			pointerEvents={list.length ? 'auto' : 'none'}
		>
			{horizontalScrollGesture ? (
				<G.GestureDetector gesture={horizontalScrollGesture}>
					<ScrollView
						ref={scrollRef}
						onLayout={e => {
							viewportWidthRef.current = e.nativeEvent.layout.width
							syncScrollBounds()
						}}
						onContentSizeChange={width => {
							contentWidth.current = width
							syncScrollBounds()
						}}
						onScroll={e => {
							scrollX.current = e.nativeEvent.contentOffset.x
							const max = Math.max(0, contentWidth.current - viewportWidthRef.current)
							const hasOverflow = max > 2
							setHasHorizontalOverflow(current => current === hasOverflow ? current : hasOverflow)
						}}
						scrollEventThrottle={16}
						style={{ flex: 1 }}
						horizontal
				showsHorizontalScrollIndicator={false}
					decelerationRate={0.99}
				contentContainerStyle={{ width: w * list.length, flexGrow: 0, flexDirection: 'row', alignItems: 'stretch' }}
				overScrollMode="always"
				nestedScrollEnabled
			>
						{list.map(g => (
							<FolderColumn
						key={g.id}
						g={g}
						header={header}
						names={o.names}
						top={top}
						w={w}
						animate={o.animate && animateIds.has(g.id)}
						duration={o.animationDuration ?? 216}
					/>
						))}
					</ScrollView>
				</G.GestureDetector>
			) : (
				<ScrollView
					ref={scrollRef}
						onLayout={e => {
							viewportWidthRef.current = e.nativeEvent.layout.width
							syncScrollBounds()
						}}
						onContentSizeChange={width => {
							contentWidth.current = width
							syncScrollBounds()
						}}
						onScroll={e => {
							scrollX.current = e.nativeEvent.contentOffset.x
							const max = Math.max(0, contentWidth.current - viewportWidthRef.current)
							const hasOverflow = max > 2
							setHasHorizontalOverflow(current => current === hasOverflow ? current : hasOverflow)
						}}
						scrollEventThrottle={16}
					style={{ flex: 1 }}
					horizontal
					showsHorizontalScrollIndicator={false}
					decelerationRate={0.99}
					contentContainerStyle={{ width: w * list.length, flexGrow: 0, flexDirection: 'row', alignItems: 'stretch' }}
					overScrollMode="always"
					nestedScrollEnabled
				>
					{list.map(g => (
						<FolderColumn key={g.id} g={g} header={header} names={o.names} top={top} w={w} animate={o.animate && animateIds.has(g.id)} duration={o.animationDuration ?? 216} />
					))}
				</ScrollView>
			)}
		</View>
	)
	return (
		<InSidebar.Provider value>
			{o.swipe && list.length <= 1 ? <Swipe w={w}>{body}</Swipe> : body}
		</InSidebar.Provider>
	)
}

function FolderColumn({
	g,
	header,
	names,
	top,
	w,
	animate,
	duration,
}: {
	g: Group
	header: boolean
	names: boolean
	top: number
	w: number
	animate: boolean
	duration: number
}) {
	const entering = useRef(animate).current
	const enter = useRef(entering ? 0 : 1)
	const offset = Math.min(16, w * 0.25)
	const ref = useRef<View>(null)
	useEffect(() => {
		const from = enter.current
		if (from === 1) return
		let frame: number
		let startedAt: number | undefined
		const ms = Math.max(50, Math.min(800, duration))
		const tick = (now: number) => {
			if (startedAt === undefined) startedAt = now
			const t = Math.min(1, (now - startedAt) / ms)
			enter.current = from + (1 - from) * (1 - (1 - t) ** 3)
			ref.current?.setNativeProps?.({
				style: {
					opacity: enter.current,
					transform: [{ translateX: -offset * (1 - enter.current) }],
				},
			})
			if (t < 1) frame = requestAnimationFrame(tick)
		}
		frame = requestAnimationFrame(tick)
		return () => cancelAnimationFrame(frame)
	}, [duration, offset])
	return (
		<View
			ref={ref}
			collapsable={false}
			pointerEvents="box-none"
			style={{
				width: w,
				flexShrink: 0,
				height: '100%',
				opacity: enter.current,
				transform: [{ translateX: -offset * (1 - enter.current) }],
			}}
		>
			<Folder g={g} header={header} names={names} top={top} w={w} />
		</View>
	)
}

function Swipe({ w, children }: { w: number; children: any }) {
	const G = gh()
	const gesture = useMemo(() => {
		if (!G?.Gesture) return null
		return G.Gesture.Pan()
			.runOnJS(true)
			.activeOffsetX([-14, 9999])
			.failOffsetY([-12, 12])
			.onEnd((e: any) => {
				if (e.translationX < -w * 0.4 || e.velocityX < -600) closeAll()
			})
	}, [G, w])
	if (!gesture) return children
	return <G.GestureDetector gesture={gesture}>{children}</G.GestureDetector>
}

const Folder = memo(function Folder({
	g,
	header,
	names,
	top,
	w,
}: {
	g: Group
	header: boolean
	names: boolean
	top: number
	w: number
}) {
	const Guild = ui.Guild
	const F = ui.Folder
	const Text = (Design as any).Text
	const bg = useFolderColor(g.color)
	const label = header && names && !!g.name && Text
	const lifted = useDragging() === g.id
	return (
		<View style={{ width: w, height: '100%', alignItems: 'center' }}>
			<View
				pointerEvents="none"
				style={{
					position: 'absolute',
					top: 0,
					bottom: 0,
					left: (w - BG) / 2,
					width: BG,
					borderRadius: 16,
					backgroundColor: bg,
				}}
			/>
			<ScrollView
				style={{ flex: 1, width: w }}
				contentContainerStyle={{
					alignItems: 'center',
					paddingTop: top + GAP / 2,
					paddingBottom: 96 + GAP / 2,
					minHeight: '100%',
				}}
				showsVerticalScrollIndicator={false}
				nestedScrollEnabled
				overScrollMode="always"
			>
				{header && F && (
					<Hold w={w} folder={g}>
						<View style={{ height: HEAD, width: w, overflow: 'hidden' }}>
							<View style={{ marginTop: (HEAD - ROW) / 2 }}>
								<SideFolder
									id={g.id}
									expanded
									name={g.name}
									color={g.color ?? undefined}
									childNodes={g.node.children}
								/>
							</View>
						</View>
					</Hold>
				)}
				{label && (
					<Text
						variant="text-xxs/semibold"
						color="text-muted"
						numberOfLines={1}
						style={{
							opacity: lifted ? 0 : 1,
							maxWidth: BG - 6,
							marginTop: -3,
							marginBottom: 3,
							textAlign: 'center',
						}}
					>
						{g.name}
					</Text>
				)}
				{Guild && <GuildRows ids={g.guildIds} w={w} Guild={Guild} />}
			</ScrollView>
		</View>
	)
})
const GuildRows = memo(function GuildRows({
	ids,
	w,
	Guild,
}: {
	ids: string[]
	w: number
	Guild: any
}) {
	// Spread mounting work across frames so large folders don't create every
	// server icon and long-press gesture in one expensive render.
	const [visible, setVisible] = useState(8)
	const sliding = useSliding()
	useEffect(() => {
		// Avoid mounting additional icons while the main strip is moving.
		if (sliding || visible >= ids.length) return
		const frame = requestAnimationFrame(() => {
			setVisible(current => Math.min(ids.length, current + 4))
		})
		return () => cancelAnimationFrame(frame)
	}, [ids, visible, sliding])
	return (
		<>
			{ids.slice(0, visible).map(id => (
				<Hold key={id} w={w} guildId={id}>
					{createElement(Guild, { guildId: id })}
				</Hold>
			))}
		</>
	)
})

const ICON = 48
const ROW = 60
const HEAD = 32
const GAP = 12
const BG = 56

const hex = (n: number) =>
	`#${(n >>> 0).toString(16).padStart(6, '0').slice(-6)}`

function useFolderColor(color?: number | null) {
	const D = Design as any
	const t = (Tokens as any).default ?? Tokens
	const base = D.useToken?.(t.colors.GUILD_FOLDER_BACKGROUND)
	const alpha = D.useToken?.(t.modules?.mobile?.GUILD_FOLDER_COLOR_OPACITY)
	if (color == null) return base
	const a = Math.round((typeof alpha === 'number' ? alpha : 0.15) * 255)
	return hex(color) + a.toString(16).padStart(2, '0')
}

function Hold({
	w,
	guildId,
	folder,
	children,
}: {
	w: number
	guildId?: string
	folder?: Group
	children: any
}) {
	const G = gh()
	const { menu } = menus()
	const state = menu?.useContextMenuState?.()
	const ref = useRef<View>(null)
	const dragId = guildId ?? folder?.id
	useEffect(
		() => () => {
			if (dragId != null && dragging()) end(false)
		},
		[dragId],
	)
	const gesture = useMemo(() => {
		if (!G?.Gesture || !state) return null
		let items: any[] = []
		let start = { x: 0, y: 0 }
		let pulling = false
		const close = (cancel?: boolean) => {
			const i = state.activeIndex.get()
			state.activeIndex.set(-1)
			menus().menu.hideContextMenu()
			if (!cancel) items[i]?.action?.()
		}
		const show = () => {
			const { menu: m, guildItems, folderItems } = menus()
			let title: string | undefined
			let key = ''
			try {
				if (folder) {
					items = folderItems?.getGuildFolderMenuItems?.(folder.id) ?? []
					title = folder.name ?? undefined
					key = String(folder.id)
				} else if (guildId) {
					const guild = S.GuildStore.getGuild(guildId)
					items = [
						...(guildItems?.(
							guildId,
							S.SortedGuildStore.getGuildsTree().version,
						) ?? []),
					]
					const parent =
						S.SortedGuildStore.getGuildsTree().getNode(guildId)?.parentId
					if (parent != null)
						items.push({
							IconComponent: icon('DoorExitIcon'),
							label: 'Remove from folder',
							action: () => moveNode(guildId, parent, true),
						})
					title = guild?.name
					key = guildId
				}
			} catch {}
			if (!items?.length) return
			ref.current?.measureInWindow((x, y, ww, hh) => {
				const top = y + (hh - ICON) / 2
				const left = x + (ww - ICON) / 2
				const { height } = Dimensions.get('window')
				const below = top < height * 0.65
				m.resetContextMenuState?.(state)
				buzz('IMPACT_MEDIUM')
				m.showContextMenu({
					key,
					title,
					items,
					x: left + ICON + 12,
					y: below ? top : height - top - ICON,
					positionX: 'left',
					positionY: below ? 'below' : 'above',
					width: ICON,
					height: ICON,
					state,
					dividerIndexes: [],
					keyboardShouldPersistTaps: 'never',
					requestClose: close,
					onClose: () => {},
				})
			})
		}
		return G.Gesture.Pan()
			.runOnJS(true)
			.activateAfterLongPress(500)
			.onStart((e: any) => {
				start = { x: e.absoluteX, y: e.absoluteY }
				pulling = false
				show()
			})
			.onUpdate((e: any) => {
				if (dragId == null) return
				if (!pulling) {
					const dx = e.absoluteX - start.x
					const dy = e.absoluteY - start.y
					if (dx * dx + dy * dy < 100) return
					pulling = true
					try {
						menus().menu.hideContextMenu()
					} catch {}
					begin(dragId, e.absoluteX, e.absoluteY)
					return
				}
				move(e.absoluteX, e.absoluteY)
			})
			.onEnd(() => {
				if (pulling) end(true)
			})
			.onFinalize((_: any, ok: boolean) => {
				if (pulling && dragging()) end(!!ok)
				pulling = false
			})
	}, [G, state, guildId, folder?.id])
	const body = (
		<View
			ref={v => {
				;(ref as any).current = v
				if (!guildId) return
				if (v) sideRefs.set(guildId, v)
				else sideRefs.delete(guildId)
			}}
			collapsable={false}
			style={{
				width: w,
				alignItems: 'center',
			}}
		>
			{children}
		</View>
	)
	if (!gesture) return body
	return <G.GestureDetector gesture={gesture}>{body}</G.GestureDetector>
}

function SideFolder(p: any) {
	ui.side = true
	try {
		return ui.Folder.type(p)
	} finally {
		ui.side = false
	}
}

const S: any = new Proxy({}, { get: (_, k) => (Stores as any)[k] })

function folderState(id: number) {
	const f = S.SortedGuildStore.getGuildFolderById?.(id)
	const ids: string[] = f?.guildIds ?? []
	const all = S.GuildReadStateStore.getMutableGuildStates?.() ?? {}
	const sel = S.SelectedGuildStore.getGuildId()
	let unread = false
	let high = 0
	let low = 0
	for (const g of ids) {
		const st = all[g]
		if (!st) continue
		unread ||= !!st.unread
		high += st.highImportanceMentionCount ?? 0
		low += st.lowImportanceMentionCount ?? 0
	}
	return `${unread ? 1 : 0}|${high}|${low}|${sel && ids.includes(sel) ? 1 : 0}`
}

function useFolderState(id: number) {
	const sub = useMemo(
		() => (cb: () => void) => {
			const stores = [
				S.GuildReadStateStore,
				S.SelectedGuildStore,
				S.SortedGuildStore,
			]
			for (const s of stores) s.addChangeListener(cb)
			return () => {
				for (const s of stores) s.removeChangeListener(cb)
			}
		},
		[],
	)
	const [u, h, l, sel] = useSyncExternalStore(sub, () => folderState(id))
		.split('|')
		.map(Number)
	return { unread: !!u, high: h, low: l, selected: !!sel }
}

export function RailFolder({ as, folderId, native, ...p }: any) {
	const st = useFolderState(folderId)
	const mentions = st.high + st.low
	const b =
		ui.badge?.({
			mentionCount: mentions,
			isMentionLowImportance: st.high === 0 && st.low > 0,
		}) ?? {}
	if (native) return createElement(as, p)
	return createElement(as, {
		...p,
		selected: st.selected,
		unread: st.unread && !st.selected,
		externalChildren: createElement(
			Fragment,
			null,
			p.externalChildren,
			b.badge,
		),
		cutouts: b.cutouts,
	})
}
