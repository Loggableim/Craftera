'use strict';

/**
 * Craftera MCP Export & Toolchain Tools (MCP-19).
 *
 * Honest one-click Godot export tooling plus a QuickJS GDExtension toolchain
 * check. Every missing prerequisite (export presets, export templates, CMake,
 * compilers) is reported truthfully with exact paths and install hints —
 * no fake export passes, ever.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { detectGodotBinary, resolveGodotDir, parseGodotDiagnostics } = require('./godotTools.js');

const TEMPLATE_FILES_BY_PLATFORM = Object.freeze({
  'windows desktop': ['windows_release_x86_64.exe', 'windows_debug_x86_64.exe'],
  macos: ['macos.zip'],
  linux: ['linux_release.x86_64', 'linux_debug.x86_64'],
  web: ['web_release.zip', 'web_nothreads_release.zip'],
  android: ['android_debug.apk', 'android_release.apk'],
  ios: ['ios.zip'],
});

/**
 * Resolves the Godot binary and its real `--version` output.
 * `detectGodotBinary` returns an absolute path string or `null`.
 */
function godotInfo() {
  const binaryPath = detectGodotBinary();
  if (!binaryPath) {
    return { found: false, binaryPath: null, version: null };
  }
  const res = spawnSync(binaryPath, ['--version'], { encoding: 'utf8', timeout: 15000 });
  const version = ((res.stdout || '') + (res.stderr || '')).trim() || null;
  return { found: true, binaryPath, version };
}

function directoryFor(targetPlatform) {
  switch (process.platform) {
    case 'win32':
      return process.env.APPDATA
        ? path.join(process.env.APPDATA, 'Godot', 'export_templates', targetPlatform)
        : null;
    case 'darwin':
      return path.join(
        os.homedir(),
        'Library',
        'Application Support',
        'Godot',
        'export_templates',
        targetPlatform
      );
    default:
      return path.join(os.homedir(), '.local', 'share', 'godot', 'export_templates', targetPlatform);
  }
}

/**
 * Extracts the Godot version like "4.7.1" from the editor version string.
 */
function majorMinorPatch(version) {
  const match = /(\d+\.\d+\.\d+)/.exec(version || '');
  return match ? match[1] : null;
}

function detectExportTemplates(godotVersion) {
  const targetPlatform = godotVersion ? `${majorMinorPatch(godotVersion)}.stable` : null;
  const templatesDir = targetPlatform ? directoryFor(targetPlatform) : directoryFor('4.7.1.stable');
  const templatesDirFallback = directoryFor('4.7.1.stable');

  const candidates = [...new Set([templatesDir, templatesDirFallback].filter(Boolean))];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) {
      const files = fs.readdirSync(dir).filter((f) => fs.statSync(path.join(dir, f)).isFile());
      const missing = TEMPLATE_FILES_BY_PLATFORM['windows desktop'].filter(
        (f) => !files.includes(f)
      );
      return {
        dir,
        installed: files.length > 0,
        files,
        missingWindowsDesktop: missing,
        version: targetPlatform || '4.7.1.stable',
      };
    }
  }
  return {
    dir: candidates[0] || directoryFor('4.7.1.stable'),
    installed: false,
    files: [],
    missingWindowsDesktop: [...TEMPLATE_FILES_BY_PLATFORM['windows desktop']],
    version: targetPlatform || '4.7.1.stable',
  };
}

/**
 * Parses Godot's `export_presets.cfg` INI-style file into preset objects.
 */
function parseExportPresets(cfgPath) {
  if (!fs.existsSync(cfgPath)) {
    return [];
  }
  const text = fs.readFileSync(cfgPath, 'utf8');
  const presets = [];
  const presetRegex = /^\[preset\.(\d+)\]$/gm;
  const marks = [];
  let match;
  while ((match = presetRegex.exec(text)) !== null) {
    marks.push({ index: Number(match[1]), start: match.index + match[0].length });
  }
  for (let i = 0; i < marks.length; i += 1) {
    const section = text.slice(
      marks[i].start,
      i + 1 < marks.length ? text.indexOf(`[preset.${marks[i + 1].index}]`, marks[i].start) : undefined
    );
    const preset = { index: marks[i].index };
    for (const line of section.split('\n')) {
      const kv = /^([a-zA-Z0-9_/.]+)="(.*)"\s*$/.exec(line.trim());
      if (kv) {
        preset[kv[1]] = kv[2];
      }
    }
    presets.push({
      index: preset.index,
      name: preset.name || `preset_${preset.index}`,
      platform: preset.platform || 'unknown',
      exportPath: preset.export_path || null,
      includeFilter: preset.include_filter || null,
    });
  }
  return presets;
}

function missingTemplatesForPlatform(platform) {
  const files = TEMPLATE_FILES_BY_PLATFORM[String(platform).toLowerCase()] || [];
  return files;
}

