# Security Specification — Baba da Chácara Firestore Rules

## 1. Data Invariants
1. Only verified Direção administrators (`admins/{uid}` or verified runtime admin email `runnerxoficial@gmail.com`) may write to `/clube_publico/{docId}`, `/clube_privado/{docId}`, or `/admins/{uid}`.
2. PII (personal phone numbers, email addresses, detailed payment ledgers) lives exclusively in `/clube_privado/{docId}` and is unreadable by non-admin clients.
3. Public collections (`/clube_publico/{docId}`, `/presencas/{presencaId}`, `/votos_craque/{votoId}`, `/participacoes_mensais/{partId}`) allow read access for live match viewing across devices without leaking PII.
4. Community interactive collections (`presencas`, `votos_craque`, `participacoes_mensais`) enforce strict key allowlists (`hasAll`/`hasOnly`), ID regex guards, string length bounds, and enum checks; associates cannot escalate privileges or modify `pago` financial confirmation status directly (only Direção can mark `pago`).
5. Every document ID path variable is validated via `isValidId(id)` on single-document operations.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `/clube_publico/main` (`create`/`update`/`delete`).
2. Authenticated non-admin write to `/clube_publico/main`.
3. Unverified email spoofing admin email (`email_verified: false`) writing to `/clube_publico/main`.
4. Unauthenticated or non-admin read of `/clube_privado/finance`.
5. Non-admin self-promotion writing to `/admins/{uid}`.
6. Oversized document ID (`>128` chars or special characters) in `/presencas/{id}`.
7. Shadow field injection (`isAdmin: true`) in `/presencas/{id}`.
8. Invalid enum value (`resposta: "hacked"`) in `/presencas/{id}`.
9. Associate attempting to self-mark `status: "pago"` in `/participacoes_mensais/{id}`.
10. Oversized `motivoDesistencia` (`>240` chars) in `/participacoes_mensais/{id}`.
11. Shadow field in `/votos_craque/{id}` or invalid `jogoId` characters.
12. Unlisted collection read/write (caught by global catch-all deny rule).
