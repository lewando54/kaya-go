import fs from 'node:fs';
import path from 'node:path';

/**
 * Workaround for Swift 6.2.4 (Xcode 26.3) strict concurrency error in expo-modules-jsi@58.0.24:
 * `JavaScriptObject.swift:946: error: sending 'slot' risks causing data races`
 *
 * Wraps the synchronous temporary buffer pointer in ExpoModulesJSI's own `UncheckedSendable`,
 * matching the pattern already used in `JavaScriptRuntime.swift`.
 * Safe no-op once upstream expo-modules-jsi ships the fix.
 */
const targetPath = path.resolve(
  process.cwd(),
  'node_modules/expo-modules-jsi/apple/Sources/ExpoModulesJSI/Runtime/Values/JavaScriptObject.swift',
);

if (!fs.existsSync(targetPath)) {
  process.exit(0);
}

const source = fs.readFileSync(targetPath, 'utf8');

const brokenSnippet = `    // The isolated closure below runs synchronously on this thread.
    nonisolated(unsafe) let slot = buffer.baseAddress!
    expo.emplaceUndefined(slot)
    defer {
      expo.destroyValues(slot, 1)
    }
    // The runtime can't be deallocated during a call on its JavaScript thread, so it's borrowed without
    // a retain.
    try runtime._withUnsafeGuaranteedRef { runtime in
      try JavaScriptActor.assumeIsolated {
        try encode(JavaScriptValue.Slot(slot), runtime)
      }
    }`;

const fixedSnippet = `    // The isolated closure below runs synchronously on this thread.
    let slot = buffer.baseAddress!
    let sendableSlot = UncheckedSendable(slot)
    expo.emplaceUndefined(slot)
    defer {
      expo.destroyValues(slot, 1)
    }
    // The runtime can't be deallocated during a call on its JavaScript thread, so it's borrowed without
    // a retain.
    try runtime._withUnsafeGuaranteedRef { runtime in
      try JavaScriptActor.assumeIsolated {
        try encode(JavaScriptValue.Slot(sendableSlot.value), runtime)
      }
    }`;

if (source.includes('let sendableSlot = UncheckedSendable(slot)')) {
  process.exit(0);
}

if (!source.includes(brokenSnippet)) {
  process.exit(0);
}

const patched = source.replace(brokenSnippet, fixedSnippet);
fs.writeFileSync(targetPath, patched, 'utf8');
console.warn('[postinstall] Patched expo-modules-jsi JavaScriptObject.swift for Swift 6.2 concurrency.');
