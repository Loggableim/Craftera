#pragma once

#include <cstdint>
#include <mutex>

#include <godot_cpp/classes/ref_counted.hpp>
#include <godot_cpp/variant/dictionary.hpp>
#include <godot_cpp/variant/string.hpp>

struct JSRuntime;
struct JSContext;

namespace godot {

/**
 * Thin, game-agnostic Godot 4 GDExtension embedding QuickJS-NG (C99, zero JIT)
 * to execute the authoritative Craftera JavaScript kernel in-process across
 * Desktop, Android, iOS, and Console (Xbox GDK) builds (UB-009 / ADR-SIM-002).
 *
 * GOLDEN ARCHITECTURE RULE:
 * Zero simulation rules live in C++ or GDScript. This class only hosts the
 * sandboxed QuickJS-NG interpreter and forwards UTF-8 JSON payloads to
 * `globalThis.CrafteraHost.call(method, argJson)`.
 */
class CrafteraJsRuntime : public RefCounted {
	GDCLASS(CrafteraJsRuntime, RefCounted);

public:
	static constexpr int64_t DEFAULT_MEMORY_LIMIT_BYTES = 64 * 1024 * 1024; // 64 MiB
	static constexpr int64_t DEFAULT_MAX_STACK_BYTES = 2 * 1024 * 1024;     // 2 MiB
	static constexpr int32_t CONTRACT_VERSION = 1;

	CrafteraJsRuntime();
	~CrafteraJsRuntime() override;

	CrafteraJsRuntime(const CrafteraJsRuntime &) = delete;
	CrafteraJsRuntime &operator=(const CrafteraJsRuntime &) = delete;

	bool load_bundle(const String &p_bundle_js, const String &p_filename = "craftera-bundle.js");
	bool load_bundle_file(const String &p_resource_path);
	bool is_loaded() const;

	String eval_json(const String &p_expression);
	String call_host(const String &p_method, const String &p_arg_json = "");

	void reset();
	void run_gc();

	String get_last_error() const;
	Dictionary get_engine_info() const;

	void set_memory_limit_bytes(int64_t p_bytes);
	int64_t get_memory_limit_bytes() const;

	void set_max_stack_bytes(int64_t p_bytes);
	int64_t get_max_stack_bytes() const;

protected:
	static void _bind_methods();

private:
	void reset_unlocked();
	String capture_exception_unlocked() const;

	mutable std::mutex mutex_;
	JSRuntime *runtime_ = nullptr;
	JSContext *context_ = nullptr;
	bool loaded_ = false;
	int64_t memory_limit_bytes_ = DEFAULT_MEMORY_LIMIT_BYTES;
	int64_t max_stack_bytes_ = DEFAULT_MAX_STACK_BYTES;
	String last_error_;
};

} // namespace godot
