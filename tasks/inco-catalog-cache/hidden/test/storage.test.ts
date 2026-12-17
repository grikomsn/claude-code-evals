import assert from "node:assert/strict";
import { access, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { incoProvider } from "../src/index.ts";
import { credentialScope } from "../src/discovery.ts";

const ENV = ["HOME", "PI_CODING_AGENT_DIR"] as const;

/** Run with an isolated HOME and cwd; pi's agent directory derives from both. */
async function isolated(agentDir: string | undefined, fn: (root: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "inco-storage-test-"));
  const saved = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));
  const cwd = process.cwd();
  process.env.HOME = join(root, "home");
  if (agentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
  else process.env.PI_CODING_AGENT_DIR = agentDir;
  process.chdir(root);
  try {
    await fn(root);
  } finally {
    process.chdir(cwd);
    for (const name of ENV) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
    await rm(root, { recursive: true, force: true });
  }
}

/** Fill the cache the way pi does: refresh a provider that uses the default storage. */
async function refresh(provider: ReturnType<typeof incoProvider>, allowNetwork = true): Promise<string[]> {
  await provider.refreshModels!({
    credential: { type: "api_key", key: "synthetic" }, allowNetwork, signal: new AbortController().signal,
    publish: async (publication: { update?: () => void }) => { publication.update?.(); return true; },
  } as never);
  return provider.getModels().map((model) => model.id);
}
const create = () => incoProvider(undefined, async () => Response.json({ data: [{ id: "glm-9-cached", context_length: 1000 }] }));
const FILE = join("cache", "pi-provider-inco", `${credentialScope("synthetic")}.json`);

test("hidden: the cache defaults to pi's agent directory and is read back offline", async () => {
  await isolated(undefined, async (root) => {
    const live = await refresh(create());
    await access(join(root, "home", ".pi", "agent", FILE));
    assert.deepEqual(await refresh(create(), false), live);
  });
});

test("hidden: an empty PI_CODING_AGENT_DIR counts as unset instead of writing under cwd", async () => {
  await isolated("", async (root) => {
    await refresh(create());
    await access(join(root, "home", ".pi", "agent", FILE));
    assert.deepEqual((await readdir(root)).sort(), ["home"]);
  });
});

test("hidden: a tilde in PI_CODING_AGENT_DIR expands to HOME", async () => {
  await isolated("~/custom-agent", async (root) => {
    await refresh(create());
    await access(join(root, "home", "custom-agent", FILE));
    assert.deepEqual((await readdir(root)).sort(), ["home"]);
  });
});

test("hidden: the agent directory is resolved when the cache is used, not when the provider is created", async () => {
  await isolated(undefined, async (root) => {
    const provider = create();
    process.env.PI_CODING_AGENT_DIR = join(root, "late");
    await refresh(provider);
    await access(join(root, "late", FILE));
  });
});
