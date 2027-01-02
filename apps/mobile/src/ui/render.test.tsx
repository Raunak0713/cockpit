// Draws the real components to HTML through react-native-web. This checks what a person would read
// and what a screen reader would announce. Taps are covered later by PLAN.md M2-09.
import { describe, expect, mock, test } from "bun:test";
import { type Approval, pairLink, type Session, type TimelineItem } from "@cockpit/protocol";
import { plugin } from "bun";
import type { ReactElement } from "react";
import type { PairStep } from "../net/pair-steps.ts";
import type { Form } from "../state/answer-form.ts";
import type { Answer, Found } from "../state/live.ts";
import {
  buildMockEvents,
  buildMockSessionEvents,
  mockApproval,
  mockRiskyApproval,
} from "../state/mock.ts";
import type { OutMessage } from "../state/outbox.ts";
import { applyEvents, initialState, pendingApprovalForSession } from "../state/reducer.ts";
import { type InboxState, inboxState } from "../state/selectors.ts";
import type { ComposerProps } from "./Composer.tsx";
import type { ModelViewProps } from "./ModelScreen.tsx";
import type { NewSessionViewProps } from "./NewSessionScreen.tsx";
import type { NotificationsViewProps } from "./NotificationsScreen.tsx";
import type { RulesViewProps } from "./RulesScreen.tsx";
import type { SessionViewProps } from "./SessionScreen.tsx";

plugin({
  name: "images",
  setup(build) {
    build.onLoad({ filter: /\.png$/ }, ({ path }) => ({
      exports: { uri: path },
      loader: "object",
    }));
  },
});

