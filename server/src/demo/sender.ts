// Signs and broadcasts transfers from one demo wallet (v5r1, testnet only, PRD §4.9). Sends are serialised per wallet: the next
// transfer waits until the previous one has moved the wallet's seqno, because a v5 wallet accepts exactly the current seqno.
import { beginCell, external, internal, SendMode, storeMessage } from "@ton/core";
import type { WalletContractV5R1 } from "@ton/ton";
import { z } from "zod";
import type { TonCenter } from "../chain/toncenter.js";

const walletInfo = z.object({
  balance: z.string().regex(/^\d+$/),
  status: z.string(),
  seqno: z.number().int().min(0).optional(),
});

export interface WalletState {
  readonly nano: bigint;
  readonly status: string;
  readonly seqno: number;
}

export interface SenderTiming {
  /** Give up when the previous transfer has not moved the seqno within this time. */
  readonly seqnoWaitMs: number;
  readonly seqnoPollMs: number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly now?: () => number;
}

export class DemoSender {
  private queue: Promise<unknown> = Promise.resolve();
  private lastSeqno = -1;

  constructor(
    private readonly api: TonCenter,
    private readonly wallet: WalletContractV5R1,
    private readonly secretKey: Buffer,
    private readonly t: SenderTiming,
  ) {}

  /** Raw form, as the matcher compares it. */
  get address(): string {
    return this.wallet.address.toRawString();
  }

  async state(): Promise<WalletState> {
    const r = walletInfo.parse(await this.api.get("testnet", "/walletInformation", { address: this.address, use_v2: "false" }));
    return { nano: BigInt(r.balance), status: r.status, seqno: r.seqno ?? 0 };
  }

  /** Queues one transfer; resolves with the hash (hex) of the external message once TON Center accepted it. */
  send(to: string, amountNano: bigint, comment: string | null): Promise<string> {
    const run = this.queue.then(
      () => this.sendNow(to, amountNano, comment),
      () => this.sendNow(to, amountNano, comment),
    );
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async sendNow(to: string, amountNano: bigint, comment: string | null): Promise<string> {
    const sleep = this.t.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    const now = this.t.now ?? Date.now;
    const deadline = now() + this.t.seqnoWaitMs;
    let s = await this.state();
    while (s.seqno <= this.lastSeqno) {
      if (now() >= deadline) throw new Error("demo wallet: the previous transfer has not landed yet");
      await sleep(this.t.seqnoPollMs);
      s = await this.state();
    }
    const transfer = this.wallet.createTransfer({
      seqno: s.seqno,
      secretKey: this.secretKey,
      sendMode: SendMode.PAY_GAS_SEPARATELY + SendMode.IGNORE_ERRORS,
      messages: [internal({ to, value: amountNano, bounce: false, ...(comment === null ? {} : { body: comment }) })],
    });
    const message = external({ to: this.wallet.address, body: transfer, ...(s.status === "active" ? {} : { init: this.wallet.init }) });
    const cell = beginCell().store(storeMessage(message)).endCell();
    await this.api.post("testnet", "/message", { boc: cell.toBoc().toString("base64") });
    this.lastSeqno = s.seqno;
    return cell.hash().toString("hex");
  }
}
