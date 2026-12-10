// Screen (webview) to add and edit a web debug environment.
import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { getNonce } from '../../utilities/getNonce';
import { detectBrowsers } from './browsers';
import { readConfigs, writeConfigs } from './launchStore';
import {
  WebEnvironmentForm,
  buildConfig,
  newForm,
  readForm,
  saveConfig,
  usedValues,
  validateForm,
} from './webEnvironments';

const compile = require('template-literal');

const openPanels = new Map<string, vscode.WebviewPanel>();

type Message =
  | { command: 'ready' | 'cancel' }
  | { command: 'browse'; field: string }
  | { command: 'save'; form: WebEnvironmentForm };

function localizedTexts() {
  return {
    title: vscode.l10n.t('Web debug environment'),
    identification: vscode.l10n.t('Identification'),
    name: vscode.l10n.t('Name *'),
    nameHelp: vscode.l10n.t('Shown in the Run and Debug list, e.g.: (DEV12)'),
    program: vscode.l10n.t('Program'),
    programHelp: vscode.l10n.t(
      'Empty: ask when starting the debug. E.g.: sigamdi',
    ),
    programArguments: vscode.l10n.t('Program arguments'),
    onePerLine: vscode.l10n.t('One per line (optional)'),
    webAgent: vscode.l10n.t('Web-agent'),
    webAgentDefault: vscode.l10n.t('(TDS setting or default installation)'),
    browser: vscode.l10n.t('Browser'),
    browserDefault: vscode.l10n.t('(TDS setting or system browser)'),
    default: vscode.l10n.t('Default'),
    informPath: vscode.l10n.t('Inform the executable path'),
    detectedBrowser: vscode.l10n.t('Browser detected on this computer'),
    noBrowserDetected: vscode.l10n.t('No browser detected.'),
    fullPath: vscode.l10n.t('Full path of the executable'),
    browse: vscode.l10n.t('Browse...'),
    arguments: vscode.l10n.t('Arguments'),
    browserArgumentsHelp: vscode.l10n.t('One per line, e.g.: --incognito'),
    options: vscode.l10n.t('Options'),
    multiSession: vscode.l10n.t('Multiple sessions (-M)'),
    tableSync: vscode.l10n.t('Synchronize tables with the server'),
    multiThread: vscode.l10n.t('Debug multiple threads'),
    writeLog: vscode.l10n.t('Write debugger log (daplog.log)'),
    logWarning: vscode.l10n.t(
      'The log contains the server session token. Do not share it.',
    ),
    logFile: vscode.l10n.t('Log file'),
    advanced: vscode.l10n.t('Advanced'),
    profile: vscode.l10n.t('Enable Profile'),
    accessibility: vscode.l10n.t('(-AC) Accessibility module'),
    splash: vscode.l10n.t("(-Q) Don't display 'splash'"),
    ignoreFiles: vscode.l10n.t(
      'Ignore files not found in WorkSpace (debugging)',
    ),
    trace: vscode.l10n.t('Debug adapter protocol log (trace)'),
    charDetails: vscode.l10n.t('Character details (extended feature)'),
    language: vscode.l10n.t('Language (-L):'),
    langPT: vscode.l10n.t('Portuguese'),
    langEN: vscode.l10n.t('English'),
    langES: vscode.l10n.t('Spanish'),
    langRU: vscode.l10n.t('Russian'),
    cwb: vscode.l10n.t('Workspace root (cwb)'),
    waitForAttachHelp: vscode.l10n.t('TDS recommends not using it'),
    smartclientUrl: vscode.l10n.t('SmartClient URL (deprecated)'),
    smartclientUrlHelp: vscode.l10n.t(
      'Empty: uses the server connected in TDS',
    ),
    save: vscode.l10n.t('Save'),
    cancel: vscode.l10n.t('Cancel'),
  };
}

