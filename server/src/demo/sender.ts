// Signs and broadcasts transfers from one demo wallet (v5r1, testnet only, PRD §4.9). Sends are serialised per wallet: the next
// transfer waits until the previous one has moved the wallet's seqno, because a v5 wallet accepts exactly the current seqno.
import { beginCell, external, internal, SendMode, storeMessage } from "@ton/core";
import type { WalletContractV5R1 } from "@ton/ton";
import { z } from "zod";
import { ChainHttpError } from "../chain/toncenter.js";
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
  /** TON Center answered 5xx to the signed message: send the same message again this many times (same seqno: never twice). */
  readonly sendRetries?: number;
  readonly sendRetryBaseMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly now?: () => number;
}

/** The previous demo transfer has not moved the wallet's seqno yet: nothing was signed or sent for this one. */
export class DemoBusyError extends Error {
  constructor() {
    super("demo wallet: the previous transfer has not landed yet");
  }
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

  /** `use_v2: "true"` reads the account from a liteserver, not the v3 index, so a late index does not hold back the seqno (ADR-0035). */
  async state(): Promise<WalletState> {
    const r = walletInfo.parse(await this.api.get("testnet", "/walletInformation", { address: this.address, use_v2: "true" }));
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
      if (now() >= deadline) throw new DemoBusyError();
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
    const boc = cell.toBoc().toString("base64");
    for (let attempt = 0; ; attempt += 1) {
      try {
        await this.api.post("testnet", "/message", { boc });
        break;
      } catch (e) {
        if (!(e instanceof ChainHttpError) || e.status < 500 || attempt >= (this.t.sendRetries ?? 0)) throw e;
        await sleep((this.t.sendRetryBaseMs ?? 1000) * 2 ** attempt);
      }
    }
    this.lastSeqno = s.seqno;
    return cell.hash().toString("hex");
  }
}
