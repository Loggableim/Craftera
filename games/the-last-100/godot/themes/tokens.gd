class_name Last100ThemeTokens
extends Object
## Presentation tokens for THE LAST 100.
## Colors, frame metrics, and icon paths only.
## Not simulation state, currency balances, or rules.
##
## The editor window may open at 1280×720. That size is not a layout lock.
## Call layout_profile() with the live viewport and pick the matching shell.

const CHARCOAL := Color("1a1c1e")
const CHARCOAL_PANEL := Color("242628")
const CHARCOAL_RAISED := Color("2e3236")
const GOLD := Color("d4af37")
const GOLD_DIM := Color("a8882a")
const GOLD_TEXT := Color("eddc9a")
const INK := Color("e6e1d1")
const MUTED := Color("8c8a84")

const UTILITY_POWER := Color("f2b738")
const UTILITY_WATER := Color("59b8e0")
const UTILITY_AIR := Color("8cd1f2")
const UTILITY_FOOD := Color("73b861")
const UTILITY_HEALTH := Color("d15252")

const SURFACE_LANDSCAPE := Color("141618")
const CONCRETE := Color("7a766f")
const STEEL := Color("6b7380")
const ROCK := Color("3f3a36")

const TOUCH_MIN_SIZE := Vector2(48, 48)
const HUD_FONT_SIZE := 16
const HUD_TITLE_SIZE := 20

const ICON_SIZE := 24
const FRAME_MARGIN := 16
const CHIP_MARGIN := 12
const ALERT_MARGIN_LEFT := 22
const ALERT_MARGIN_TOP := 10
const ALERT_MARGIN_RIGHT := 12
const ALERT_MARGIN_BOTTOM := 10

const SPACE_COMPACT := 8
const SPACE_COMFORTABLE := 12
const SPACE_EXPANDED := 16
const PHONE_LANDSCAPE_MAX_HEIGHT := 520
const TABLET_MAX_HEIGHT := 900
const LABELED_MIN_WIDTH := 1120

const ALERT_INFO := GOLD
const ALERT_CAUTION := UTILITY_POWER
const ALERT_CRITICAL := UTILITY_HEALTH

const ICONS := {
	"food": "res://assets/ui/icons/icon_food.svg",
	"water": "res://assets/ui/icons/icon_water.svg",
	"air": "res://assets/ui/icons/icon_air.svg",
	"power": "res://assets/ui/icons/icon_power.svg",
	"gold": "res://assets/ui/icons/icon_gold.svg",
	"alert": "res://assets/ui/icons/icon_alert.svg",
	"pause": "res://assets/ui/icons/icon_pause.svg",
	"speed_1x": "res://assets/ui/icons/icon_speed_1x.svg",
	"rule": "res://assets/ui/icons/rule_gold.svg",
}

const FRAMES := {
	"panel": "res://assets/ui/frames/panel_frame.png",
	"button_normal": "res://assets/ui/frames/button_normal.png",
	"button_hover": "res://assets/ui/frames/button_hover.png",
	"button_pressed": "res://assets/ui/frames/button_pressed.png",
	"button_disabled": "res://assets/ui/frames/button_disabled.png",
	"chip": "res://assets/ui/frames/chip_frame.png",
	"alert": "res://assets/ui/frames/alert_chip.png",
	"alert_caution": "res://assets/ui/frames/alert_chip_caution.png",
	"alert_critical": "res://assets/ui/frames/alert_chip_critical.png",
}


static func layout_profile(viewport_size: Vector2) -> String:
	if viewport_size.x <= 0.0 or viewport_size.y <= 0.0:
		return "phone_landscape"
	if viewport_size.y > viewport_size.x:
		return "portrait_unsupported"
	if viewport_size.y <= float(PHONE_LANDSCAPE_MAX_HEIGHT) or viewport_size.x < float(LABELED_MIN_WIDTH):
		return "phone_landscape"
	if viewport_size.y <= float(TABLET_MAX_HEIGHT):
		return "tablet"
	return "desktop"