function templateFilesAvailable(templatesInfo, platform) {
  const needed = missingTemplatesForPlatform(platform);
  if (needed.length === 0) {
    return null; // Unknown platform -> cannot decide statically.
  }
  return needed.every((f) => templatesInfo.files.includes(f));
}

function which(binary) {
  const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
  const res = spawnSync(cmd, [binary], { encoding: 'utf8' });
  if (res.status === 0 && res.stdout.trim()) {
    return res.stdout.trim().split(/\r?\n/)[0];
  }
  return null;
}

function toolExists(binary) {
  const found = which(binary);
  if (found) {
    return { found: true, path: found };
  }
  return { found: false, path: null };
}

/**
 * Detects the MSVC toolchain on Windows via vswhere.exe.
 */
function detectMsvcViaVswhere() {
  const vswhere = path.join(
    process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
    'Microsoft Visual Studio',
    'Installer',
    'vswhere.exe'
  );
  if (!fs.existsSync(vswhere)) {
    return { found: false, path: null };
  }
  const res = spawnSync(
    vswhere,
    ['-latest', '-products', '*', '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath'],
    { encoding: 'utf8' }
  );
  if (res.status === 0 && res.stdout.trim()) {
    return { found: true, path: res.stdout.trim().split(/\r?\n/)[0] };
  }
  return { found: false, path: null };
}

