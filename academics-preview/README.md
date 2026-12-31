# BellStuff Academics — isolated review prototype

**Design preview, not a production service.** Use fictional Demo Fox and Demo Owl only. This is an unhosted branch artifact: download `index.html` and open it in a modern browser. No passwords, email addresses, child data, credentials, backend, remote sync, analytics, or integration with existing BellStuff storage are required. Parent HQ is explicitly a visible demo switch, not a security boundary. All data is stored under the separate browser key `bellstuff_academics_preview_v1`; Reset fictional demo touches that key only. The small sample question banks may repeat items in longer lessons. Browser speech depends on the device's speech synthesis service, and this demo does not request camera or microphone access.

## Review flow

1. Open Learner home and select a demo child.
2. Open Parent HQ demo, choose grade, activity, question count and whether each subject is assigned. Save plan. Existing in-progress sessions keep their original assignments; new sessions use the saved plan.
3. Return to Learner home, start Math, work through Focus or Worksheet mode, write on the optional scratchpad or use counters on a suitable subtraction question, and correct wrong answers before completion.
4. Try English Daily mix, reading, sentence editing, vocabulary or spelling. The sample words can be listened to if the browser provides speech. Study-word reveal is explicitly available.
5. Complete a session and review first-try counts in Parent HQ. Change demo profile, resume a lesson or reload; each demo child's practice remains separate in this browser.

## Production gate — not implemented

- Use managed, verified parent authentication (email OTP and secure session handling), with server-enforced authorization for every family resource. Never reuse the old browser-only parent PIN as authentication.
- For a child's device, use revocable device pairing scoped to exactly one child. Never persist a parent admin token on a child device. Pairing, revocation and recovery must be verified on the backend.
- Sync assignments, practice progress, and completed session history by family and child; ensure idempotent completion and conflict-safe resume across devices. Keep original free tools and browser keys intact. Any migration is opt-in, with preview, safe backup, explicit child mapping and rollback. Export/delete controls belong to the authorized parent.
- No real child data or production trial until tested using two synthetic families: cross-family and cross-child reads/writes denied on the backend, revoked child sessions rejected, and same-child practice resumes across separate devices. Test account recovery, session expiry, sign-out, offline/error handling, accessibility, and data migration/restore. Validate privacy and parental consent obligations before public signup.
- Keep production landing pages, repositories, hosting and free Math/English/ASL/Chore Quest available. Do not merge/point Pages at this preview branch or publish an announcement until secure authentication and sync are live and the destination is verified.

## Launch copy draft (not for the preview)

> Introducing BellStuff Academics: one place for your family’s learning. Parents set up each child’s practice and review progress; children can sign in, pick up Math and English on another device, and get straight to learning. Prefer free practice without an account? Our original Math, English, ASL and Chore Quest tools remain available to everyone.

Publish the homepage notice only after actual login, sync, backend access protections, and the live Academics destination have been verified.
