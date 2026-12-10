// Pure logic over the "configurations" list of launch.json (no VS Code dependency,
// so it can be unit tested).

export const WEB_DEBUG_TYPE = 'totvs_language_web_debug';
const ASK_FOR_PROGRAM = '${command:AskForProgramName}';

export interface LaunchConfig {
  type?: string;
  name: string;
  [key: string]: unknown;
}

// On/off options and their default value in the TDS extension.
export const OPTION_DEFAULTS = {
  isMultiSession: true,
  enableTableSync: true,
  enableMultiThread: false,
  enableProfile: false,
  isAccessibilityMode: false,
  doNotShowSplash: false,
  ignoreFiles: false,
  trace: true,
};
type Option = keyof typeof OPTION_DEFAULTS;
const OPTIONS = Object.keys(OPTION_DEFAULTS) as Option[];
const ALWAYS_WRITTEN: Option[] = ['isMultiSession', 'enableTableSync'];

/** Screen fields. Lists are text with one item per line; empty means "default". */
export type WebEnvironmentForm = Record<Option, boolean> & {
  name: string;
  program: string;
  programArguments: string;
  webAgent: string;
  webAgentArguments: string;
  webNavigator: string;
  webArguments: string;
  logFile: string;
  cwb: string;
  language: string;
  waitForAttach: string;
  startJobList: string;
  startJobNowList: string;
  smartclientUrl: string;
  charDetails: boolean;
};

export type FormErrorCode = 'required' | 'duplicated' | 'integer' | 'notFound';

export function newForm(): WebEnvironmentForm {
  return {
    ...OPTION_DEFAULTS,
    name: '',
    program: '',
    programArguments: '',
    webAgent: '',
    webAgentArguments: '',
    webNavigator: '',
    webArguments: '',
    logFile: '',
    cwb: '${workspaceFolder}',
    language: '',
    waitForAttach: '',
    startJobList: '',
    startJobNowList: '',
    smartclientUrl: '',
    charDetails: false,
  };
}

const text = (v: unknown): string =>
  typeof v === 'string' || typeof v === 'number' ? String(v) : '';
const lines = (v: unknown): string =>
  Array.isArray(v) ? v.join('\n') : text(v);
const items = (t: string): string[] =>
  t
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '');
const asObject = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};

export function readForm(config: LaunchConfig): WebEnvironmentForm {
  const form = newForm();
  for (const option of OPTIONS) {
    form[option] =
      typeof config[option] === 'boolean'
        ? (config[option] as boolean)
        : OPTION_DEFAULTS[option];
  }
  return {
    ...form,
    name: config.name,
    program: config.program === ASK_FOR_PROGRAM ? '' : text(config.program),
    programArguments: lines(config.programArguments),
    webAgent: text(config.webAgent),
    webAgentArguments: lines(config['web-agent.arguments']),
    webNavigator: text(config.webNavigator),
    webArguments: lines(config['web.arguments']),
    logFile: text(config.logFile),
    cwb: text(config.cwb),
    language: text(config.language),
    waitForAttach: text(config.waitForAttach),
    startJobList: lines(config.startJobList),
    startJobNowList: lines(config.startJobNowList),
    smartclientUrl: text(config.smartclientUrl),
    charDetails: asObject(config.extendFeatures).charDetails === true,
  };
}

/** Builds the configuration; with "base" (edit) keeps the keys the screen does not know. */
export function buildConfig(
  form: WebEnvironmentForm,
  base?: LaunchConfig,
): LaunchConfig {
  const config: LaunchConfig = {
    ...base,
    type: WEB_DEBUG_TYPE,
    request: 'launch',
    name: form.name.trim(),
  };
  const write = (key: string, value: unknown) => {
    const empty =
      value === undefined ||
      value === '' ||
      (Array.isArray(value) && value.length === 0);
    if (empty) {
      delete config[key];
    } else {
      config[key] = value;
    }
  };

  write('program', form.program.trim() || ASK_FOR_PROGRAM);
  write('programArguments', items(form.programArguments));
  write('webNavigator', form.webNavigator.trim());
  // Browser arguments only make sense when the browser is informed.
  write(
    'web.arguments',
    form.webNavigator.trim() ? items(form.webArguments) : [],
  );
  write('webAgent', form.webAgent.trim());
  write('web-agent.arguments', items(form.webAgentArguments));
  write('logFile', form.logFile.trim());
  write('cwb', form.cwb.trim());
  write('language', form.language.trim());
  write(
    'waitForAttach',
    Number(form.waitForAttach) || (base?.waitForAttach === 0 ? 0 : undefined),
  );
  write('startJobList', items(form.startJobList));
  write('startJobNowList', items(form.startJobNowList));
  write('smartclientUrl', form.smartclientUrl.trim());

  for (const option of OPTIONS) {
    const keep =
      (!base && ALWAYS_WRITTEN.includes(option)) ||
      form[option] !== OPTION_DEFAULTS[option] ||
      base?.[option] !== undefined;
    write(option, keep ? form[option] : undefined);
  }

  const extras = { ...asObject(base?.extendFeatures) };
  if (form.charDetails || extras.charDetails !== undefined) {
    extras.charDetails = form.charDetails;
  }
  write('extendFeatures', Object.keys(extras).length ? extras : undefined);
  return config;
}

export function validateForm(
  form: WebEnvironmentForm,
  configs: LaunchConfig[],
  originalName?: string,
): Record<string, FormErrorCode> {
  const errors: Record<string, FormErrorCode> = {};
  const name = form.name.trim();
  if (!name) {
    errors.name = 'required';
  } else if (name !== originalName && configs.some((c) => c.name === name)) {
    errors.name = 'duplicated';
  }
  if (form.waitForAttach.trim() && !/^\d+$/.test(form.waitForAttach.trim())) {
    errors.waitForAttach = 'integer';
  }
  return errors;
}

export function listWebEnvironments(configs: LaunchConfig[]): LaunchConfig[] {
  return configs.filter((c) => c.type === WEB_DEBUG_TYPE);
}

export function saveConfig(
  configs: LaunchConfig[],
  config: LaunchConfig,
  originalName?: string,
): LaunchConfig[] {
  const index = configs.findIndex(
    (c) => c.name === (originalName ?? config.name),
  );
  return index < 0
    ? [...configs, config]
    : configs.map((c, i) => (i === index ? config : c));
}

export function removeConfig(
  configs: LaunchConfig[],
  name: string,
): LaunchConfig[] {
  return configs.filter((c) => !(c.type === WEB_DEBUG_TYPE && c.name === name));
}

/** Paths already used by other environments (for autocomplete). */
export function usedValues(
  configs: LaunchConfig[],
  key: 'webAgent' | 'webNavigator',
): string[] {
  const values = listWebEnvironments(configs)
    .map((c) => text(c[key]))
    .filter((v) => v !== '');
  return [...new Set(values)];
}
