class_name Last100MinigameShared
extends RefCounted
## Shared FNV/mulberry helpers for presentation mini-game scoring ports.
## Mirrors minigames/shared.js. No kernel writes.


static func normalize_seed(seed_value: Variant) -> String:
	if typeof(seed_value) == TYPE_INT:
		return str(seed_value)
	if typeof(seed_value) == TYPE_FLOAT and float(seed_value) == floor(float(seed_value)):
		return str(int(seed_value))
	if typeof(seed_value) == TYPE_STRING and str(seed_value).strip_edges() != "":
		return str(seed_value)
	return "1"


static func canonical_input(input: Dictionary) -> String:
	var keys: Array = input.keys()
	keys.sort()
	var parts: Array = []
	for key in keys:
		parts.append("%s:%s" % [str(key), str(input[key])])
	return ",".join(parts)


static func hash_seed(text: String) -> int:
	var hash_value: int = 2166136261
	for i in text.length():
		hash_value = _to_i32(hash_value ^ text.unicode_at(i))
		hash_value = _imul(hash_value, 16777619)
	return hash_value & 0xFFFFFFFF


static func rng_for(label: String, seed_value: String) -> Callable:
	var state: Dictionary = {"a": hash_seed("%s:%s" % [label, seed_value])}
	return func() -> int:
		var a: int = _to_i32(int(state["a"]))
		a = _to_i32(a + 0x6D2B79F5)
		state["a"] = a
		var t: int = _imul(a ^ _ushr(a, 15), 1 | a)
		t = _to_i32((t + _imul(t ^ _ushr(t, 7), 61 | t)) ^ t)
		return (t ^ _ushr(t, 14)) & 0xFFFFFFFF


static func to_digest(value: int) -> String:
	var hex: String = "%x" % (value & 0xFFFFFFFF)
	while hex.length() < 8:
		hex = "0" + hex
	return hex


static func transcript_digest(game_id: String, seed_value: String, transcript: Array) -> String:
	var text: String = "%s|%s" % [game_id, seed_value]
	for row in transcript:
		text += "|%s" % str(row)
	return to_digest(hash_seed(text))


static func reward_canon(reward: Dictionary) -> String:
	var kind := str(reward.get("kind", ""))
	if kind == "resource":
		return "resource:%s:%s" % [str(reward.get("resource", "")), str(reward.get("amount", 0))]
	if kind == "item":
		return "item:%s:%s:%s" % [
			str(reward.get("itemId", "")),
			str(reward.get("conditionId", "")),
			str(reward.get("instanceId", "")),
		]
	if kind == "infra-damage":
		var asset: Variant = reward.get("assetId")
		var edge: Variant = reward.get("edgeId")
		return "infra:%s:%s:%s:%s" % [
			str(reward.get("tag", "")),
			str(reward.get("reduction", 0)),
			"" if asset == null else str(asset),
			"" if edge == null else str(edge),
		]
	return "unknown:%s" % kind


static func result_digest(game_id: String, seed_value: String, score: int, rewards: Array, transcript: String) -> String:
	var text: String = "%s|%s|%s|%s" % [game_id, seed_value, str(score), transcript]
	for reward_item in rewards:
		if typeof(reward_item) != TYPE_DICTIONARY:
			continue
		text += "|%s" % reward_canon(reward_item)
	return to_digest(hash_seed(text))


static func _imul(a: int, b: int) -> int:
	var aa: int = _to_i32(a)
	var bb: int = _to_i32(b)
	var ah: int = ((aa & 0xFFFFFFFF) >> 16) & 0xFFFF
	var al: int = aa & 0xFFFF
	var bh: int = ((bb & 0xFFFFFFFF) >> 16) & 0xFFFF
	var bl: int = bb & 0xFFFF
	var low: int = al * bl
	var mid: int = (((ah * bl + al * bh) << 16) & 0xFFFFFFFF)
	return _to_i32((low + mid) & 0xFFFFFFFF)


static func _to_i32(value: int) -> int:
	var signed: int = value & 0xFFFFFFFF
	if signed >= 0x80000000:
		return signed - 0x100000000
	return signed


static func _ushr(value: int, bits: int) -> int:
	return (value & 0xFFFFFFFF) >> bits
