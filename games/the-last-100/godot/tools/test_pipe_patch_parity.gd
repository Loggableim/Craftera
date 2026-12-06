extends SceneTree

const INPUTS := [
	{"type":"connect", "from":"inlet", "to":"n2"},
	{"type":"connect", "from":"n2", "to":"n1"},
	{"type":"connect", "from":"n1", "to":"n0"},
	{"type":"connect", "from":"n0", "to":"outlet"},
]

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var cases := [
		{"options":{}, "wrong":false, "score":100, "transcript":"a023673d", "result":"3656d50b"},
		{"options":{}, "wrong":true, "score":85, "transcript":"d487e87c", "result":"941e5e7e"},
		{"options":{"assetId":"pump-A", "edgeId":"pipe-7"}, "wrong":false, "score":100, "transcript":"a023673d", "result":"98441f63"},
	]
	for fixture: Dictionary in cases:
		var state := Last100PipePatchRules.create_game("11", fixture.options)
		if fixture.wrong:
			state = Last100PipePatchRules.apply_input(state, {"type":"connect", "from":"n0", "to":"n2"})
		for input: Dictionary in INPUTS:
			state = Last100PipePatchRules.apply_input(state, input)
		var result := Last100PipePatchRules.finish(state)
		if result.score != fixture.score or result.transcriptDigest != fixture.transcript or result.resultDigest != fixture.result:
			push_error("Pipe golden mismatch: %s" % JSON.stringify(result))
			quit(1)
			return
	print("PASS: pipe v1 perfect, flawed and asset/edge golden digests.")
	quit(0)
