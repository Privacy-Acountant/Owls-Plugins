# Better Animations

A Valenced Android plugin based on [Better Animations by Yumistra](https://github.com/Yumistra/Freestyle-Valenced/tree/main/plugins/better-animations).

Customizes motion across messages, lists, screens, modals, panels, server navigation, folders, sheets, menus, alerts, notifications, media, and button presses. Includes a global **No animations** mode.

## Performance and compatibility

- Reuses pre-indexed effect definitions to avoid repeated linear lookups in animation paths.
- Keeps the upstream bounded animation-configuration cache and compiled-worklet cache.
- Uses the repository's native Android plugin packaging so message and screen effects remain native.
- Each patch is guarded independently, and native hooks are released when the plugin stops.

Some animation modules depend on Discord internals and may vary across app versions. The plugin reports unsupported hooks rather than assuming every internal module is available.

## Settings

Open the plugin settings to configure each animation module, effect, duration, easing, direction, and exit behavior where supported. Preview controls are included in the settings page.

## Attribution and license

This plugin is based on Yumistra's Better Animations and is distributed under GPL-3.0. See [NOTICE.md](NOTICE.md) and the repository root [LICENSE](../../LICENSE) for attribution and license terms.

This is an unofficial distribution maintained by Privacy-Acountant; it is not an official Yumistra release.