function registerExportTools(registry, options = {}) {
  registry.registerTool({
    name: 'godot_export_preset_check',
    description:
      'Checks Godot export readiness: binary, installed export templates, and every preset inside export_presets.cfg.',
    inputSchema: {
      type: 'object',
      properties: {
        godotDir: { type: 'string', description: 'Path to the Godot project directory.' },
      },
      required: ['godotDir'],
      additionalProperties: false,
    },
    handler: async ({ godotDir }) => {
      const resolved = resolveGodotDir(godotDir);
      const godot = godotInfo();
      const templates = detectExportTemplates(godot.version);
      const presets = parseExportPresets(path.join(resolved, 'export_presets.cfg'));
      const presetStatuses = presets.map((preset) => {
        const ready = templateFilesAvailable(templates, preset.platform);
        return {
          ...preset,
          templatesAvailable: ready,
          readyToExport: ready === true || ready === null,
        };
      });
      return {
        ok: true,
        godotDir: resolved,
        godot,
        templatesDir: templates.dir,
        templatesInstalled: templates.installed,
        templateFiles: templates.files,
        missingWindowsDesktopTemplates: templates.missingWindowsDesktop,
        presets: presetStatuses,
        readyPlatforms: presetStatuses.filter((p) => p.readyToExport).map((p) => p.platform),
        downloadHint: templates.installed
          ? null
          : 'Install export templates via Godot Editor: Editor > Manage Export Templates, or download from https://godotengine.org/download/',
      };
    },
  });

  registry.registerTool({
    name: 'godot_export',
    description:
      'Runs a real Godot export for a named preset (export-release / export-debug). Fails honestly with structured errors when presets or templates are missing.',
    inputSchema: {
      type: 'object',
      properties: {
        godotDir: { type: 'string' },
        presetName: { type: 'string' },
        outputPath: { type: 'string' },
        mode: { type: 'string', enum: ['release', 'debug'] },
        timeoutMs: { type: 'number' },
      },
      required: ['godotDir', 'presetName', 'outputPath'],
      additionalProperties: false,
    },
    handler: async ({ godotDir, presetName, outputPath, mode = 'release', timeoutMs = 300000 }) => {
      const resolved = resolveGodotDir(godotDir);
      const godot = godotInfo();
      if (!godot.found) {
        return { ok: false, error: 'GODOT_NOT_FOUND', message: 'Godot binary not detected.' };
      }

      const cfgPath = path.join(resolved, 'export_presets.cfg');
      const presets = parseExportPresets(cfgPath);
      const preset = presets.find(
        (p) => p.name === presetName || String(p.index) === String(presetName)
      );
      if (!preset) {
        return {
          ok: false,
          error: 'MISSING_EXPORT_PRESET',
          message: `Preset "${presetName}" not found in export_presets.cfg.`,
          availablePresets: presets.map((p) => p.name),
        };
      }

      const templates = detectExportTemplates(godot.version);
      const ready = templateFilesAvailable(templates, preset.platform);
      if (ready === false) {
        return {
          ok: false,
          error: 'MISSING_EXPORT_TEMPLATE',
          message: `Export templates for platform "${preset.platform}" are not installed.`,
          templatesDir: templates.dir,
          expectedFiles: missingTemplatesForPlatform(preset.platform),
          downloadHint: 'Editor > Manage Export Templates or https://godotengine.org/download/',
        };
      }

      const outAbs = path.resolve(outputPath);
      fs.mkdirSync(path.dirname(outAbs), { recursive: true });

      const args = [
        '--headless',
        '--path',
        resolved,
        mode === 'debug' ? '--export-debug' : '--export-release',
        preset.name,
        outAbs,
      ];
      const started = Date.now();
      const res = spawnSync(godot.binaryPath, args, {
        encoding: 'utf8',
        timeout: timeoutMs,
        maxBuffer: 16 * 1024 * 1024,
      });
      const stdout = res.stdout || '';
      const stderr = res.stderr || '';
      const parsed = parseGodotDiagnostics(stdout, stderr);
      const exitCode = res.status === null ? -1 : res.status;
      const fileOk = fs.existsSync(outAbs) && fs.statSync(outAbs).size > 0;
      return {
        ok: exitCode === 0 && fileOk && parsed.errors.length === 0,
        presetName: preset.name,
        mode,
        outputPath: outAbs,
        bytes: fileOk ? fs.statSync(outAbs).size : 0,
        exitCode,
        errors: parsed.errors,
        warnings: parsed.warnings,
        stdout,
        stderr,
        durationMs: Date.now() - started,
      };
    },
  });

  registry.registerTool({
    name: 'quickjs_toolchain_check',
    description:
      'Honestly checks whether the host can build the craftera_quickjs GDExtension (CMake, MSVC/Clang/GCC, Android NDK) and lists existing native artifacts.',
    inputSchema: {
      type: 'object',
      properties: {
        targetPlatform: {
          type: 'string',
          enum: ['windows', 'linux', 'macos', 'android', 'ios', 'all'],
        },
      },
      additionalProperties: false,
    },
    handler: async ({ targetPlatform = 'all' }) => {
      const engineRoot = path.resolve(__dirname, '..', '..');
      const gdextDir = path.join(engineRoot, 'simulation', 'hosts', 'godot', 'gdextension');
      const cmakeLists = path.join(gdextDir, 'CMakeLists.txt');
      const manifest = path.join(gdextDir, 'craftera_quickjs.gdextension');

      const tools = {
        cmake: toolExists('cmake'),
        ninja: toolExists('ninja'),
        cl: toolExists('cl'),
        gpp: toolExists('g++'),
        clang: toolExists('clang++'),
      };
      if (!tools.cl.found && process.platform === 'win32') {
        tools.msvc = detectMsvcViaVswhere();
      }

      const canBuildWindows =
        (tools.cmake.found && (tools.cl.found || (tools.msvc && tools.msvc.found))) ||
        (tools.cmake.found && (tools.gpp.found || tools.clang.found));
      const canBuildAndroid =
        tools.cmake.found &&
        Boolean(process.env.ANDROID_NDK_HOME || process.env.ANDROID_NDK_ROOT);

      const artifacts = [];
      const scanDirs = [gdextDir, path.join(engineRoot, 'bin', 'craftera_quickjs')];
      for (const dir of scanDirs) {
        if (!fs.existsSync(dir)) continue;
        const walk = (d) => {
          for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
            const full = path.join(d, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (/\.(dll|so|dylib|xcframework)$/.test(entry.name)) {
              artifacts.push(path.relative(engineRoot, full));
            }
          }
        };
        walk(dir);
      }

      const windowsMissing = [];
      if (!tools.cmake.found) windowsMissing.push('cmake (winget install Kitware.CMake)');
      if (!tools.cl.found && !(tools.msvc && tools.msvc.found)) {
        windowsMissing.push('MSVC Build Tools (winget install Microsoft.VisualStudio.2022.BuildTools --override "--add Microsoft.VisualStudio.Component.VC.Tools.x86.x64")');
      }
      const androidMissing = [];
      if (!tools.cmake.found) androidMissing.push('cmake');
      if (!process.env.ANDROID_NDK_HOME && !process.env.ANDROID_NDK_ROOT) {
        androidMissing.push('ANDROID_NDK_HOME environment variable pointing at the Android NDK');
      }

      return {
        ok: true,
        targetPlatform,
        cmakeListsPath: cmakeLists,
        cmakeListsExists: fs.existsSync(cmakeLists),
        gdextensionManifestPath: manifest,
        gdextensionManifestExists: fs.existsSync(manifest),
        tools,
        canBuildWindowsDll: canBuildWindows,
        canBuildAndroidSo: canBuildAndroid,
        missingForWindowsDll: windowsMissing,
        missingForAndroidSo: androidMissing,
        existingArtifacts: artifacts,
        buildHint:
          'cmake -S simulation/hosts/godot/gdextension -B build/gdextension-windows -DCMAKE_BUILD_TYPE=Release && cmake --build build/gdextension-windows --config Release',
      };
    },
  });
}

module.exports = {
  registerExportTools,
  godotInfo,
  parseExportPresets,
  detectExportTemplates,
  detectMsvcViaVswhere,
  which,
};
