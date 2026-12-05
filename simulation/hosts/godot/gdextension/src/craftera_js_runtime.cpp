#include "craftera_js_runtime.hpp"

#include <quickjs.h>

#include <cstdio>
#include <string>

#include <godot_cpp/classes/file_access.hpp>
#include <godot_cpp/core/class_db.hpp>
#include <godot_cpp/variant/char_string.hpp>

namespace godot {

namespace {

std::string json_escape(const std::string &p_text) {
	std::string out;
	out.reserve(p_text.size() + 16);
	for (unsigned char ch : p_text) {
		switch (ch) {
			case '"':
				out += "\\\"";
				break;
			case '\\':
				out += "\\\\";
				break;
			case '\b':
				out += "\\b";
				break;
			case '\f':
				out += "\\f";
				break;
			case '\n':
				out += "\\n";
				break;
			case '\r':
				out += "\\r";
				break;
			case '\t':
				out += "\\t";
				break;
			default:
				if (ch < 0x20) {
					char buf[8];
					std::snprintf(buf, sizeof(buf), "\\u%04x", static_cast<unsigned int>(ch));
					out += buf;
				} else {
					out.push_back(static_cast<char>(ch));
				}
				break;
		}
	}
	return out;
}

String make_error_envelope(const char *p_code, const String &p_message) {
	const CharString msg_utf8 = p_message.utf8();
	const std::string raw_msg(msg_utf8.get_data(), static_cast<size_t>(msg_utf8.length()));
	const std::string payload = std::string("{\"ok\":false,\"error\":{\"code\":\"") +
			json_escape(p_code ? p_code : "host-error") +
			"\",\"message\":\"" +
			json_escape(raw_msg) +
			"\"}}";
	return String::utf8(payload.c_str(), static_cast<int64_t>(payload.size()));
}

String js_value_to_godot_string(JSContext *p_ctx, JSValueConst p_val) {
	size_t len = 0;
	const char *str = JS_ToCStringLen(p_ctx, &len, p_val);
	if (!str) {
		return String();
	}
	String out = String::utf8(str, static_cast<int64_t>(len));
	JS_FreeCString(p_ctx, str);
	return out;
}

} // namespace

CrafteraJsRuntime::CrafteraJsRuntime() = default;

CrafteraJsRuntime::~CrafteraJsRuntime() {
	std::lock_guard<std::mutex> lock(mutex_);
	reset_unlocked();
}

void CrafteraJsRuntime::_bind_methods() {
	ClassDB::bind_method(
			D_METHOD("load_bundle", "bundle_js", "filename"),
			&CrafteraJsRuntime::load_bundle,
			DEFVAL(String("craftera-bundle.js")));
	ClassDB::bind_method(
			D_METHOD("load_bundle_file", "resource_path"),
			&CrafteraJsRuntime::load_bundle_file);
	ClassDB::bind_method(D_METHOD("is_loaded"), &CrafteraJsRuntime::is_loaded);
	ClassDB::bind_method(D_METHOD("eval_json", "expression"), &CrafteraJsRuntime::eval_json);
	ClassDB::bind_method(
			D_METHOD("call_host", "method", "arg_json"),
			&CrafteraJsRuntime::call_host,
			DEFVAL(String("")));
	ClassDB::bind_method(D_METHOD("reset"), &CrafteraJsRuntime::reset);
	ClassDB::bind_method(D_METHOD("run_gc"), &CrafteraJsRuntime::run_gc);
	ClassDB::bind_method(D_METHOD("get_last_error"), &CrafteraJsRuntime::get_last_error);
	ClassDB::bind_method(D_METHOD("get_engine_info"), &CrafteraJsRuntime::get_engine_info);

	ClassDB::bind_method(D_METHOD("set_memory_limit_bytes", "bytes"), &CrafteraJsRuntime::set_memory_limit_bytes);
	ClassDB::bind_method(D_METHOD("get_memory_limit_bytes"), &CrafteraJsRuntime::get_memory_limit_bytes);
	ADD_PROPERTY(
			PropertyInfo(Variant::INT, "memory_limit_bytes"),
			"set_memory_limit_bytes",
			"get_memory_limit_bytes");

	ClassDB::bind_method(D_METHOD("set_max_stack_bytes", "bytes"), &CrafteraJsRuntime::set_max_stack_bytes);
	ClassDB::bind_method(D_METHOD("get_max_stack_bytes"), &CrafteraJsRuntime::get_max_stack_bytes);
	ADD_PROPERTY(
			PropertyInfo(Variant::INT, "max_stack_bytes"),
			"set_max_stack_bytes",
			"get_max_stack_bytes");
}

void CrafteraJsRuntime::reset_unlocked() {
	if (context_) {
		JS_FreeContext(context_);
		context_ = nullptr;
	}
	if (runtime_) {
		JS_FreeRuntime(runtime_);
		runtime_ = nullptr;
	}
	loaded_ = false;
}

String CrafteraJsRuntime::capture_exception_unlocked() const {
	if (!context_) {
		return String("QuickJS context is not initialized");
	}
	JSValue exc = JS_GetException(context_);
	String message = js_value_to_godot_string(context_, exc);
	if (JS_IsObject(exc)) {
		JSValue stack = JS_GetPropertyStr(context_, exc, "stack");
		if (!JS_IsUndefined(stack) && !JS_IsException(stack)) {
			String stack_str = js_value_to_godot_string(context_, stack);
			if (!stack_str.is_empty()) {
				message += String("\n") + stack_str;
			}
		}
		JS_FreeValue(context_, stack);
	}
	JS_FreeValue(context_, exc);
	if (message.is_empty()) {
		return String("Unknown QuickJS exception");
	}
	return message;
}

bool CrafteraJsRuntime::load_bundle(const String &p_bundle_js, const String &p_filename) {
	std::lock_guard<std::mutex> lock(mutex_);
	reset_unlocked();
	last_error_ = String();

	if (p_bundle_js.is_empty()) {
		last_error_ = String("Bundle source is empty");
		return false;
	}

	runtime_ = JS_NewRuntime();
	if (!runtime_) {
		last_error_ = String("Failed to allocate QuickJS runtime");
		return false;
	}
	if (memory_limit_bytes_ > 0) {
		JS_SetMemoryLimit(runtime_, static_cast<size_t>(memory_limit_bytes_));
	}
	if (max_stack_bytes_ > 0) {
		JS_SetMaxStackSize(runtime_, static_cast<size_t>(max_stack_bytes_));
	}
	JS_UpdateStackTop(runtime_);

	// Sandboxed standard ES2023 context only — zero QuickJS libc/os/std modules.
	context_ = JS_NewContext(runtime_);
	if (!context_) {
		last_error_ = String("Failed to allocate QuickJS context");
		reset_unlocked();
		return false;
	}

	const CharString src_utf8 = p_bundle_js.utf8();
	const String safe_name = p_filename.is_empty() ? String("craftera-bundle.js") : p_filename;
	const CharString name_utf8 = safe_name.utf8();

	JSValue eval_result = JS_Eval(
			context_,
			src_utf8.get_data(),
			static_cast<size_t>(src_utf8.length()),
			name_utf8.get_data(),
			JS_EVAL_TYPE_GLOBAL);

	if (JS_IsException(eval_result)) {
		last_error_ = capture_exception_unlocked();
		JS_FreeValue(context_, eval_result);
		reset_unlocked();
		return false;
	}
	JS_FreeValue(context_, eval_result);

	// Verify the bundle mounted globalThis.CrafteraHost.call(method, argJson).
	JSValue global_obj = JS_GetGlobalObject(context_);
	JSValue host_obj = JS_GetPropertyStr(context_, global_obj, "CrafteraHost");
	bool contract_valid = false;
	if (JS_IsObject(host_obj)) {
		JSValue call_fn = JS_GetPropertyStr(context_, host_obj, "call");
		contract_valid = JS_IsFunction(context_, call_fn);
		JS_FreeValue(context_, call_fn);
	}
	JS_FreeValue(context_, host_obj);
	JS_FreeValue(context_, global_obj);

	if (!contract_valid) {
		last_error_ = String("Bundle did not expose globalThis.CrafteraHost.call(method, argJson)");
		reset_unlocked();
		return false;
	}

	loaded_ = true;
	return true;
}

bool CrafteraJsRuntime::load_bundle_file(const String &p_resource_path) {
	if (p_resource_path.is_empty()) {
		std::lock_guard<std::mutex> lock(mutex_);
		last_error_ = String("Bundle resource path is empty");
		return false;
	}
	if (!FileAccess::file_exists(p_resource_path)) {
		std::lock_guard<std::mutex> lock(mutex_);
		last_error_ = String("Bundle file not found: ") + p_resource_path;
		return false;
	}
	const String source = FileAccess::get_file_as_string(p_resource_path);
	if (source.is_empty()) {
		std::lock_guard<std::mutex> lock(mutex_);
		last_error_ = String("Failed to read bundle file: ") + p_resource_path;
		return false;
	}
	return load_bundle(source, p_resource_path);
}

bool CrafteraJsRuntime::is_loaded() const {
	std::lock_guard<std::mutex> lock(mutex_);
	return loaded_ && runtime_ != nullptr && context_ != nullptr;
}

String CrafteraJsRuntime::eval_json(const String &p_expression) {
	std::lock_guard<std::mutex> lock(mutex_);
	if (!loaded_ || !runtime_ || !context_) {
		last_error_ = String("QuickJS runtime is not loaded; call load_bundle() first");
		return String();
	}

	JS_UpdateStackTop(runtime_);
	const CharString expr_utf8 = p_expression.utf8();
	JSValue value = JS_Eval(
			context_,
			expr_utf8.get_data(),
			static_cast<size_t>(expr_utf8.length()),
			"<eval_json>",
			JS_EVAL_TYPE_GLOBAL);

	if (JS_IsException(value)) {
		last_error_ = capture_exception_unlocked();
		JS_FreeValue(context_, value);
		return String();
	}

	if (JS_IsUndefined(value)) {
		JS_FreeValue(context_, value);
		last_error_ = String();
		return String("null");
	}

	JSValue json_val = JS_JSONStringify(context_, value, JS_UNDEFINED, JS_UNDEFINED);
	JS_FreeValue(context_, value);

	if (JS_IsException(json_val)) {
		last_error_ = capture_exception_unlocked();
		JS_FreeValue(context_, json_val);
		return String();
	}

	if (!JS_IsString(json_val)) {
		JS_FreeValue(context_, json_val);
		last_error_ = String("Expression result is not JSON-serializable");
		return String();
	}

	String out = js_value_to_godot_string(context_, json_val);
	JS_FreeValue(context_, json_val);
	last_error_ = String();
	return out;
}

String CrafteraJsRuntime::call_host(const String &p_method, const String &p_arg_json) {
	std::lock_guard<std::mutex> lock(mutex_);
	if (!loaded_ || !runtime_ || !context_) {
		last_error_ = String("QuickJS runtime is not loaded; call load_bundle() first");
		return make_error_envelope("runtime-not-loaded", last_error_);
	}

	JS_UpdateStackTop(runtime_);

	JSValue global_obj = JS_GetGlobalObject(context_);
	JSValue host_obj = JS_GetPropertyStr(context_, global_obj, "CrafteraHost");
	JSValue call_fn = JS_IsObject(host_obj)
			? JS_GetPropertyStr(context_, host_obj, "call")
			: JS_UNDEFINED;

	if (!JS_IsFunction(context_, call_fn)) {
		JS_FreeValue(context_, call_fn);
		JS_FreeValue(context_, host_obj);
		JS_FreeValue(context_, global_obj);
		last_error_ = String("globalThis.CrafteraHost.call is unavailable");
		return make_error_envelope("invalid-host", last_error_);
	}

	const CharString method_utf8 = p_method.utf8();
	const CharString arg_utf8 = p_arg_json.utf8();
	JSValue argv[2];
	argv[0] = JS_NewStringLen(context_, method_utf8.get_data(), static_cast<size_t>(method_utf8.length()));
	argv[1] = JS_NewStringLen(context_, arg_utf8.get_data(), static_cast<size_t>(arg_utf8.length()));

	JSValue ret = JS_Call(context_, call_fn, host_obj, 2, argv);

	JS_FreeValue(context_, argv[0]);
	JS_FreeValue(context_, argv[1]);
	JS_FreeValue(context_, call_fn);
	JS_FreeValue(context_, host_obj);
	JS_FreeValue(context_, global_obj);

	if (JS_IsException(ret)) {
		last_error_ = capture_exception_unlocked();
		JS_FreeValue(context_, ret);
		return make_error_envelope("js-exception", last_error_);
	}

	String out;
	if (JS_IsString(ret)) {
		out = js_value_to_godot_string(context_, ret);
	} else {
		JSValue json_val = JS_JSONStringify(context_, ret, JS_UNDEFINED, JS_UNDEFINED);
		if (JS_IsException(json_val) || !JS_IsString(json_val)) {
			last_error_ = JS_IsException(json_val)
					? capture_exception_unlocked()
					: String("CrafteraHost.call returned a non-JSON value");
			JS_FreeValue(context_, json_val);
			JS_FreeValue(context_, ret);
			return make_error_envelope("invalid-host-response", last_error_);
		}
		out = js_value_to_godot_string(context_, json_val);
		JS_FreeValue(context_, json_val);
	}

	JS_FreeValue(context_, ret);
	last_error_ = String();
	return out;
}

void CrafteraJsRuntime::reset() {
	std::lock_guard<std::mutex> lock(mutex_);
	reset_unlocked();
	last_error_ = String();
}

void CrafteraJsRuntime::run_gc() {
	std::lock_guard<std::mutex> lock(mutex_);
	if (runtime_) {
		JS_UpdateStackTop(runtime_);
		JS_RunGC(runtime_);
	}
}

String CrafteraJsRuntime::get_last_error() const {
	std::lock_guard<std::mutex> lock(mutex_);
	return last_error_;
}

Dictionary CrafteraJsRuntime::get_engine_info() const {
	std::lock_guard<std::mutex> lock(mutex_);
	Dictionary info;
	info["runtime"] = String("CrafteraJsRuntime");
	info["engine"] = String("quickjs-ng");
	info["jit"] = false;
	info["sandboxed"] = true;
	info["loaded"] = loaded_;
	info["contract_version"] = CONTRACT_VERSION;
	info["memory_limit_bytes"] = memory_limit_bytes_;
	info["max_stack_bytes"] = max_stack_bytes_;
	return info;
}

void CrafteraJsRuntime::set_memory_limit_bytes(int64_t p_bytes) {
	std::lock_guard<std::mutex> lock(mutex_);
	memory_limit_bytes_ = p_bytes > 0 ? p_bytes : DEFAULT_MEMORY_LIMIT_BYTES;
	if (runtime_) {
		JS_SetMemoryLimit(runtime_, static_cast<size_t>(memory_limit_bytes_));
	}
}

int64_t CrafteraJsRuntime::get_memory_limit_bytes() const {
	std::lock_guard<std::mutex> lock(mutex_);
	return memory_limit_bytes_;
}

void CrafteraJsRuntime::set_max_stack_bytes(int64_t p_bytes) {
	std::lock_guard<std::mutex> lock(mutex_);
	max_stack_bytes_ = p_bytes > 0 ? p_bytes : DEFAULT_MAX_STACK_BYTES;
	if (runtime_) {
		JS_SetMaxStackSize(runtime_, static_cast<size_t>(max_stack_bytes_));
	}
}

int64_t CrafteraJsRuntime::get_max_stack_bytes() const {
	std::lock_guard<std::mutex> lock(mutex_);
	return max_stack_bytes_;
}

} // namespace godot
