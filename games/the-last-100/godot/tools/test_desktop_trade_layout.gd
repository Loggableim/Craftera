extends SceneTree

const DIALOG := preload("res://scenes/desktop_trade.tscn")

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	root.gui_embed_subwindows = true
	for viewport_size: Vector2i in [Vector2i(1100, 600), Vector2i(1600, 900)]:
		root.size = viewport_size
		root.content_scale_size = viewport_size
		var dialog := DIALOG.instantiate()
		root.add_child(dialog)
		var client := Last100HostSidecarClient.new()
		client.fetch_snapshot_on_ready = false
		dialog.add_child(client)
		client.connected = true
		dialog.set("_client", client)
		var offers: Array = []
		for i in range(8):
			offers.append({"id":"offer_%d" % i,"direction":"buy","resource":"medicine","quantity":2,"gold":25+i})
		dialog.set("_trade", {"active":true,"gold":0,"materials":{},"offers":offers})
		dialog.call("_render")
		dialog.call("_popup_fitted")
		await process_frame
		await process_frame
		var scroll := dialog.get_node_or_null("Fields/Scroll") as ScrollContainer
		var list := dialog.get_node_or_null("Fields/Scroll/Content/Offers") as VBoxContainer
		var status := dialog.get_node_or_null("Fields/Status") as Label
		var close: Button = dialog.get_ok_button()
		if scroll == null or list == null or status == null or list.get_child_count() != 8:
			_fail("Offers need a scrollable body and persistent status."); return
		if dialog.position.x < 0 or dialog.position.y < 0 or dialog.position.x + dialog.size.x > viewport_size.x or dialog.position.y + dialog.size.y > viewport_size.y:
			_fail("Dialog exceeds %s: %s %s" % [viewport_size, dialog.position, dialog.size]); return
		if close.position.y + close.size.y > dialog.size.y or status.position.y + status.size.y > dialog.size.y:
			_fail("Status and Close must stay within the window."); return
		var locked := list.get_child(0) as Button
		if not locked.disabled or not locked.text.contains("25 Gold") or locked.get_theme_color("font_disabled_color").a < 0.9:
			_fail("Unavailable offers must retain a readable price."); return
		if scroll.get_v_scroll_bar().max_value <= scroll.get_v_scroll_bar().page:
			_fail("Long offers must actually scroll."); return
		dialog.set("_trade", {"active":true,"gold":0,"materials":{},"offers":offers.slice(0,3)})
		dialog.call("_render")
		for i in range(4): await process_frame
		var last := list.get_child(2) as Button
		var gap := status.get_global_rect().position.y - last.get_global_rect().end.y
		print("TRADE MEASURE window=",dialog.size," fields=",dialog.get_node("Fields").size," fieldsmin=",dialog.get_node("Fields").get_combined_minimum_size()," scroll=",scroll.size," scrollmin=",scroll.get_combined_minimum_size()," contentmin=",dialog.get_node("Fields/Scroll/Content").get_combined_minimum_size()," status=",status.size," close=",close.size," gap=",gap)
		if gap < 0 or gap > 70:
			_fail("Short trade list leaves excessive space before feedback: %s px." % gap); return
		dialog.set("_pending", {"offerId":"offer_0","transactionId":"test","expectedBunkerId":"test"})
		dialog.call("_render")
		for i in range(4): await process_frame
		var retry := dialog.get_node("Fields/Retry") as Button
		if not retry.visible or retry.get_global_rect().end.y > close.get_global_rect().position.y or dialog.position.y + dialog.size.y > viewport_size.y:
			_fail("Retry, status and Close must fit with a short list."); return
		dialog.set("_pending", {})
		for count: int in [0, 1, 8]:
			dialog.set("_trade", {"active":true,"gold":0,"materials":{},"offers":offers.slice(0,count)})
			dialog.call("_render")
			for i in range(4): await process_frame
			if list.get_child_count() != count or dialog.position.y < 0 or dialog.position.y + dialog.size.y > viewport_size.y:
				_fail("Offer count %d must reflow inside the window." % count); return
			if count == 8 and scroll.get_v_scroll_bar().max_value <= scroll.get_v_scroll_bar().page:
				_fail("Growing the list must restore scrolling."); return
		dialog.queue_free()
		await process_frame
	print("PASS: trade geometry, scroll, persistent Close/status and disabled prices at 1100×600 and 1600×900.")
	quit(0)

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
