# Academics cloud-facing adapter — not connected

This scaffold targets the **actual** SQL/API contract in [academics-backend](../academics-backend/README.md). It is separate from the working offline preview in `academics/index.html`. It creates no account, login, token, database, child, URL, external request or deployment. The preview still uses only synthetic data and its separate browser key.

## Files

- `cloud-engine.js`: pure, pinned `math.v1` / `english.v1` generators using the user-owned grade-specific educational engines/banks and a deterministic, seeded PRNG.
- `cloud-adapter.js`: assignment enum mappings, validated deterministic draft/response model, correction-first scoring helpers, narrow RPC payload mapping, durable scoped pending-CAS queue, child transport boundary and explicit conflict/revocation handling.
- `tests/cloud-adapter.cjs`: runnable Node tests with fake transport/SDK and no external dependencies.

Run `node academics/tests/cloud-adapter.cjs`. Tests pin SHA-256 golden question sets for fixed seeds, generate 4,800 Math/English questions across all supported grades and allowed focus/mode combinations, verify question sets rehydrate identically without prior skill state, check assessment correction and narrow normalized response payloads, and model the actual optimistic-concurrency/immutable-session rules. They also test exact retry after a lost response, stale-revision conflict, offline/inactive assignment, explicit conflict resolution, distinct synthetic device scopes, scoped cache clearing on revocation, and permanent-account refusal. These are **mock transport/SDK and content tests, not live Supabase/RLS tests or trustworthy server grading**.

## Determinism and assignment mapping

The cloud engine uses immutable assignment fields, an engine version, and a seeded PRNG. The random part of new seeds is 16 cryptographically sourced bytes encoded as hex. Math seeds contain six nonpersonal single-nibble quantized adaptive weights followed by the random suffix. This freezes the choice recipe at lesson creation rather than depending on mutable learning history on the device resuming it. No raw skill stats are stored in the seed. English uses grade, mode and fixed grade-specific banks; **custom spelling stays device-local**, because the backend deliberately excludes spelling-list transfer. Cloud assignment creation refuses custom spelling mode if the profile contains a custom list. Explicit math focus is respected; unsupported grade/focus is rejected by generation. This scaffold supports untimed assignments only, and fails closed if the server assignment sets a nonzero time limit.

The immutable engine version and seed must not change during a session. Stable question IDs are `q1`, `q2`, and so on; restore regenerates precisely the same ordered questions and answer choices. A changed algorithm/bank requires a **new** version and golden test; retain the old engine for existing sessions. A restart requires a fresh v4 session UUID. Earlier random, unseeded offline preview sessions cannot be automatically rehydrated as cloud drafts. Imported history is immutable and should be shown as a parent summary, not resumed as a deterministic practice session.

`assignmentFromPlan(childId, subject, profile)` returns only allowed assignment insert columns, with SQL enum names, grade/count and 0 duration. `planFromAssignment(row)` maps a row back to learner settings. Disabling or replacing assignment configuration remains a parent-authorized server action (new assignment ID rather than mutating an existing assignment). This scaffold does not send parent mutations.

## Child production wiring checklist — deliberately not connected

