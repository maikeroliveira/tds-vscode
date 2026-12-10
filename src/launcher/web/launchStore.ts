// Reads and writes launch.json through the VS Code configuration API, which
// keeps comments and the other keys of the file (e.g. lastPrograms).
import * as vscode from 'vscode';
import { LaunchConfig } from './webEnvironments';

function section(folder: vscode.WorkspaceFolder) {
  return vscode.workspace.getConfiguration('launch', folder.uri);
}

export function readConfigs(folder: vscode.WorkspaceFolder): LaunchConfig[] {
  const values = section(folder).inspect<LaunchConfig[]>('configurations');
  return values?.workspaceFolderValue ?? values?.workspaceValue ?? [];
}

export async function writeConfigs(
  folder: vscode.WorkspaceFolder,
  configs: LaunchConfig[],
): Promise<void> {
  await section(folder).update(
    'configurations',
    configs,
    vscode.ConfigurationTarget.WorkspaceFolder,
  );
}
