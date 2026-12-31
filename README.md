![Nexus Sync](demo/banner.svg)

# Nexus Sync

**[Try the live demo](https://cenksolac.com/nexus-sync/)** · [Report an issue](https://github.com/CenkSolac/nexus-sync/issues/new/choose) · [First contribution](CONTRIBUTING.md)

[![Tests](https://github.com/CenkSolac/nexus-sync/actions/workflows/test.yml/badge.svg)](https://github.com/CenkSolac/nexus-sync/actions/workflows/test.yml)
[Türkçe](README.tr.md) · [MIT](LICENSE) · Zero runtime dependencies

Merge offline edits to flat JSON records in Node.js, a browser or a modern Android WebView. A desktop can rename a task while a phone marks it complete. Both edits survive. When two users rename the same task differently, the caller decides which title to keep.

## Windows and Android preview

[Client setup and source](apps/README.md) · These apps use a dedicated shared folder and one-time pairing on a local network. The browser example below is a simulation. The npm package contains the JavaScript library and examples.

## Try it

With Node.js 22 or 24, run these commands in order. No dependency installation is needed.

```sh
git clone https://github.com/CenkSolac/nexus-sync.git
cd nexus-sync
npm test
npm run example
npm run demo
```

Open [the local demo](http://127.0.0.1:4173). It simulates two devices in a single tab. Merge the initial edits, restore the previous state, then enter different titles on both sides. Stop the server with Ctrl+C.

## Use the library

Copy [src/index.js](src/index.js) into an ES module project with the MIT notice, or install directly from GitHub with `npm install github:CenkSolac/nexus-sync#v0.3.1` and import from `@cenksolac/nexus-sync`.

```js
import {snapshot, parse, merge, journal} from './src/index.js'

const base = snapshot('trip', [{id:'a', title:'Book train', done:false}])
const desktop = snapshot('trip', [{id:'a', title:'Book night train', done:false}])
const phone = snapshot('trip', [{id:'a', title:'Book train', done:true}])

const received = parse(JSON.stringify(phone))
const result = merge(base, desktop, received)
// result.snapshot.records = [{id:'a', title:'Book night train', done:true}]
```

1. Keep the last snapshot acknowledged by both devices as the common base. Assign stable, unique string IDs before editing.
2. Exchange complete snapshots or patches through a transport you control. Authenticate the peer, limit payload size and check that both peers agreed on the same base revision. The space name only prevents accidental mixing.
3. Merge once on a coordinator. Save and distribute the same accepted result to both peers. Advance the shared base only after both acknowledge it. Keep edits made during exchange for the next round.

Missing records or fields mean deletion. A filtered or partial list is unsafe as input. The library has no networking, identity, encryption, revision negotiation or background service.

### Send only changed records (v0.2)

Run `npm run demo` and try **Patch Lab**. In the included 1,000-task example one update takes 246 bytes compared with 44,820 bytes for the full snapshot (uncompressed UTF-8 JSON, excluding transport headers). A small snapshot can be cheaper than a patch.

```js
import {createPatch, applyPatch} from './src/index.js'

// Sender and receiver each keep an identical copy of base.
const wire = JSON.stringify(await createPatch(base, phone))
const reconstructed = await applyPatch(base, JSON.parse(wire))
const merged = merge(base, desktop, reconstructed)
```

The [runnable example](examples/patch.js) uses Node.js 22+. Modern browsers require Web Crypto in a secure context such as HTTPS or localhost. The original merge API stays synchronous.

- Pass **complete** snapshots to createPatch. Missing rows become explicit deletions. The patch carries full new or changed rows in `upsert` and deleted IDs in `remove`.
- Apply to the agreed base, keeping unsent local edits separate. The receiver verifies the source and reconstructed target against SHA-256 fingerprints of the canonical JSON. Out-of-order or repeated changed patches fail when the base has advanced.
- On failure, keep both copies and recover the last common snapshot. Never silently replace local edits. Payloads are plaintext and fingerprints do not authenticate senders. Use an authenticated channel.
- Both peers still process full snapshots in memory. Only transferred bytes are reduced. This API does not track acknowledgements or retrieve missing revisions.

### Conflict handling

`merge(base, local, remote, resolve?)` returns `{snapshot, conflicts}`. Any unresolved conflict makes the snapshot null. For each conflict the optional callback may return `'local'`, `'remote'` or undefined to defer. Field conflicts preserve independent edits. A delete versus edit or a different simultaneous creation with the same ID requires a whole-record choice (`field === null`). A missing value is JavaScript undefined, distinct from JSON null.

```js
const other = snapshot('trip', [{id:'a', title:'Book bus', done:true}])
const pending = merge(base, desktop, other)
console.log(pending.conflicts[0].field) // title
// After the user selects the desktop title, keep the phone completion too.
const agreed = merge(base, desktop, other, c =>
  c.id === 'a' && c.field === 'title' ? 'local' : undefined
)
```

### Local backup

```js
const history = journal(localStorage, 'trip:history')
history.save(base)
if (agreed.snapshot) history.save(agreed.snapshot)
console.log(history.load())
history.restore() // swap current and previous
```

Use one writer per key and a synchronous storage adapter with atomic setItem and getItem returning null for missing keys. Only the latest two distinct states are retained. A second restore reverses the first. Invalid data and storage errors throw. Protect sensitive data separately. This local undo feature cannot recover a lost device.

### Format and limits

Version 1 snapshots contain only `version`, `space` and `records`. Use plain JSON objects with a unique nonempty string id and flat string, finite number, boolean or null fields. Empty names, constructor, prototype and __proto__ are reserved. Results are ordered by ID. Model nested collections as separate records and validate domain constraints after merging.

Tests cover 5,000 records, field removal, simultaneous changes, duplicate writes and storage failure. See [the test suite](test/sync.test.js). The demo runs in a browser. Native Android transport and physical device testing are outside this release.

## Contributing

Open an issue with synthetic base, local and remote snapshots and the expected result. Never include private user data or credentials. Run `npm test` and include a regression test with fixes.

## Incremental delivery between peers

Run [the example](examples/publish.js) with `node examples/publish.js`. Send `await revision(base)` for the last acknowledged state. Keep a separate `createPublisher({capacity: 4})` per authorization boundary across requests. `await publish(next, revisionId)` returns `{patch}` only when smaller in UTF-8. First contact, eviction or restart returns `{snapshot}`. Use `await applyPatch(base, patch)` before saving. On validation failure retain pending edits and request a full copy. Authenticate peers and protect the transport separately.