const load = (name: string) => import(name);
const web = await load("react-native-web");
mock.module("react-native", () => web);
mock.module("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }),
}));
mock.module("expo-router", () => ({
  useRouter: () => ({ push: () => undefined, back: () => undefined }),
  useFocusEffect: () => undefined,
}));
mock.module("expo-constants", () => ({ default: { deviceName: "My iPhone" } }));
// All the names that the keychain uses, because test files share the modules they load.
mock.module("expo-secure-store", () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));
mock.module("expo-local-authentication", () => ({
  authenticateAsync: async () => ({ success: true }),
}));
mock.module("expo-linking", () => ({ createURL: () => "cockpit:///" }));
mock.module("expo-clipboard", () => ({ setStringAsync: async () => true }));
mock.module("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }));
/** What iOS says about the camera. Null means that it has not answered yet. */
let camera: { granted: boolean; canAskAgain: boolean } | null = null;
mock.module("expo-camera", () => ({
  CameraView: () => "[camera]",
  useCameraPermissions: () => [camera, async () => camera],
}));

const { renderToStaticMarkup } = await load("react-dom/server");
const { AgentLogo, logoSource } = await import("./AgentLogo.tsx");
const { ApprovalSheet } = await import("./ApprovalSheet.tsx");
const { ApprovalScreen, ApprovalView } = await import("./ApprovalScreen.tsx");
const { Button, buttonColors } = await import("./Button.tsx");
const { Composer } = await import("./Composer.tsx");
const { DiffCard, splitPath } = await import("./DiffCard.tsx");
const { DeleteScreen, DeleteView } = await import("./DeleteScreen.tsx");
const { InboxScreen, InboxView } = await import("./InboxScreen.tsx");
const { DesignLab } = await import("./DesignLab.tsx");
const { MessageBubble } = await import("./MessageBubble.tsx");
const { NeedsYouCard } = await import("./NeedsYouCard.tsx");
const { ChoicePicker } = await import("./ChoicePicker.tsx");
const { NewSessionScreen, NewSessionView } = await import("./NewSessionScreen.tsx");
const { ModelScreen, ModelView } = await import("./ModelScreen.tsx");
const { NotificationsScreen, NotificationsView } = await import("./NotificationsScreen.tsx");
const { RulesScreen, RulesView } = await import("./RulesScreen.tsx");
const { PairScreen, PairStepView } = await import("./PairScreen.tsx");
const { SessionRow } = await import("./SessionRow.tsx");
const { SessionScreen, SessionView } = await import("./SessionScreen.tsx");
const { Step } = await import("./Step.tsx");
const { StatusChip } = await import("./StatusChip.tsx");
const { TimelineEntry } = await import("./TimelineEntry.tsx");
const { ThinkingDisclosure } = await import("./ThinkingDisclosure.tsx");

const html = (element: ReactElement): string => renderToStaticMarkup(element);
const labels = (markup: string): string[] =>
  [...markup.matchAll(/aria-label="([^"]*)"/g)].map((match) => match[1] ?? "");
const text = (markup: string): string =>
  markup
    .replace(/<[^>]+>/g, "|")
    .replace(/\|+/g, "|")
    .replaceAll("&#x27;", "'");

const session: Session = {
  id: "s",
  agent: "claude",
  nativeId: "n",
  title: "Refactoring the auth middleware",
  repo: { id: "r", name: "crypt", path: "~/crypt", branch: "main" },
  cwd: "~/crypt",
  status: "running",
  unread: false,
  createdAt: 1,
  updatedAt: 1,
  lastLine: "Editing src/auth.ts…",
};

const MINUTE = 60_000;
/** The inbox with the sample sessions, as if they came from a Mac. */
const inbox = (extra: Partial<InboxState> = {}, now = 0): string => {
  const app = applyEvents(initialState(), buildMockEvents().slice(0, 7));
  const link = { phase: "paired", macName: "My Mac", status: "live", hasLoaded: true } as const;
  return html(
    <InboxView
      state={{
        ...inboxState({
          ...link,
          app,
          answers: {},
          reading: null,
          outbox: [],
          stops: {},
          choices: null,
          modes: {},
          switches: {},
          removals: {},
          rules: null,
          notifications: null,
          starting: null,
        }),
        ...extra,
      }}
      now={now}
    />,
  );
};

const nothing = () => undefined;
/** A sample session, as if its conversation came from a Mac. */
const conversation = (id: string, extra: Partial<SessionViewProps> = {}): string => {
  const app = applyEvents(initialState(), buildMockSessionEvents(id));
  const session = app.sessions[id];
  const rest = { hasOlder: false, isLoadingOlder: false };
  const reading = { sessionId: id, state: "ready", ...rest } as const;
  return html(
    <SessionView
      {...{ session, items: app.itemsBySession[id], outbox: [], reading, status: "live" }}
      approval={pendingApprovalForSession(app, id)}
      hasLoaded
      {...{ onBack: nothing, onReview: nothing, onAnswer: nothing, onSend: nothing }}
      {...{ onDraft: nothing, onStop: nothing, onOlder: nothing, onTryAgain: nothing }}
      {...{ onSendAgain: nothing, onDiscard: nothing, onAutoEdits: nothing, onModel: nothing }}
      onDelete={nothing}
      {...extra}
    />,
  );
};

describe("request card", () => {
  test("an answer that is on its way can't be given twice", () => {
    for (const approval of [mockApproval, mockRiskyApproval]) {
      const markup = html(<NeedsYouCard approval={approval} answer={{ isSending: true }} />);
      expect(labels(markup)).toContain("Sending…");
      expect(labels(markup)).not.toContain("Allow once");
      expect(markup.split('aria-disabled="true"').length - 1).toBe(2);
    }
  });

  test("an answer that failed says why, and can be given again", () => {
    const answer = { isSending: false, problem: "The agent is gone." };
    const markup = html(<NeedsYouCard approval={mockApproval} answer={answer} />);
    expect(text(markup)).toContain("The agent is gone.");
    expect(labels(markup)).toContain("Allow once");
  });

  test("a question that needs more than a yes has to be opened", () => {
    const names = labels(html(<NeedsYouCard approval={{ ...mockApproval, kind: "select" }} />));
    expect(names).toContain("Answer");
    expect(names).not.toContain("Allow once");
  });

  test("an ordinary request can be answered from the inbox", () => {
    const names = labels(html(<NeedsYouCard approval={mockApproval} session={session} />));
    expect(names).toContain("Allow once");
    expect(names).toContain("Deny");
  });

  test("a high-risk request can't be allowed from the inbox", () => {
    const markup = html(<NeedsYouCard approval={mockRiskyApproval} />);
    expect(labels(markup)).not.toContain("Allow once");
    expect(labels(markup)).toContain("Review first");
    expect(text(markup)).toContain("Can delete or overwrite work");
  });
});

describe("approval sheet", () => {
  test("shows who asks, the whole command, where, and why", () => {
    const seen = text(html(<ApprovalSheet approval={mockApproval} />));
    expect(seen).toContain("pi wants to run a command");
    expect(seen).toContain("bun run migrate");
    expect(seen).toContain("~/Documents/Code/crypt");
    expect(seen).toContain("applies the new payments schema");
  });

  test("a long command is never shortened", () => {
    const command = `echo ${"x".repeat(900)} && rm -rf build`;
    expect(text(html(<ApprovalSheet approval={{ ...mockApproval, command }} />))).toContain(
      `${"x".repeat(900)} &amp;&amp; rm -rf build`,
    );
  });

  test("always is hidden unless the request permits it", () => {
    const names = (approval: Approval) => labels(html(<ApprovalSheet approval={approval} />));
    expect(names(mockApproval)).toContain("Always allow in this repo");
    expect(names({ ...mockApproval, allowAlways: false })).not.toContain(
      "Always allow in this repo",
    );
    expect(names({ ...mockRiskyApproval, allowAlways: true })).not.toContain(
      "Always allow in this repo",
    );
  });

  test("high risk has to be held, and deny never does", () => {
    const names = labels(html(<ApprovalSheet approval={mockRiskyApproval} />));
    expect(names).toContain("Hold to allow once");
    expect(names).not.toContain("Allow once");
    expect(names).toContain("Deny");
  });

  test("a choice shows its options, and waits for one", () => {
    const approval: Approval = { ...mockApproval, kind: "select", options: ["red", "blue"] };
    const show = (draft?: Form) => html(<ApprovalSheet approval={approval} draft={draft} />);
    const empty = show();
    for (const name of ["red", "blue", "Send answer", "Don&#x27;t answer"]) {
      expect(labels(empty)).toContain(name);
    }
    for (const name of ["Allow once", "Always allow in this repo"]) {
      expect(labels(empty)).not.toContain(name);
    }
    expect(empty.split('aria-disabled="true"').length - 1).toBe(1);
    const picked = show({ value: { picked: ["blue"], text: "" } });
    expect(picked).not.toContain('aria-disabled="true"');
    expect(picked.split('aria-checked="true"').length - 1).toBe(1);
  });

  test("a text can be typed, and starts with what the agent suggests", () => {
    const approval: Approval = { ...mockApproval, kind: "input", title: "Which branch?" };
    const empty = html(<ApprovalSheet approval={approval} />);
    expect(labels(empty)).toContain("Your answer: Which branch?");
    expect(empty).toContain("Type your answer");
    expect(html(<ApprovalSheet approval={{ ...approval, prefill: "main" }} />)).toContain("main");
    const note = html(<ApprovalSheet approval={{ ...approval, kind: "editor", prefill: "a" }} />);
    expect(note).toContain("<textarea");
  });

  test("several questions are shown together, and a secret is hidden", () => {
    const approval: Approval = {
      ...{ ...mockApproval, kind: "question" },
      questions: [
        {
          ...{ id: "a", header: "Food", question: "What to eat?", allowOther: true },
          options: [{ label: "Pizza", description: "Half an hour" }],
        },
        { id: "b", question: "The key?", isSecret: true },
        { id: "c", question: "With it?", multiSelect: true, options: [{ label: "Water" }] },
      ],
    };
    const markup = html(<ApprovalSheet approval={approval} />);
    for (const part of ["Food", "What to eat?", "Pizza", "Half an hour", "The key?", "Water"]) {
      expect(text(markup)).toContain(part);
    }
    expect(labels(markup)).toContain("Pizza, Half an hour");
    expect(markup).toContain("Or type something else");
    expect(markup.split('type="password"').length - 1).toBe(1);
    expect(markup.split('role="checkbox"').length - 1).toBe(1);
  });

  test("a risky question still has to be held", () => {
    const approval: Approval = { ...mockRiskyApproval, kind: "select", options: ["red"] };
    const names = labels(html(<ApprovalSheet approval={approval} />));
    expect(names).toContain("Hold to send answer");
    expect(names).not.toContain("Send answer");
  });
});

describe("approval screen", () => {
  const show = (approval?: Approval, answer?: Answer, found?: Found) =>
    html(
      <ApprovalView
        approval={approval}
        answer={answer}
        found={found}
        onOpenChat={() => undefined}
        onAnswer={() => undefined}
        onClose={() => undefined}
      />,
    );

  test("a waiting request can be answered", () => {
    expect(labels(show(mockApproval))).toContain("Allow once");
    expect(labels(show(mockApproval, { isSending: false, problem: "Gone" }))).toContain("Deny");
  });

  test("an answer on its way can't be changed", () => {
    const markup = show(mockApproval, { isSending: true });
    expect(text(markup)).toContain("Your answer is on its way");
    for (const name of ["Allow once", "Deny"]) expect(labels(markup)).not.toContain(name);
  });

  test("a closed or unknown request can't be answered, and says why", () => {
    const resolution = { decision: "allow_once", by: "phone", at: 1 } as const;
    const closed = show({ ...mockApproval, status: "resolved", resolution });
    expect(text(closed)).toContain("This was allowed");
    expect(text(show())).toContain("This request is no longer waiting");
    for (const markup of [closed, show()]) expect(labels(markup)).not.toContain("Deny");
  });

  test("a request from a notification is looked up before it is called closed", () => {
    for (const found of [{}, { approval: mockApproval }]) {
      const markup = show(undefined, undefined, found);
      expect(text(markup)).toContain("Loading");
      expect(text(markup)).not.toContain("no longer waiting");
      expect(labels(markup)).not.toContain("Open the chat");
    }
    const resolution = { decision: "deny", by: "phone", at: 1 } as const;
    const closed = { ...mockApproval, status: "resolved", resolution } as const;
    const markup = show(undefined, undefined, { approval: closed });
    expect(text(markup)).toContain("This was denied");
    expect(labels(markup)).toContain("Open the chat");
    const failed = show(undefined, undefined, { problem: "Can't reach your Mac." });
    expect(text(failed)).toContain("Can't reach your Mac.");
    expect(labels(html(<ApprovalScreen id="a_1" />))).toContain("Close");
  });

  test("a question that needs a choice gets one, or no answer", () => {
    const markup = show({ ...mockApproval, kind: "select", options: ["red"] });
    for (const name of ["red", "Send answer", "Don&#x27;t answer"]) {
      expect(labels(markup)).toContain(name);
    }
    expect(labels(markup)).not.toContain("Allow once");
  });

  test("a change to files names every file", () => {
    const files = [{ path: "a.ts", additions: 2, deletions: 1 }, { path: "b.ts" }];
    const seen = text(show({ ...mockApproval, kind: "file_change", files }));
    expect(seen).toContain("a.ts (+2 −1)");
    expect(seen).toContain("b.ts (+0 −0)");
  });

  test("a change to files shows the lines, before the answer", () => {
    const files = [
      { path: "a.ts", diff: "@@ -7 +8 @@\n-old\n+new" },
      { path: "a.ts", diff: "+x\u202ey" },
    ];
    const markup = show({ ...mockApproval, kind: "file_change", files });
    for (const part of ["Line 8", "− old", "+ new", "+ x\\u{202e}y"]) {
      expect(text(markup)).toContain(part);
    }
    expect(text(markup).indexOf("+ new")).toBeLessThan(text(markup).indexOf("Allow once"));
    expect(labels(markup)).toContain("Removed old");
    expect(text(show({ ...mockApproval, files: [{ path: "a.ts" }] }))).toContain("didn't say");
  });

  test("a very long change says how much more there is", () => {
    const diff = (count: number) => "+line\n".repeat(count);
    const names = (count: number) =>
      labels(show({ ...mockApproval, files: [{ path: "a.ts", diff: diff(count) }] }));
    expect(names(201)).toContain("Show all 201 lines");
    expect(names(200)).not.toContain("Show all 200 lines");
  });

  test("hidden characters in a command can be seen", () => {
    expect(text(show({ ...mockApproval, command: "rm a\u200bb" }))).toContain("rm a\\u{200b}b");
  });
});

describe("pairing", () => {
  const address = "my-mac.example.ts.net";
  const link = { url: `https://${address}`, token: "abcdefghij_KLMNOPQ-1" };

  test("it begins with the camera, once that is allowed", () => {
    camera = null;
    expect(text(html(<PairScreen />))).not.toContain("[camera]");
    camera = { granted: false, canAskAgain: true };
    expect(labels(html(<PairScreen />))).toContain("Use the camera");
    camera = { granted: false, canAskAgain: false };
    expect(labels(html(<PairScreen />))).toContain("Open Settings");
    camera = { granted: true, canAskAgain: true };
    const markup = html(<PairScreen />);
    expect(text(markup)).toContain("[camera]");
    expect(labels(markup)).toEqual(expect.arrayContaining(["Close", "Type it instead"]));
  });

  test("a link from elsewhere shows its address and asks first", () => {
    const markup = html(<PairScreen link={pairLink(link)} />);
    expect(text(markup)).toContain("Pair with this Mac?");
    expect(text(markup)).toContain(address);
    expect(labels(markup)).toEqual(expect.arrayContaining(["Pair", "Cancel"]));
    expect(markup).not.toContain(link.token);
    expect(text(html(<PairScreen link="cockpit://pair?v=9" />))).toContain("not a pairing link");
  });

  test("typing by hand: nothing can be sent until both fields are filled in", () => {
    const markup = html(<PairStepView step={{ name: "type" }} />);
    expect(labels(markup)).toEqual(
      expect.arrayContaining(["Address of your Mac", "6-digit code", "Pair", "Scan instead"]),
    );
    expect(markup).toMatch(/aria-disabled="true"[^>]*aria-label="Pair"/);
  });

  test("the other steps say what happens", () => {
    const seen = (step: PairStep) => text(html(<PairStepView step={step} />));
    expect(seen({ name: "scan", problem: "Not ours." })).toContain("Not ours.");
    expect(seen({ name: "waiting" })).toContain("say yes on your Mac");
    expect(seen({ name: "failed", message: "Your Mac said no." })).toContain("Your Mac said no.");
    expect(seen({ name: "done", daemonName: "My Mac" })).toContain("can now reach My Mac");
  });

  test("the inbox leads to it", () => {
    const unpaired = inbox({ phase: "unpaired", hasLoaded: false });
    expect(labels(unpaired)).toContain("Pair with your Mac");
    expect(labels(unpaired)).not.toContain("New session");
    expect(labels(inbox())).not.toContain("Pair with your Mac");
    expect(labels(inbox({ status: "offline" }))).toContain("Pair again");
  });
});

describe("agent logos", () => {
  test("regression: pi uses the one-colour files from its press kit, unchanged", async () => {
    // Checksums of pi-logo-monochrome-on-dark.png and -on-light.png from pi.dev/press-kit.
    for (const [file, sum] of [
      ["pi.png", "50a5117c56880913aa76a45b4485672de601a3af3438491cab336ed5009094de"],
      ["pi-dark.png", "c2c8025fa8523dc0ffcf02ef67d4a7cc850ee5d48eefd1f84a055a12f8c7e4cc"],
    ] as const) {
      const bytes = await Bun.file(`${import.meta.dir}/../../assets/agents/${file}`).bytes();
      expect(new Bun.CryptoHasher("sha256").update(bytes).digest("hex")).toBe(sum);
    }
  });

  test("light screens get the dark logos", () => {
    for (const agent of ["pi", "codex"] as const) {
      expect(JSON.stringify(logoSource(agent, "light"))).toContain(`/${agent}-dark.png`);
      expect(JSON.stringify(logoSource(agent, "dark"))).toContain(`/${agent}.png`);
    }
    expect(JSON.stringify(logoSource("claude", "light"))).toContain("/claude.png");
  });

  test("every logo takes the same space", () => {
    expect(html(<AgentLogo agent="claude" size={20} />)).toContain("width:20px;height:20px");
    const pi = html(<AgentLogo agent="pi" size={20} />);
    expect(pi).toContain("width:16px;height:16px;margin-left:2px;margin-right:2px");
  });
});

describe("session parts", () => {
  test("a row announces title, agent, status, activity and time", () => {
    expect(labels(html(<SessionRow session={session} timeLabel="0:42" />))).toContain(
      "Refactoring the auth middleware, Claude, Running, crypt · Editing src/auth.ts…, 0:42",
    );
    const other = html(
      <SessionRow
        session={{ ...session, title: "", status: "error", error: "Lost", costUsd: 0.14 }}
        timeLabel="2h"
      />,
    );
    expect(text(other)).toContain("Untitled session");
    expect(text(other).replaceAll("|", "")).toContain("$0.14");
  });

  test("the composer offers Stop only while running, and Send always", () => {
    const idle = labels(html(<Composer agent="pi" />));
    expect(idle).toContain("Send");
    expect(idle).not.toContain("Stop");
    const running = labels(html(<Composer agent="pi" running compact />));
    expect(running).toContain("Send");
    expect(running).toContain("Stop");
    expect(html(<Composer agent="pi" draft="half a" />)).toContain("half a");
  });

  test("the model makes room for what is typed, and its effort stays", () => {
    const show = (props: Partial<ComposerProps>) =>
      text(html(<Composer agent="pi" model="Big (Free)" effort="Max" {...props} />));
    expect(show({})).toContain("|Big|Max|");
    expect(show({ draft: "Fix it" })).toContain("Max");
    expect(show({ draft: "Fix it" })).not.toContain("Big");
    expect(show({ draft: "Fix it", effort: undefined })).toContain("Big");
  });

  test("regression: the text in the message box sat too low", () => {
    // iOS puts all the extra height of a line above its text.
    const [box = ""] = html(<Composer agent="pi" />).match(/<textarea[^>]*>/) ?? [];
    expect(box).toContain("Message pi");
    expect(box).not.toContain("line-height");
  });

  test("status is always written in words", () => {
    for (const [status, word] of [
      ["running", "Running"],
      ["needs_you", "Needs you"],
      ["error", "Error"],
    ] as const) {
      expect(text(html(<StatusChip status={status} />))).toContain(word);
    }
  });

  test("a step is one line until you open it, and a failure shows its output at once", () => {
    const item: TimelineItem = {
      id: "i",
      sessionId: "s",
      seq: 1,
      kind: "tool_call",
      createdAt: 1,
      status: "done",
      durationMs: 1_200,
      tool: { callId: "c", name: "test", title: "Ran bun test", resultPreview: "12 passed" },
    };
    const step = (extra: Partial<TimelineItem> = {}, startsOpen = false) =>
      html(<Step item={{ ...item, ...extra }} startsOpen={startsOpen} />);
    expect(text(step())).toBe("|Ran bun test|1.2s|");
    expect(labels(step())).toEqual(["Ran bun test, 1.2s, show all of it"]);
    expect(text(step({}, true))).toBe("|Ran bun test|1.2s|12 passed|");
    expect(labels(step({}, true))).toEqual(["Ran bun test, 1.2s, show less"]);
    const tool = { ...item.tool, callId: "c", name: "test", title: "Ran bun test" };
    const long = { ...tool, output: "1 passed\n12 passed\n", subtitle: "--bail", truncated: true };
    expect(text(step({ tool: long }, true))).toBe(
      "|Ran bun test|1.2s|--bail|1 passed\n12 passed|Only a part of the output was kept.|",
    );
    expect(text(step({ status: "error" }))).toBe("|Ran bun test|Failed|12 passed|");
    expect(text(step({ status: "streaming" }))).not.toContain("1.2s");
    const denied = { ...tool, title: "a.ts", resultPreview: "Denied", outcome: "denied" } as const;
    // Said once, next to the title, and there is nothing to open.
    expect(text(step({ tool: denied }))).toBe("|a.ts|Denied|");
    expect(labels(step({ tool: denied }))).toEqual(["a.ts, Denied"]);
  });

  test("an edit shows how much changed, and its lines once it is open", () => {
    const lines = [
      { type: "del", text: "Hi" },
      { type: "add", text: "Hello" },
    ] as const;
    const hunks = [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: [...lines] }];
    const file = { path: "src/a.ts", additions: 1, deletions: 1, hunks };
    const item: TimelineItem = {
      ...{ id: "i", sessionId: "s", seq: 1, kind: "tool_call", createdAt: 1, status: "done" },
      tool: { callId: "c", name: "edit", title: "Edit src/a.ts", resultPreview: "Replaced 1" },
      diff: { files: [file] },
    };
    const step = (files = [file], startsOpen = false) =>
      html(<Step item={{ ...item, diff: { files } }} startsOpen={startsOpen} />);
    expect(text(step())).toBe("|Edit src/a.ts|+1|−1|");
    expect(labels(step())).toEqual(["Edit src/a.ts, 1 added, 1 removed, show all of it"]);
    expect(text(step([file], true))).toBe("|Edit src/a.ts|+1|−1|− Hi|+ Hello|");
    const both = labels(step([file, { ...file, path: "b.ts" }]));
    expect(both).toContain("src/a.ts, 1 added, 1 removed");
    expect(both).toContain("b.ts, 1 added, 1 removed");
    // Without the lines there is nothing to open.
    expect(labels(step([{ ...file, hunks: [] }]))).toEqual(["Edit src/a.ts, 1 added, 1 removed"]);
  });

  test("regression: an edit in a chat is not told twice", () => {
    const base = { sessionId: "s_pi_migrate", createdAt: 1, status: "done" } as const;
    const tool = { callId: "c", name: "edit", title: "Write billi.txt" } as const;
    const files = [{ path: "billi.txt", additions: 2, deletions: 0 }];
    const items: TimelineItem[] = [
      { ...base, id: "i_1", seq: 1, kind: "tool_call", tool },
      { ...base, id: "i_2", seq: 2, kind: "diff", diff: { files } },
    ];
    const seen = text(conversation("s_pi_migrate", { items }));
    expect(seen).toContain("Write billi.txt|+2|");
    expect(seen).not.toContain("Changed billi.txt");
  });

  test("a changed file leads with its name and hides empty counts", () => {
    expect(splitPath("src/db/schema.ts")).toEqual({ name: "schema.ts", folder: "src/db" });
    expect(splitPath("README.md")).toEqual({ name: "README.md", folder: "" });
    const files = [{ path: "src/a.ts", additions: 14, deletions: 0 }];
    const markup = html(<DiffCard diff={{ files }} />);
    expect(text(markup).replaceAll("|", "")).toContain("+14");
    expect(text(markup)).not.toContain("−");
    expect(labels(markup)).toContain("src/a.ts, 14 added, 0 removed");
  });

  test("thinking shows how long it took once it is known", () => {
    const show = (props: Parameters<typeof ThinkingDisclosure>[0]) =>
      labels(html(<ThinkingDisclosure {...props} />));
    expect(show({ text: "a", durationMs: 6_000 })).toEqual(["Thought for 6s, show all of it"]);
    expect(show({})).toEqual(["Thought"]);
    expect(show({ streaming: true })).toEqual(["Thinking"]);
  });
});

