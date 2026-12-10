// "Web Debug Environments" view (Run and Debug) and its commands.
import * as vscode from 'vscode';
import { readConfigs, writeConfigs } from './launchStore';
import { showWebEnvironmentPanel } from './webEnvironmentPanel';
import {
  LaunchConfig,
  listWebEnvironments,
  removeConfig,
} from './webEnvironments';

interface WebEnvironment {
  folder: vscode.WorkspaceFolder;
  config: LaunchConfig;
}

// Fixed row of the view, always visible.
const ADD_ROW = 'add' as const;
type Row = WebEnvironment | typeof ADD_ROW;

const VIEW_ID = 'totvs-developer-studio.webEnvironments';
const CONTEXT_HAS_ENVIRONMENTS = 'totvs-developer-studio.hasWebEnvironments';

const folders = () => vscode.workspace.workspaceFolders ?? [];

function allEnvironments(): WebEnvironment[] {
  return folders().flatMap((folder) =>
    listWebEnvironments(readConfigs(folder)).map((config) => ({
      folder,
      config,
    })),
  );
}

class WebEnvironmentsProvider implements vscode.TreeDataProvider<Row> {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;

  refresh(): void {
    void vscode.commands.executeCommand(
      'setContext',
      CONTEXT_HAS_ENVIRONMENTS,
      allEnvironments().length > 0,
    );
    this.changed.fire();
  }

  getChildren(row?: Row): Row[] {
    if (row) {
      return [];
    }
    const environments = allEnvironments();
    // Without environments the view stays empty and shows the welcome content.
    return environments.length ? [...environments, ADD_ROW] : [];
  }

  getTreeItem(row: Row): vscode.TreeItem {
    if (row === ADD_ROW) {
      const add = new vscode.TreeItem(vscode.l10n.t('Add environment'));
      add.iconPath = new vscode.ThemeIcon('add');
      add.command = {
        command: 'totvs-developer-studio.webEnvironments.add',
        title: vscode.l10n.t('Add environment'),
      };
      return add;
    }
    const { folder, config } = row;
    const item = new vscode.TreeItem(config.name);
    const defaultText = vscode.l10n.t('default');
    const agent =
      typeof config.webAgent === 'string' ? config.webAgent : defaultText;
    const browser =
      typeof config.webNavigator === 'string'
        ? config.webNavigator
        : defaultText;
    item.description = folders().length > 1 ? folder.name : undefined;
    item.tooltip = `${vscode.l10n.t('Web-agent')}: ${agent}\n${vscode.l10n.t(
      'Browser',
    )}: ${browser}`;
    item.iconPath = new vscode.ThemeIcon('globe');
    item.contextValue = 'webEnvironment';
    item.command = {
      command: 'totvs-developer-studio.webEnvironments.edit',
      title: vscode.l10n.t('Edit environment'),
      arguments: [row],
    };
    return item;
  }
}

async function pickFolder(): Promise<vscode.WorkspaceFolder | undefined> {
  if (folders().length === 0) {
    await vscode.window.showWarningMessage(
      vscode.l10n.t('Open a project folder to register environments.'),
    );
    return undefined;
  }
  return folders().length === 1
    ? folders()[0]
    : vscode.window.showWorkspaceFolderPick();
}

/** Uses the item clicked in the view or, from the command palette, asks which one. */
async function pickEnvironment(
  item: WebEnvironment | undefined,
  title: string,
  placeHolder?: string,
): Promise<WebEnvironment | undefined> {
  if (item) {
    return item;
  }
  const picks = allEnvironments().map((environment) => ({
    label: environment.config.name,
    description: folders().length > 1 ? environment.folder.name : undefined,
    environment,
  }));
  if (picks.length === 0) {
    const add = vscode.l10n.t('Add environment');
    if (
      await vscode.window.showInformationMessage(
        vscode.l10n.t('No web debug environment registered.'),
        add,
      )
    ) {
      await vscode.commands.executeCommand(
        'totvs-developer-studio.webEnvironments.add',
      );
    }
    return undefined;
  }
  return (await vscode.window.showQuickPick(picks, { title, placeHolder }))
    ?.environment;
}

export function registerWebEnvironments(context: vscode.ExtensionContext) {
  const provider = new WebEnvironmentsProvider();
  const command = (
    name: string,
    action: (item?: WebEnvironment) => Promise<void>,
  ) =>
    vscode.commands.registerCommand(
      `totvs-developer-studio.webEnvironments.${name}`,
      async (item?: WebEnvironment) => {
        try {
          await action(item);
        } catch (error) {
          void vscode.window.showErrorMessage(
            error instanceof Error ? error.message : String(error),
          );
        }
      },
    );

  context.subscriptions.push(
    vscode.window.registerTreeDataProvider(VIEW_ID, provider),

    command('add', async () => {
      const folder = await pickFolder();
      if (folder) {
        showWebEnvironmentPanel(context, folder);
      }
    }),

    command('edit', async (item) => {
      const target = await pickEnvironment(
        item,
        vscode.l10n.t('Edit environment'),
      );
      if (target) {
        showWebEnvironmentPanel(context, target.folder, target.config.name);
      }
    }),

    command('remove', async (item) => {
      const target = await pickEnvironment(
        item,
        vscode.l10n.t('Delete environment'),
      );
      if (!target) {
        return;
      }
      const { folder, config } = target;
      const confirm = vscode.l10n.t('Delete');
      if (
        (await vscode.window.showWarningMessage(
          vscode.l10n.t('Delete the environment {0}?', config.name),
          { modal: true },
          confirm,
        )) === confirm
      ) {
        await writeConfigs(
          folder,
          removeConfig(readConfigs(folder), config.name),
        );
      }
    }),

    command('debug', async (item) => {
      const target = await pickEnvironment(
        item,
        vscode.l10n.t('Select environment'),
        vscode.l10n.t(
          'Check that the server connected in TDS is the one for this environment',
        ),
      );
      if (target) {
        await vscode.debug.startDebugging(target.folder, target.config.name);
      }
    }),

    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('launch')) {
        provider.refresh();
      }
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => provider.refresh()),
  );

  provider.refresh();
}
