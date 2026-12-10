import * as assert from "assert";
import { join } from "path";
import {
  LaunchConfig,
  buildConfig,
  listWebEnvironments,
  newForm,
  readForm,
  removeConfig,
  saveConfig,
  usedValues,
  validateForm,
} from "../../../src/launcher/web/webEnvironments";
import { detectBrowsers } from "../../../src/launcher/web/browsers";

const desktop: LaunchConfig = { type: "totvs_language_debug", name: "Desktop" };
const form = (extra = {}) => ({ ...newForm(), name: "(HML)", ...extra });

suite("Web debug environments", () => {
  test("new environment uses default web-agent and browser and writes no log", () => {
    assert.deepStrictEqual(buildConfig(form()), {
      type: "totvs_language_web_debug",
      request: "launch",
      name: "(HML)",
      program: "${command:AskForProgramName}",
      cwb: "${workspaceFolder}",
      isMultiSession: true,
      enableTableSync: true,
    });
  });

  test("informed web-agent, browser and arguments are written", () => {
    const config = buildConfig(
      form({
        webAgent: " C:\\wa.exe ",
        webNavigator: "C:\\chrome.exe",
        webArguments: "--incognito\n\n --x ",
        webAgentArguments: "-a",
      })
    );
    assert.strictEqual(config.webAgent, "C:\\wa.exe");
    assert.strictEqual(config.webNavigator, "C:\\chrome.exe");
    assert.deepStrictEqual(config["web.arguments"], ["--incognito", "--x"]);
    assert.deepStrictEqual(config["web-agent.arguments"], ["-a"]);
  });

  test("browser arguments are ignored without a browser (TDS requirement)", () => {
    assert.strictEqual(
      "web.arguments" in buildConfig(form({ webArguments: "--x" })),
      false
    );
  });

  test("going back to default removes web-agent and browser and keeps unknown keys", () => {
    const base: LaunchConfig = {
      ...buildConfig(form({ webAgent: "a.exe", webNavigator: "c.exe" })),
      presentation: { order: 1 },
    };
    const config = buildConfig(
      { ...readForm(base), webAgent: "", webNavigator: "" },
      base
    );
    assert.strictEqual("webAgent" in config, false);
    assert.strictEqual("webNavigator" in config, false);
    assert.deepStrictEqual(config.presentation, { order: 1 });
  });

  test("reading and building without changes returns the same configuration", () => {
    const original: LaunchConfig = {
      type: "totvs_language_web_debug",
      request: "launch",
      name: "X",
      program: "sigamdi",
      trace: false,
      isMultiSession: false,
      enableMultiThread: true,
      waitForAttach: 5,
      language: "por",
      startJobList: ["J1", "J2"],
      programArguments: ["a"],
      logFile: "l.log",
      cwb: "c",
      smartclientUrl: "http://x/webapp/",
      extendFeatures: { charDetails: true, other: 1 },
    };
    assert.deepStrictEqual(buildConfig(readForm(original), original), original);
  });

  test("options with the TDS default value are not written; changed ones are", () => {
    const config = buildConfig(
      form({
        trace: false,
        doNotShowSplash: true,
        charDetails: true,
        waitForAttach: "3",
      })
    );
    assert.strictEqual(config.trace, false);
    assert.strictEqual(config.doNotShowSplash, true);
    assert.strictEqual(config.waitForAttach, 3);
    assert.deepStrictEqual(config.extendFeatures, { charDetails: true });
    assert.strictEqual("enableProfile" in config, false);
  });

  test("validation requires a unique name and a valid number", () => {
    const existing = [desktop, buildConfig(form())];
    assert.strictEqual(validateForm(form({ name: " " }), existing).name, "required");
    assert.strictEqual(validateForm(form(), existing).name, "duplicated");
    assert.strictEqual(
      validateForm(form({ name: "Desktop" }), existing).name,
      "duplicated"
    );
    assert.deepStrictEqual(validateForm(form(), existing, "(HML)"), {});
    assert.strictEqual(
      validateForm(form({ name: "N", waitForAttach: "abc" }), existing)
        .waitForAttach,
      "integer"
    );
  });

  test("save appends or replaces in place; remove only affects web debug", () => {
    const a = buildConfig(form({ name: "A" }));
    const b = buildConfig(form({ name: "B" }));
    assert.deepStrictEqual(saveConfig([desktop], a), [desktop, a]);
    assert.deepStrictEqual(saveConfig([a, desktop], b, "A"), [b, desktop]);
    assert.deepStrictEqual(removeConfig([desktop, a], "A"), [desktop]);
    assert.deepStrictEqual(removeConfig([desktop], "Desktop"), [desktop]);
    assert.deepStrictEqual(listWebEnvironments([desktop, a]), [a]);
  });

  test("usedValues lists paths without repeating", () => {
    const a = buildConfig(form({ name: "A", webAgent: "w.exe" }));
    const b = buildConfig(form({ name: "B", webAgent: "w.exe" }));
    assert.deepStrictEqual(usedValues([a, b, desktop], "webAgent"), ["w.exe"]);
  });
});

suite("Browser detection", () => {
  const env = {
    ProgramFiles: "PF",
    "ProgramFiles(x86)": "PF86",
    LOCALAPPDATA: "LOCAL",
  };

  test("detects only installed browsers, once each", () => {
    const chrome = join("PF", "Google", "Chrome", "Application", "chrome.exe");
    const userChrome = join("LOCAL", "Google", "Chrome", "Application", "chrome.exe");
    const edge = join("PF86", "Microsoft", "Edge", "Application", "msedge.exe");
    const installed = new Set([chrome, userChrome, edge]);
    assert.deepStrictEqual(detectBrowsers(env, (p) => installed.has(p)), [
      { name: "Google Chrome", path: chrome },
      { name: "Microsoft Edge", path: edge },
    ]);
  });

  test("returns an empty list without browsers or environment variables", () => {
    assert.deepStrictEqual(detectBrowsers({}, () => true), []);
    assert.deepStrictEqual(detectBrowsers(env, () => false), []);
  });
});
