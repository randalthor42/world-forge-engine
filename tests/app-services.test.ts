import { describe, expect, it } from "vitest";
import { SystemClock } from "../src/engine/clock";
import { WorldGenerator, type WorldBuilder } from "../src/engine/world-generator";
import { WorldLoader, type WorldReader } from "../src/engine/world-loader";
import type { Coastlines, MapArtBuilder } from "../src/render/coastline-builder";
import { defaultSettings } from "../src/world/settings";
import type { WorkerResponse } from "../src/ui/protocol";
import { SettingsMemory, type KeyValueStore } from "../src/ui/storage";
import { WorkerHost } from "../src/ui/worker-host";
import { asText, smallWorld } from "./helpers";

class MemoryStore implements KeyValueStore {
  readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

describe("settings memory", () => {
  it("remembers a valid seed and settings", () => {
    const memory = new SettingsMemory(new MemoryStore());
    expect(memory.load()).toBeNull();
    memory.save({ seed: "misty", settings: defaultSettings() });
    expect(memory.load()).toEqual({ seed: "misty", settings: defaultSettings() });
  });

  it("ignores broken or out-of-range values in storage", () => {
    const store = new MemoryStore();
    const memory = new SettingsMemory(store);
    store.data.set("world-forge:last", "{ nope");
    expect(memory.load()).toBeNull();
    store.data.set("world-forge:last", JSON.stringify({ seed: "x", settings: { ...defaultSettings(), cells: 9 } }));
    expect(memory.load()).toBeNull();
  });
});

describe("worker host", () => {
  function host() {
    const replies: Array<{ message: WorkerResponse; transfer: Transferable[] }> = [];
    const h = new WorkerHost(new WorldGenerator(), new WorldLoader(), new SystemClock(), (message, transfer = []) =>
      replies.push({ message, transfer }),
    );
    return { h, replies };
  }

  it("reports every step, adds the draw buffers and transfers the arrays", () => {
    const { h, replies } = host();
    h.handle({ id: 7, kind: "generate", seed: "host", settings: { ...defaultSettings(), cells: 1_000 } });
    const progress = replies.filter((r) => r.message.kind === "progress").map((r) => r.message);
    expect(progress.map((m) => (m.kind === "progress" ? `${m.event.stepId}:${m.event.done}` : ""))).toEqual([
      "points:false",
      "points:true",
      "cells:false",
      "cells:true",
      "height:false",
      "height:true",
      "moisture:false",
      "moisture:true",
      "buffers:false",
      "buffers:true",
    ]);
    const done = replies.at(-1)!;
    expect(done.message.kind).toBe("done");
    expect(done.transfer).toHaveLength(7);
    if (done.message.kind === "done") {
      expect(asText(done.message.world)).toBe(asText(smallWorld("host", { cells: 1_000 }).world));
      expect(done.message.timings.map((t) => t.id)).toEqual(["points", "cells", "height", "moisture", "buffers"]);
    }
  });

  it("opens saved worlds and turns bad input into readable problems", () => {
    const { h, replies } = host();
    h.handle({ id: 1, kind: "open", text: asText(smallWorld("saved").world) });
    expect(replies.at(-1)!.message.kind).toBe("done");
    h.handle({ id: 2, kind: "open", text: "{" });
    const failed = replies.at(-1)!.message;
    expect(failed.kind === "error" && failed.problems[0]).toMatch(/not valid JSON/);
    h.handle({ id: 3, kind: "generate", seed: "", settings: defaultSettings() });
    const bad = replies.at(-1)!.message;
    expect(bad.kind === "error" && bad.problems).toEqual(["Seed must not be empty"]);
  });

  it("works with any builder, reader and art builder that keep the contracts", () => {
    const real = new WorldGenerator();
    const built: string[] = [];
    const builder: WorldBuilder = {
      generate: (seed, settings, options) => {
        built.push(seed);
        return real.generate(seed, settings, options);
      },
    };
    const reader: WorldReader = {
      load: () => {
        throw new Error("not used here");
      },
    };
    const art: Coastlines = { coast: [], shelves: [], levels: [], waves: [1, 2] };
    const artBuilder: MapArtBuilder = { build: () => art };
    const replies: WorkerResponse[] = [];
    const h = new WorkerHost(builder, reader, new SystemClock(), (message) => replies.push(message), artBuilder);

    h.handle({ id: 4, kind: "generate", seed: "fake", settings: { ...defaultSettings(), cells: 1_000 } });
    const done = replies.at(-1)!;
    expect(built).toEqual(["fake"]);
    expect(done.kind === "done" && done.coastlines).toBe(art);

    h.handle({ id: 5, kind: "open", text: "{}" });
    const failed = replies.at(-1)!;
    expect(failed.kind === "error" && failed.problems.join(" ")).toMatch(/not used here/);
  });
});
