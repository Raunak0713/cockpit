// An agent that does nothing by itself. Tests pull the strings.

import { FakeAdapter } from "../../src/adapters/fake.ts";
import type {
  AdapterSink,
  AttachedSession,
  AttachInput,
  ConfigurePatch,
} from "../../src/adapters/types.ts";

export interface Puppet {
  input: AttachInput;
  sink: AdapterSink;
  calls: string[];
}

export class PuppetAdapter extends FakeAdapter {
  /** Every session that was opened, oldest first. */
  readonly puppets: Puppet[] = [];
  /** Replace these to make a step slow or fail. */
  onAttach: (sink: AdapterSink) => Promise<void> = async () => undefined;
  onSend: () => Promise<void> = async () => undefined;
  onConfigure: (patch: ConfigurePatch) => Promise<void> = async () => undefined;
  onStop: () => Promise<void> = async () => undefined;
  onDetach: () => Promise<void> = async () => undefined;
  onForget: () => Promise<void> = async () => undefined;
  /** Native ids of the sessions whose history was deleted. */
  readonly forgotten: string[] = [];

  override async forget(nativeId: string): Promise<void> {
    await this.onForget();
    this.forgotten.push(nativeId);
  }

  override async attach(input: AttachInput, sink: AdapterSink): Promise<AttachedSession> {
    const calls: string[] = [];
    this.puppets.push({ input, sink, calls });
    await this.onAttach(sink);
    return {
      nativeId: input.nativeId ?? `native-${this.puppets.length}`,
      send: async ({ text }) => {
        calls.push(`send ${text}`);
        await this.onSend();
        return "started";
      },
      stop: async () => {
        calls.push("stop");
        await this.onStop();
        return { clearedQueue: [] };
      },
      resolve: async (approval, answer) => {
        calls.push(`${answer.decision} ${approval.id}`);
      },
      configure: (patch) => this.onConfigure(patch),
      clearQueue: async () => ({ steering: [], followUp: [] }),
      detach: async () => {
        calls.push("detach");
        await this.onDetach();
      },
    };
  }
}