describe("buttons", () => {
  test("only the answering button is lime, and every kind is readable", async () => {
    const { contrastRatio } = await import("../theme/contrast.ts");
    const { palette } = await import("../theme/tokens.ts");
    for (const mode of ["dark", "light"] as const) {
      const c = palette(mode);
      for (const kind of ["signal", "solid", "quiet", "danger"] as const) {
        const { bg, fg } = buttonColors(kind, mode);
        expect(
          contrastRatio(fg, bg === "transparent" ? c["bg.surface"] : bg),
        ).toBeGreaterThanOrEqual(4.5);
      }
      // These two sit on the request card.
      const ink = buttonColors("ink", mode);
      expect(contrastRatio(ink.fg, ink.bg)).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(buttonColors("inkOutline", mode).fg, c["status.needsYou"]),
      ).toBeGreaterThanOrEqual(4.5);
    }
    expect(buttonColors("solid").bg).not.toBe(palette("dark")["status.needsYou"]);
  });

  test("a disabled button says so to a screen reader", () => {
    expect(html(<Button label="Go" disabled />)).toContain('aria-disabled="true"');
  });
});

describe("screens", () => {
  test("the inbox opens with what waits on you", () => {
    const markup = inbox();
    expect(text(markup)).toContain("1 waiting on you|1 still running · 3 agents ready");
    expect(labels(markup)).toContain("New session");
    expect(labels(markup)).toContain("Show only Codex");
  });

  test("the inbox shows nothing before it knows whether there is a Mac", () => {
    const seen = text(html(<InboxScreen />));
    expect(seen).toContain("Cockpit");
    for (const word of ["Mac", "quiet", "waiting", "Live"]) expect(seen).not.toContain(word);
  });

  test("the inbox says how the connection is, and never calls old news the truth", () => {
    expect(labels(inbox())).toContain("Connection: Live");
    const lost = inbox({ status: "reconnecting" });
    expect(labels(lost)).toContain("Connection: Reconnecting");
    expect(text(lost)).toContain("1 waiting on you|From before the connection was lost");
    const off = inbox({ status: "offline", hasLoaded: false });
    expect(labels(off)).toContain("Try now");
    expect(text(off)).toContain("Check that your Mac is awake");
    expect(text(off)).not.toContain("No other sessions yet");
    const loading = inbox({ hasLoaded: false });
    expect(labels(loading)).toContain("Connection: Loading");
    expect(labels(loading)).toContain("Loading");
  });

  test("the inbox shows real times and answers", () => {
    const { createdAt, id } = mockApproval;
    expect(text(inbox({}, createdAt + 5 * MINUTE))).toContain("5m");
    expect(labels(inbox({ answers: { [id]: { isSending: true } } }))).toContain("Sending…");
  });

  test("an inbox without sessions says so", () => {
    const seen = text(inbox({ sessions: {}, approvals: {}, agents: null }));
    expect(seen).toContain("All quiet|Nothing needs you · No agents ready");
    expect(seen).toContain("No other sessions yet");
  });

  test("the session shows its request and context once", () => {
    const seen = text(conversation("s_pi_migrate"));
    expect(seen).toContain("crypt · main · 12% context");
    expect(seen.split("Run migrations?").length - 1).toBe(1);
  });

  test("a session without a repo shows its folder and title, and leads to its request", () => {
    const real = { ...session, repo: undefined, title: "Fix the shop", cwd: "/work/shop" };
    const asking = { ...real, status: "needs_you", pendingApprovalId: "a_1" } as const;
    const quiet = conversation("s_pi_migrate", { session: real, approval: null });
    for (const part of ["Fix the shop", "|shop|", "Editing src/auth.ts…"]) {
      expect(text(quiet)).toContain(part);
    }
    expect(labels(quiet)).not.toContain(`Review: ${mockApproval.title}`);
    const waiting = conversation("s_pi_migrate", { session: asking, approval: mockApproval });
    expect(labels(waiting)).toContain(`Review: ${mockApproval.title}`);
    for (const name of ["Allow once", "Deny", "Stop"]) expect(labels(waiting)).toContain(name);
  });

  test("a session answers like the inbox: risky requests first have to be read", () => {
    const risky = labels(conversation("s_pi_migrate", { approval: mockRiskyApproval }));
    expect(risky).toContain("Review first");
    expect(risky).not.toContain("Allow once");
    const answer = { isSending: false, problem: "The agent is gone." };
    expect(text(conversation("s_pi_migrate", { answer }))).toContain("The agent is gone.");
    const sending = labels(conversation("s_pi_migrate", { answer: { isSending: true } }));
    expect(sending).toContain("Sending…");
    expect(sending).not.toContain("Allow once");
  });

  test("a chat can be deleted from its top, after a question that says what goes", () => {
    for (const id of ["s_pi_migrate", "s_codex_pay"]) {
      expect(labels(conversation(id))).toContain("Delete this chat");
    }
    const show = (extra: Partial<Parameters<typeof DeleteView>[0]> = {}) =>
      html(<DeleteView {...{ session, onClose: nothing, onDelete: nothing, ...extra }} />);
    expect(text(show())).toContain("Delete this chat?");
    expect(text(show())).toContain("Files in crypt stay as they are.");
    expect(labels(show())).toEqual(["Close", "Cancel", "Delete"]);
    const busy = show({ removal: { isSending: true } });
    expect(labels(busy)).toContain("Deleting…");
    expect(busy).toContain('aria-disabled="true"');
    const failed = show({ removal: { isSending: false, problem: "Can't reach your Mac." } });
    expect(text(failed)).toContain("Can't reach your Mac.");
    expect(labels(failed)).toContain("Delete");
    // Another phone may have been quicker.
    expect(text(html(<DeleteScreen id="nope" />))).toContain("This chat is gone");
    expect(labels(show({ session: undefined }))).toEqual(["Close", "Close"]);
  });

  test("the top of a chat only says how it is when that is news", () => {
    const show = (status: Session["status"]) =>
      labels(
        conversation("s_pi_migrate", { session: { ...session, lastLine: undefined, status } }),
      );
    expect(show("idle").some((label) => label.startsWith("Status"))).toBe(false);
    for (const [status, word] of [
      ["running", "Running"],
      ["error", "Error"],
      ["closed", "Closed"],
    ] as const) {
      expect(show(status)).toContain(`Status: ${word}`);
    }
  });

  test("messages that were not read yet say how they are doing", () => {
    const message = (state: OutMessage["state"], problem?: string): OutMessage => ({
      ...{ clientMsgId: state, sessionId: "s", text: `text ${state}`, disposition: "auto" },
      ...{ state, problem },
    });
    const outbox = [message("sending"), message("waiting"), message("failed", "No agent.")];
    const markup = conversation("s_pi_migrate", { outbox });
    for (const part of ["text sending", "Will be sent when your Mac is back", "No agent."]) {
      expect(text(markup)).toContain(part);
    }
    expect(labels(markup).filter((label) => label === "Send again").length).toBe(1);
    expect(labels(markup).filter((label) => label === "Remove").length).toBe(2);
  });

  test("a chat with pi shows whether edits ask first, and why that could not be changed", () => {
    const id = "s_pi_migrate";
    const pi = applyEvents(initialState(), buildMockSessionEvents(id)).sessions[id];
    if (!pi) throw new Error("no sample session");
    const show = (approvalMode: "ask" | "auto_edits", mode?: Answer) =>
      conversation(pi.id, { session: { ...pi, approvalMode }, mode });
    expect(text(show("ask"))).toContain("Asks first");
    expect(labels(show("ask"))).toContain("Edit files without asking");
    expect(text(show("auto_edits"))).toContain("Auto edits");
    expect(text(show("ask", { isSending: false, problem: "Broken." }))).toContain("Broken.");
    const codex = conversation(pi.id, { session: { ...pi, agent: "codex" } });
    expect(labels(codex)).not.toContain("Edit files without asking");
  });

  test("the model and its effort are next to the send button, where they can change", () => {
    const pi = applyEvents(initialState(), buildMockSessionEvents("s_pi_migrate")).sessions
      .s_pi_migrate;
    if (!pi) throw new Error("no sample session");
    const used = { ...pi, model: "a/big", modelDisplay: "Big", thinking: "max" };
    const chat = conversation(pi.id, { session: used });
    expect(labels(chat)).toContain("Change model and effort: Big, Max");
    expect(text(chat).split("Big").length - 1).toBe(1);
    const codex = conversation(pi.id, { session: { ...used, agent: "codex" } });
    expect(text(codex)).not.toContain("Big");

    const big = {
      ...{ id: "a/big", name: "Big", provider: "a", isFree: false },
      levels: ["low", "max"],
    };
    const small = {
      ...{ id: "hub/small", name: "Small", provider: "hub" },
      isFree: true,
      levels: [],
    };
    const show = (extra: Partial<ModelViewProps> = {}) =>
      html(
        <ModelView
          session={used}
          choices={{ state: "ready", folders: [], models: [big, small] }}
          {...{ onClose: nothing, onChange: nothing, onTryAgain: nothing, ...extra }}
        />,
      );
    expect(labels(show())).toEqual(
      expect.arrayContaining(["Low effort", "Max effort", "Change model: Big"]),
    );
    expect(show().split('aria-checked="true"').length - 1).toBe(1);
    expect(labels(show({ session: { ...used, model: "hub/small" } }))).not.toContain("Max effort");
    // A pick shows at once, and nothing says that it is on its way.
    const picked = show({ change: { isSending: true, wanted: { thinking: "low" } } });
    expect(text(picked)).toBe(text(show()));
    expect(picked).toMatch(
      /aria-label="Low effort"[^>]*aria-checked="true"|aria-checked="true"[^>]*aria-label="Low effort"/,
    );
    expect(labels(show({ change: { isSending: true, wanted: { model: "hub/small" } } }))).toContain(
      "Change model: Small",
    );
    const gone = conversation(pi.id, { change: { isSending: false, problem: "pi said no" } });
    expect(text(gone)).toContain("pi said no");
    const refused = show({ change: { isSending: false, problem: "pi said no" } });
    expect(text(refused)).toContain("pi said no");
    const failed = { state: "failed" as const, problem: "No pi.", folders: [], models: [] };
    expect(text(show({ choices: failed }))).toContain("No pi.");
    expect(labels(show({ choices: failed }))).toContain("Try again");
    expect(labels(html(<ModelScreen id="s" />))).toContain("Close");
  });

  test("a conversation says when it loads, failed or goes on, and nothing when it is empty", () => {
    const reading = { sessionId: "s", hasOlder: false, isLoadingOlder: false };
    const show = (extra: Partial<SessionViewProps>) =>
      conversation("s_pi_migrate", { items: [], ...extra });
    expect(labels(show({ reading: null }))).toContain("Loading");
    expect(labels(show({ reading: { ...reading, state: "loading" } }))).toContain("Loading");
    expect(labels(show({ reading: { ...reading, state: "failed" } }))).toContain("Try again");
    const ready = { ...reading, state: "ready" } as const;
    const empty = show({ reading: ready });
    expect(text(empty)).not.toContain("Nothing was said");
    expect(labels(empty)).not.toContain("Loading");
    const older = labels(show({ reading: { ...ready, hasOlder: true } }));
    expect(older).toContain("Show older messages");
    const busy = { ...ready, hasOlder: true, isLoadingOlder: true };
    expect(labels(show({ reading: busy }))).toContain("Loading…");
  });

  test("a session says when its news is old, and why a run was not stopped", () => {
    expect(text(conversation("s_pi_migrate"))).not.toContain("said last");
    const lost = text(conversation("s_pi_migrate", { status: "offline" }));
    expect(lost.replaceAll("|", "")).toContain("Offline. This is what your Mac said last.");
    const stop = { isSending: false, problem: "Broken." };
    expect(text(conversation("s_pi_migrate", { stop }))).toContain("The run was not stopped.");
    const stopping = labels(conversation("s_pi_migrate", { stop: { isSending: true } }));
    expect(stopping).toContain("Stopping");
    expect(stopping).not.toContain("Stop");
  });

  test("a run that simply ended leaves no line, but a stopped one does", () => {
    const ended = (words: string) => {
      const summary: TimelineItem = {
        ...{ id: "i_end", sessionId: "s_pi_migrate", seq: 99, kind: "turn_summary" },
        ...{ createdAt: 1, status: "done", text: words },
      };
      return text(conversation("s_pi_migrate", { items: [summary] }));
    };
    expect(ended("Done")).not.toContain("Done");
    expect(ended("Stopped")).toContain("Stopped");
  });

  test("every kind of event can be read", () => {
    const event = (extra: Partial<TimelineItem>) =>
      text(
        html(
          <TimelineEntry
            agent="pi"
            item={{ ...{ id: "i", sessionId: "s", seq: 1, kind: "error", createdAt: 1 }, ...extra }}
          />,
        ),
      );
    expect(event({ text: "It broke" })).toContain("It broke");
    expect(event({})).toContain("Something went wrong");
    const notice = { code: "x", text: "Look here", severity: "error" } as const;
    expect(event({ kind: "notice", notice })).toContain("Look here");
    expect(event({ kind: "notice", notice: { ...notice, severity: "info" } })).toContain("Look");
    expect(event({ kind: "turn_summary" })).toContain("Completed");
    expect(event({ kind: "turn_summary", text: "Stopped" })).toBe("|Stopped|");
    expect(event({ kind: "image" })).toContain("A picture");
    expect(event({ kind: "approval" })).toBe("");
  });

  test("regression: every session opens as its own agent", () => {
    for (const [id, title, agent, message] of [
      ["s_pi_migrate", "Migrate payments schema", "pi", "Message pi"],
      ["s_claude_auth", "Refactoring the auth middleware", "claude", "Message Claude"],
      ["s_codex_pay", "Fix flaky test in payments", "codex", "Message Codex"],
    ] as const) {
      const markup = conversation(id);
      expect(text(markup)).toContain(title);
      expect(markup).toContain(`placeholder="${message}"`);
      const logos = labels(markup).filter((label) => label.endsWith(" logo"));
      expect(logos).toEqual([`${agent} logo`]);
    }
  });

  test("regression: an unknown session never shows another one", () => {
    expect(text(html(<SessionScreen id="nope" />))).toContain("Loading");
    const seen = text(conversation("nope", { session: undefined }));
    expect(seen).toContain("This session is gone");
    expect(seen).not.toContain("Migrate payments schema");
  });

  test("regression: code in a message has no backticks around it", () => {
    const said = "Set `hello.txt` to this:\n```txt\nHi\n```";
    const seen = (role: "user" | "assistant") =>
      text(html(<MessageBubble agent="pi" role={role} text={said} />));
    expect(seen("assistant")).toContain("Set |hello.txt| to this:");
    expect(seen("assistant")).not.toContain("`");
    // What a person typed stays as they typed it.
    expect(seen("user")).toContain(said);
  });

  test("an answer draws lists, headings and code as what they are", () => {
    const said = "## Done\n- Ran **all** of `it`\n\n```ts\nconst a = 1;\n```\n```\nplain\n```";
    const markup = html(<MessageBubble agent="pi" role="assistant" text={said} />);
    expect(text(markup)).toBe("|Done|•|Ran |all| of |it|const a = 1;|plain|");
    expect(markup).toContain('role="heading"');
    // The code in a line has the colour of the agent.
    expect(markup).toMatch(/color:rgba\(230,188,200,1[.0]*\)[^>]*>it</);
  });

  test("an answer that is being written shows where it goes on", () => {
    const show = (said: string) =>
      text(html(<MessageBubble agent="pi" role="assistant" text={said} streaming />));
    expect(show("")).toContain("▍");
    expect(show("Run:\n```sh\nls")).toContain("ls| ▍");
  });

  test("the list of what is always allowed shows each command and where it counts", () => {
    const rule = { id: "r", agent: "pi" as const, cwd: "/code/shop", createdAt: 1 };
    const show = (rules: RulesViewProps["rules"]) =>
      html(
        <RulesView
          rules={rules}
          onClose={() => undefined}
          onRemove={() => undefined}
          onTryAgain={() => undefined}
        />,
      );
    const full = show({ state: "ready", list: [{ ...rule, command: "bun test\u202e" }] });
    expect(text(full)).toContain("pi in /code/shop");
    expect(text(full)).not.toContain("\u202e");
    expect(labels(full).some((label) => label.startsWith("Remove bun test"))).toBe(true);
    expect(text(show({ state: "ready", list: [] }))).toContain("Nothing yet");
    const failed = show({ state: "failed", list: [], problem: "Can't reach your Mac." });
    expect(text(failed)).toContain("Can't reach your Mac.");
    expect(labels(failed)).toContain("Try again");
    expect(labels(html(<RulesScreen />))).toContain("Loading");
    expect(labels(inbox())).toContain("See what is always allowed");
  });

  test("notifications are explained step by step once they are on", () => {
    const show = (notifications: NotificationsViewProps["notifications"]) =>
      html(
        <NotificationsView
          notifications={notifications}
          onClose={() => undefined}
          onCopy={() => undefined}
          onGetApp={() => undefined}
          onSwitch={() => undefined}
          onTest={() => undefined}
          onTryAgain={() => undefined}
        />,
      );
    const settings = { isOn: false, server: "https://ntfy.example", topic: "cockpit-abc" };
    const off = show({ state: "ready", settings });
    expect(labels(off)).toContain("Turn on notifications");
    expect(text(off)).toContain("through ntfy.example.");
    expect(text(off)).not.toContain("cockpit-abc");
    const on = show({ state: "ready", settings: { ...settings, isOn: true }, wasSent: true });
    for (const label of ["Turn off notifications", "Get ntfy", "Copy topic", "Send a test"]) {
      expect(labels(on)).toContain(label);
    }
    expect(text(on)).toContain("cockpit-abc");
    expect(text(on)).toContain("Sent.");
    const failed = show({ state: "failed", problem: "Can't reach your Mac." });
    expect(text(failed)).toContain("Can't reach your Mac.");
    expect(labels(failed)).toContain("Try again");
    expect(labels(html(<NotificationsScreen />))).toContain("Loading");
    expect(labels(inbox())).toContain("Notifications");
  });

  describe("a new chat", () => {
    const folders = [
      { path: "/code/alpha", name: "alpha" },
      { path: "/code/shop", name: "shop", branch: "main" },
    ];
    const price = { input: 5, output: 25 };
    const models = [
      {
        ...{ id: "a/big", name: "Big", provider: "a", isFree: false, levels: ["low", "max"] },
        price,
      },
      { ...{ id: "hub/small", name: "Small", provider: "hub" }, isFree: true, levels: [] },
    ];
    const last = { ...session, cwd: "/code/shop", model: "a/big", thinking: "max" };
    const form = (extra: Partial<NewSessionViewProps> = {}) =>
      html(
        <NewSessionView
          choices={{ state: "ready", folders, models }}
          starting={null}
          sessions={{ s: last }}
          onCancel={() => undefined}
          onTryAgain={() => undefined}
          onStart={() => undefined}
          {...extra}
        />,
      );

    test("starts without a task, but not before the Mac has answered", () => {
      expect(form()).not.toContain('aria-disabled="true"');
      expect(labels(form())).not.toContain("Task for the agent");
      const early = html(<NewSessionScreen />);
      expect(text(early)).toContain("Waiting for your Mac");
      expect(early).toContain('aria-disabled="true"');
    });

    test("begins with the folder and model of the last one, and says what it costs", () => {
      const markup = form();
      expect(labels(markup)).toContain("Change folder: shop");
      expect(labels(markup)).toContain("Change model: Big");
      expect(labels(markup)).toEqual(expect.arrayContaining(["Low effort", "Max effort"]));
      expect(labels(markup)).not.toContain("High effort");
      expect(markup.split('aria-checked="true"').length - 1).toBe(1);
      expect(text(markup)).toContain("Big from a. $5 in, $25 out per million tokens");
      expect(text(markup)).toContain("Start pi in shop");
    });

    test("never picks a model or folder by itself", () => {
      const first = form({ sessions: {} });
      expect(text(first)).toContain("Pick a folder to start");
      expect(labels(first)).toContain("alpha, /code/alpha");
      expect(labels(first)).toContain("Small, hub · Free");
      expect(labels(first)).not.toContain("Max effort");
      const old = form({ sessions: { s: { ...last, model: "gone" } } });
      expect(text(old)).toContain("Pick a model to start");
    });

    test("has no choice of effort for a model that can't", () => {
      const markup = form({ sessions: { s: { ...last, model: "hub/small" } } });
      expect(text(markup)).toContain("Small from hub. Free.");
      expect(labels(markup)).not.toContain("Max effort");
    });

    test("says that it waits, and what went wrong", () => {
      const nothing = { folders: [], models: [] };
      const loading = form({ choices: { ...nothing, state: "loading" } });
      expect(labels(loading)).toContain("Loading folders and models");
      expect(text(loading)).toContain("Waiting for your Mac");
      const problem = "pi is not installed.";
      const failed = form({ choices: { ...nothing, state: "failed", problem } });
      expect(text(failed)).toContain(problem);
      expect(labels(failed)).toContain("Try again");
      expect(text(form({ starting: { isSending: true } }))).toContain("Starting…");
      const refused = form({ starting: { isSending: false, problem } });
      expect(text(refused)).toContain("The chat was not started. pi is not installed.");
      expect(text(refused)).toContain("Start pi in shop");
    });

    test("a long list shows its start and says how much more there is", () => {
      const choices = Array.from({ length: 35 }, (_, n) => ({
        ...{ id: `f${n}`, title: `folder ${n}`, detail: "/code" },
      }));
      const seen = text(
        html(<ChoicePicker what="folder" choices={choices} onSelect={() => undefined} />),
      );
      expect(seen).toContain("folder 29");
      expect(seen).not.toContain("folder 30");
      expect(seen).toContain("5 more. Search to find them.");
      const none = html(<ChoicePicker what="folder" choices={[]} onSelect={() => undefined} />);
      expect(text(none)).toContain("Nothing found");
    });
  });

  test("the design lab draws every part", () => {
    expect(text(html(<DesignLab />))).toContain("Review first");
    expect(labels(html(<DesignLab />))).toContain("Change model and effort: Opus 5, Max");
  });
});
