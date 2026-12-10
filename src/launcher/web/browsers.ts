// Detection of installed browsers (default install paths on Windows).
// On other platforms the list is empty and the user informs the path.
import { existsSync } from 'fs';
import { join } from 'path';

export interface InstalledBrowser {
  name: string;
  path: string;
}

const KNOWN_BROWSERS: [string, string[]][] = [
  ['Google Chrome', ['Google', 'Chrome', 'Application', 'chrome.exe']],
  ['Microsoft Edge', ['Microsoft', 'Edge', 'Application', 'msedge.exe']],
  ['Mozilla Firefox', ['Mozilla Firefox', 'firefox.exe']],
  ['Brave', ['BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe']],
  ['Opera', ['Programs', 'Opera', 'opera.exe']],
];

export function detectBrowsers(
  env: Record<string, string | undefined> = process.env,
  exists: (path: string) => boolean = existsSync,
): InstalledBrowser[] {
  const roots = [
    env['ProgramFiles'],
    env['ProgramFiles(x86)'],
    env['LOCALAPPDATA'],
  ].filter((r): r is string => !!r);

  return KNOWN_BROWSERS.flatMap(([name, parts]) => {
    const path = roots.map((root) => join(root, ...parts)).find(exists);
    return path ? [{ name, path }] : [];
  });
}