1. After real, managed parent authentication and parent-approved one-time pairing, create an entirely **separate anonymous child SDK client** using the verified anonymous child account. Never pass a parent's client/admin token into this adapter, persist a parent token on the child device, place pairing codes in URLs/logs, or include keys/credentials in source. The UI must not simulate a real account. The adapter's SDK wrapper handles only unprivileged child reads and the documented session RPC; it does not call sign-in, redemption or parent pairing RPCs.
2. Once the pairing result and authenticated child UID are independently verified, use their IDs as scope. IDs are not credentials. Supply a storage implementation for the durable pending-write queue and a cache-clearing callback that removes only this pairing's locally retained learner data and raw drawings, not the free-tool keys. A new pairing requires a new adapter instance. The backend remains the authorization authority; client scope checks are defense in depth only.
3. Require authorized assignment/device reads before issuing an online draft. `start` generates a new session UUID/seed, `resume` restores a server row. The caller may start/continue offline only from an already permitted cached assignment and only while policy allows; the scaffold's pure `createDraft` does not itself authorize cloud access. A real UI must advertise local/offline status truthfully and clear cache/session on loss of authorization. An offline device cannot know that it was revoked until it reconnects.
4. Render the deterministic draft's question list and use its answer/check/move/assessment methods. First assessment submission validates every answer before updating any first-attempt flags, then sends one CAS snapshot. Ordinary practice stays correction-first. Preserve the exact seed/engine/question IDs. Use `serialize` to submit only the five documented RPC parameters and four allowed state keys; it validates question identity and response bounds. It omits drawings, profile fields, question/passage text, answer key, custom words, analytics and credentials. Curated English answer strings are normalized but may still contain accidentally typed personal data; keep the privacy notice and safe input UX. No arbitrary discussion prompts or raw handwriting upload. Oversized/invalid answers stay local and are not silently truncated or sent.
5. A pending request is persisted **before** the RPC; a lost response resumes the exact same expected revision and state, not a different snapshot. Queue is namespaced to paired device+child, independent of offline preview and all free apps. Answer changes after a queued write require acknowledgment/reload of that write first (`pending_edit`); real UI must preserve later unsent edits locally and explicitly rebase them after a successful exact retry. This scaffold intentionally does not auto-merge sessions or silently replace pending state. Clear only the acknowledged request on success.
6. SQLSTATE 40001 stops retries for that record with a conflict marker; re-fetch the current authorized row and offer the parent/child-controlled choice to accept it (explicit confirmation) or keep a local draft and deliberately restart/new UUID. Never overwrite server state without a fresh explicit decision; never silently copy answers into a different assignment. The race/retry mock tests cover attempted question retention, fixed engine/seed, nondecreasing attempts, unchanged first-correct and nonregressing corrected flag, matching the latest SQL contract. Child responses/correctness are client-controlled practice data, not authoritative assessment or reward claims.
7. If a write is denied, recheck device mapping and assignment. A revoked/mismatched/expired auth identity disables this adapter, clears its scoped queue and invokes the supplied learner-cache clearing callback; return to pairing. An inactive assignment stops cloud writes without erasing the other child or a local authorized draft. A separate UI must explain that previously downloaded offline data cannot be remotely erased. A transport failure keeps the exact pending write. No logging of responses, identity secrets, tokens or raw error messages.
8. Parent dashboard, actual Auth forms, pairing, secure browser context separation, signed-client initialization, UI transport status handling, cache expiration/clear policy, explicit historical import, export/delete and cross-device live QA remain. The backend migration + real RLS/API tests must run in a disposable project with two synthetic families and multiple children/devices before an invited beta.

### Expected call shape (architecture example; not a runnable login)

```js
// childClient exists only after the real verified anonymous child pairing.
// accountId/childId come from verified child auth + paired mapping, never form input.
const scope = { accountId, childId };
const adapter = BellAcademicsCloud.createChildAdapter({
  transport: BellAcademicsCloud.createSupabaseTransport(childClient),
  scope,
  queue: BellAcademicsCloud.scopedQueue(authorizedChildStorage, scope),
  clearLearnerCache: clearThisPairedChildCache
});
const started = await adapter.start(assignedId, permittedFirstAttemptStats);
// use the returned draft with setAnswer/checkAnswer/moveIndex/submitAssessment
// then await adapter.save(draft), returning the acknowledged draft on "saved"
// retry exact pending data with adapter.retry(assignmentId, sessionId)
// after "conflict", acceptServer(assignmentId, sessionId, true) only by decision
```

No deployment or homepage launch until the production gates are verified. Auth and real cross-device sync remain untested; mock behavior alone is not permission proof. Browser-rendered/device QA also remains outstanding because the available local Chromium binary and Playwright browser installation are absent.
