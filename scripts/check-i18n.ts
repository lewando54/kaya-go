import fs from 'fs';
import path from 'path';

type NestedRecord = { [key: string]: string | NestedRecord };

const LOCALES_DIR = path.resolve(__dirname, '../src/i18n/locales');
const BASE_LOCALE = 'en';

function flattenKeys(obj: NestedRecord, prefix = ''): Map<string, string> {
  const result = new Map<string, string>();
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      result.set(fullKey, value);
    } else if (value && typeof value === 'object') {
      for (const [nestedKey, nestedVal] of flattenKeys(value, fullKey)) {
        result.set(nestedKey, nestedVal);
      }
    }
  }
  return result;
}

function extractPlaceholders(text: string): string[] {
  const matches = text.match(/\{\{\s*[\w.]+\s*\}\}/g) ?? [];
  return matches.map((m) => m.replace(/\s+/g, '')).sort();
}

function main(): void {
  const files = fs
    .readdirSync(LOCALES_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort();

  const basePath = path.join(LOCALES_DIR, `${BASE_LOCALE}.json`);
  if (!fs.existsSync(basePath)) {
    console.error(`Base locale file missing: ${basePath}`);
    process.exit(1);
  }

  const baseJson = JSON.parse(fs.readFileSync(basePath, 'utf8')) as NestedRecord;
  const baseKeys = flattenKeys(baseJson);

  let hasErrors = false;

  for (const file of files) {
    const locale = file.replace(/\.json$/, '');
    if (locale === BASE_LOCALE) continue;

    const localeJson = JSON.parse(
      fs.readFileSync(path.join(LOCALES_DIR, file), 'utf8'),
    ) as NestedRecord;
    const localeKeys = flattenKeys(localeJson);

    for (const [key, baseVal] of baseKeys) {
      if (!localeKeys.has(key)) {
        console.error(`[${locale}] Missing key: ${key}`);
        hasErrors = true;
        continue;
      }
      const localeVal = localeKeys.get(key) ?? '';
      if (localeVal.trim().length === 0) {
        console.error(`[${locale}] Empty translation for key: ${key}`);
        hasErrors = true;
      }
      const baseVars = extractPlaceholders(baseVal);
      const localeVars = extractPlaceholders(localeVal);
      if (JSON.stringify(baseVars) !== JSON.stringify(localeVars)) {
        console.error(
          `[${locale}] Placeholder mismatch on "${key}": expected ${JSON.stringify(baseVars)}, got ${JSON.stringify(localeVars)}`,
        );
        hasErrors = true;
      }
    }

    for (const key of localeKeys.keys()) {
      if (!baseKeys.has(key)) {
        console.error(`[${locale}] Extra key not present in ${BASE_LOCALE}: ${key}`);
        hasErrors = true;
      }
    }
  }

  if (hasErrors) {
    process.exit(1);
  }

  console.warn(
    `i18n check passed: ${baseKeys.size} keys verified across ${files.length} locales (${files.join(', ')}).`,
  );
}

main();