function errorMessages(): Record<string, string> {
  return {
    required: vscode.l10n.t('Enter the name.'),
    duplicated: vscode.l10n.t(
      'A debug configuration with this name already exists.',
    ),
    integer: vscode.l10n.t('Enter an integer number.'),
    notFound: vscode.l10n.t('File not found.'),
    pathRequired: vscode.l10n.t('Enter the path or choose Default.'),
  };
}

function getWebViewContent(context: vscode.ExtensionContext, nonce: string) {
  const htmlPath = path.join(
    context.extensionPath,
    'src',
    'launcher',
    'web',
    'webEnvironment.html',
  );
  const runTemplate = compile(fs.readFileSync(htmlPath));

  return runTemplate({
    nonce,
    t: localizedTexts(),
    defaultLogFile: '${workspaceFolder}/daplog.log',
    // "<" escaped so a message can never close the script tag.
    errorMessages: JSON.stringify(errorMessages()).replace(/</g, '\\u003c'),
  });
}

export function showWebEnvironmentPanel(
  context: vscode.ExtensionContext,
  folder: vscode.WorkspaceFolder,
  originalName?: string,
): void {
  const key = `${folder.uri.toString()}|${originalName ?? ''}`;
  const existing = openPanels.get(key);
  if (existing) {
    existing.reveal();
    return;
  }

  const title = originalName
    ? vscode.l10n.t('Edit environment {0}', originalName)
    : vscode.l10n.t('Add web debug environment');
  const panel = vscode.window.createWebviewPanel(
    'totvs-developer-studio.webEnvironment',
    title,
    vscode.ViewColumn.Active,
    {
      enableScripts: true,
      localResourceRoots: [],
      retainContextWhenHidden: true,
    },
  );
  openPanels.set(key, panel);
  panel.onDidDispose(() => openPanels.delete(key));

  const handle = async (message: Message): Promise<void> => {
    const configs = readConfigs(folder);
    const current = originalName
      ? configs.find((c) => c.name === originalName)
      : undefined;

    switch (message.command) {
      case 'ready':
        await panel.webview.postMessage({
          command: 'load',
          title,
          form: current ? readForm(current) : newForm(),
          browsers: detectBrowsers(),
          used: {
            webAgent: usedValues(configs, 'webAgent'),
            webNavigator: usedValues(configs, 'webNavigator'),
          },
        });
        break;

      case 'browse': {
        const chosen = await vscode.window.showOpenDialog({
          canSelectMany: false,
          filters:
            process.platform === 'win32'
              ? { [vscode.l10n.t('Executable')]: ['exe'] }
              : undefined,
        });
        if (chosen) {
          await panel.webview.postMessage({
            command: 'path',
            field: message.field,
            path: chosen[0].fsPath,
          });
        }
        break;
      }

      case 'save': {
        if (originalName && !current) {
          throw new Error(
            vscode.l10n.t(
              'The environment {0} no longer exists in launch.json.',
              originalName,
            ),
          );
        }
        const errors: Record<string, string> = validateForm(
          message.form,
          configs,
          originalName,
        );
        for (const field of ['webAgent', 'webNavigator'] as const) {
          const file = message.form[field].trim();
          // Paths with variables (${...}) are only resolved when debugging.
          if (file && !file.includes('${') && !fs.existsSync(file)) {
            errors[field] = 'notFound';
          }
        }
        if (Object.keys(errors).length > 0) {
          await panel.webview.postMessage({ command: 'errors', errors });
          return;
        }
        const config = buildConfig(message.form, current);
        await writeConfigs(folder, saveConfig(configs, config, originalName));
        panel.dispose();
        vscode.window.showInformationMessage(
          vscode.l10n.t('Environment {0} saved in launch.json.', config.name),
        );
        break;
      }

      default:
        panel.dispose();
    }
  };

  panel.webview.onDidReceiveMessage(async (message: Message) => {
    try {
      await handle(message);
    } catch (error) {
      vscode.window.showErrorMessage(
        error instanceof Error ? error.message : String(error),
      );
    }
  });
  panel.webview.html = getWebViewContent(context, getNonce());
}
