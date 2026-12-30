// Loaded into the tests by `rat-sdk twin`. Each LiteSVM becomes two, one with the old program and one
// with the new. Both get every call, and after each transaction both must be in the same state.
const { readFileSync, writeFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { join } = require("node:path");
const { threadId } = require("node:worker_threads");

const { RAT_TWIN_OLD, RAT_TWIN_NEW, RAT_TWIN_OUT } = process.env;
let internal;
try {
  internal = createRequire(join(process.cwd(), "twin.js"))("litesvm/dist/internal.js");
} catch {}
if (internal?.LiteSvm && RAT_TWIN_OUT) {
  const Real = internal.LiteSvm, Failed = internal.FailedTransactionMetadata;
  const programs = [readFileSync(RAT_TWIN_OLD), readFileSync(RAT_TWIN_NEW)];
  const seen = { swapped: 0, others: false, accepted: 0, refused: 0, units: [0, 0], codes: {}, different: [] };
  // Written after every step, since not every test runner says when it ends.
  const save = () => writeFileSync(join(RAT_TWIN_OUT, `${process.pid}-${threadId}.json`), JSON.stringify(seen));
  const differ = (what) => {
    seen.different.push(what);
    save();
    throw new Error(`rat-sdk twin: ${what}`);
  };

  /** The old and the new program if `bytes` is one of them, perhaps after the loader's header. */
  const pair = (bytes) => {
    const data = Buffer.from(bytes);
    for (const at of [0, 45]) {
      if (programs.some((p) => data.length === at + p.length && data.subarray(at).equals(p))) {
        seen.swapped++;
        save();
        return programs.map((p) => Buffer.concat([data.subarray(0, at), p]));
      }
    }
    if (data.subarray(0, 4).toString("latin1") === "\x7fELF") {
      seen.others = true;
      save();
    }
    return null;
  };

  const base58 = (key) => {
    let n = BigInt(`0x${text(key)}`), out = "";
    for (; n; n /= 58n) out = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"[Number(n % 58n)] + out;
    for (const b of key) {
      if (b) break;
      out = `1${out}`;
    }
    return out;
  };
  const text = (key) => Buffer.from(key).toString("hex");
  /** Every account that a transaction names, also through lookup tables. */
  const named = (bytes, vm) => {
    let at = 0;
    const size = () => {
      let n = 0;
      for (let shift = 0; ; shift += 7) {
        const b = bytes[at++];
        n |= (b & 127) << shift;
        if (b < 128) return n;
      }
    };
    const take = (n) => bytes.subarray(at, (at += n));
    take(64 * size());
    const versioned = bytes[at] & 128;
    if (versioned && bytes[at++] !== 128) differ("a transaction has a version that I can't read");
    take(3);
    const keys = Array.from({ length: size() }, () => take(32));
    take(32);
    for (let n = size(); n > 0; n--) {
      take(1);
      take(size());
      take(size());
    }
    for (let n = versioned ? size() : 0; n > 0; n--) {
      const table = vm.getAccount(take(32))?.data(), picked = [...take(size()), ...take(size())];
      if (table) for (const i of picked) if (table.length >= 88 + 32 * i) keys.push(table.subarray(56 + 32 * i, 88 + 32 * i));
    }
    return keys;
  };
  const PROGRAM_DATA = Buffer.from([3, 0, 0, 0]);
  const state = (vm, key) => {
    const a = vm.getAccount(key);
    if (!a) return { lamports: 0n, owner: "", data: Buffer.alloc(0) };
    let data = Buffer.from(a.data());
    // The two programs themselves are meant to differ.
    for (const at of [0, 45]) {
      if (at && !data.subarray(0, 4).equals(PROGRAM_DATA)) continue;
      if (programs.some((p) => data.subarray(at).equals(p))) data = data.subarray(0, at);
    }
    return { lamports: a.lamports(), owner: text(a.owner()), data };
  };
  const failed = (r) => r instanceof Failed;
  const why = (r) => {
    const e = r.err(), inner = typeof e?.err === "function" ? e.err() : e;
    return typeof inner?.code === "number" ? `error ${inner.code}` : (r.toString().match(/custom program error: \S+/)?.[0] ?? `error ${JSON.stringify(inner)}`);
  };
  const events = (meta) => meta.logs().filter((l) => l.startsWith("Program data: ")).join("\n");
  const answer = (meta) => text(meta.returnData().data());

  const compare = (vms, bytes, [a, b], sent) => {
    const which = `transaction ${seen.accepted + seen.refused + 1}`;
    if (failed(a) !== failed(b)) {
      const [no, yes] = failed(a) ? [a, "new"] : [b, "old"];
      differ(`${which}: only the ${yes} program accepts it. The other one says ${why(no)}.\n${no.meta().logs().slice(-6).join("\n")}`);
    }
    if (failed(a)) {
      const codes = [why(a), why(b)];
      if (codes[0] !== codes[1]) seen.codes[codes.join(" became ")] = (seen.codes[codes.join(" became ")] ?? 0) + 1;
    } else {
      const [m, n] = [a.meta?.() ?? a, b.meta?.() ?? b];
      if (events(m) !== events(n)) differ(`${which}: the events in the logs are different.`);
      if (answer(m) !== answer(n)) differ(`${which}: the return data is different.`);
    }
    if (!sent) return;
    for (const key of named(Buffer.from(bytes), vms[0])) {
      const [x, y] = vms.map((vm) => state(vm, key));
      const at = `${which}: account ${base58(key)}`;
      if (x.lamports !== y.lamports) differ(`${at} has ${x.lamports} lamports with the old program and ${y.lamports} with the new one.`);
      if (x.owner !== y.owner) differ(`${at} has another owner.`);
      if (!x.data.equals(y.data)) {
        const i = x.data.findIndex((v, j) => v !== y.data[j]);
        differ(`${at} is different at byte ${i < 0 ? x.data.length : i} of its data.`);
      }
    }
    [a, b].forEach((r, i) => (seen.units[i] += Number((failed(r) ? r.meta() : r).computeUnitsConsumed())));
    seen[failed(a) ? "refused" : "accepted"]++;
    save();
  };

  const snapshot = () => {
    throw new Error("rat-sdk twin can't follow a test that saves or loads a snapshot.");
  };
  const twin = (vms) => {
    const both = (name, args) => vms.map((vm, i) => vm[name](...(typeof args === "function" ? args(i) : args)));
    const special = {
      toBytes: snapshot,
      saveToFile: snapshot,
      addProgramFromFile(id, path) {
        const bytes = readFileSync(path), two = pair(bytes);
        both("addProgram", (i) => [id, two ? two[i] : bytes]);
      },
      addProgram(id, bytes) {
        const two = pair(bytes);
        both("addProgram", (i) => [id, two ? two[i] : bytes]);
      },
      addProgramWithLoader(id, bytes, loader) {
        const two = pair(bytes);
        both("addProgramWithLoader", (i) => [id, two ? two[i] : bytes, loader]);
      },
      setAccount(key, account) {
        const two = pair(account.data());
        both("setAccount", (i) => [key, two ? new internal.Account(account.lamports(), two[i], account.owner(), account.executable(), 0n) : account]);
      },
    };
    for (const name of ["sendLegacyTransaction", "sendVersionedTransaction", "simulateLegacyTransaction", "simulateVersionedTransaction"]) {
      special[name] = (bytes) => {
        const results = both(name, [bytes]);
        compare(vms, bytes, results, name.startsWith("send"));
        return results[0];
      };
    }
    return new Proxy(vms[0], {
      get(vm, name) {
        if (special[name]) return special[name];
        return typeof vm[name] === "function" ? (...args) => both(name, args)[0] : vm[name];
      },
    });
  };
  internal.LiteSvm = new Proxy(Real, {
    construct: () => twin([new Real(), new Real()]),
    get: (_, name) => (name === "default" ? () => twin([Real.default(), Real.default()]) : name === "loadFromFile" || name === "fromBytes" ? snapshot : Real[name]),
  });
}
