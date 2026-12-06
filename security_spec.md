# Security Specification — Baba da Chácara Firestore Rules

## 1. Data Invariants
1. Only verified Direção administrators (`admins/{uid}` or verified runtime admin email `runnerxoficial@gmail.com`) may write to `/clube_publico/{docId}`, `/clube_privado/{docId}`, or `/admins/{uid}`.
2. PII (personal phone numbers, email addresses, detailed payment ledgers) lives exclusively in `/clube_privado/{docId}` and is unreadable by non-admin clients.
3. Public collections (`/clube_publico/{docId}`, `/presencas/{presencaId}`, `/votos_craque/{votoId}`, `/participacoes_mensais/{partId}`) allow read access for live match viewing across devices without leaking PII.
4. Community interactive collections (`presencas`, `votos_craque`, `participacoes_mensais`, `memorial_homenagens`) enforce strict key allowlists (`hasAll`/`hasOnly`), ID regex guards, string length bounds, and enum checks; associates cannot escalate privileges, self-mark `pago`, or approve tribute messages directly.
5. Financial cash ledger (`/financeiro_movimentos/{movId}` and `/financeiro_config/{docId}`) allows signed-in reads and strictly requires `isDirecao()` for writes; deletions are permanently denied (`allow delete: if false`) so reversals remain auditable via `estornoDe`.
6. Every document ID path variable is validated via `isValidId(id)` on single-document operations.
7. Round voting (`/eleitores_votacao/{eleitorDocId}` and `/votos_selecao/{votoId}`) separates voter roles: only `capitao` and `presidente` ballots may include `goleiroId`/`linhaIds`/`linhaEscalacao`; `convidado` ballots must contain only `melhorJogadorId` (no `goleiroId`/`linhaIds`), are limited to players who participated on that round, are blocked after `encerraEmTs` or `aberta == false`, and individual votes are readable only by `isDirecao()`.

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
10. Non-admin attempting to write/delete `/financeiro_movimentos/{id}` or delete audit entries.
11. Associate attempting to create a pre-approved tribute (`status: "aprovado"`) in `/memorial_homenagens/{id}`.
12. Unlisted collection read/write (caught by global catch-all deny rule).
13. Guest (`eleitorTipo: "convidado"`) submitting `goleiroId` or `linhaIds` in `/votos_selecao/{votoId}`.
14. Non-admin attempting to read `/eleitores_votacao/{id}` (token scraping) or `/votos_selecao/{votoId}`.
15. Voter submitting `/votos_selecao/{votoId}` after `encerraEmTs` or when `aberta == false`.
