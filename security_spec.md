# Security Specification — Baba da Chácara Firestore Rules

## 1. Data Invariants
1. Only verified Direção administrators (`admins/{uid}` or verified runtime admin emails `runnerxoficial@gmail.com`, `yurinog0395@gmail.com`) may write to `/clube_publico/{docId}`, `/clube_privado/{docId}`, or `/admins/{uid}`.
2. PII (personal phone numbers, email addresses, detailed payment ledgers) and all club financial data (`/clube_privado/{docId}`, `/financeiro_config/{docId}`, `/financeiro_movimentos/{movId}`, `/participacoes_mensais/{partId}`) are readable and writable only by `isDirecao()` (`allow get/list: if isDirecao()`).
3. Public collections (`/clube_publico/{docId}`, `/presencas/{presencaId}`, `/votos_craque/{votoId}`) allow read access for live match viewing across devices without leaking PII or private club financial numbers; `/clube_publico/main` omits all financial fields unless the President explicitly turns on transparency switches.
4. Community interactive collections (`presencas`, `votos_craque`, `memorial_homenagens`) enforce strict key allowlists (`hasAll`/`hasOnly`), ID regex guards, string length bounds, and enum checks; associates cannot escalate privileges or approve tribute messages directly.
5. Financial cash ledger (`/financeiro_movimentos/{movId}` and `/financeiro_config/{docId}`) strictly requires `isDirecao()` for reads, writes, and full-reset deletions (normal adjustments still use auditable `estornoDe` reversals).
6. Every document ID path variable is validated via `isValidId(id)` on single-document operations.
7. Round voting (`/eleitores_votacao/{token}` and `/votos_selecao/{token}`) keys both voter record and ballot by the private random `token`, requires `isSignedIn()` (including anonymous auth for link voters) with `voterUid == request.auth.uid`, separates voter roles (`capitao`/`presidente` vs `convidado`), enforces `aberta == true` and `request.time <= encerraEmTs`, allows ONLY `create` on `/votos_selecao/{token}` for voters, and denies `update`/`delete`/`list` for anyone other than `isDirecao()`. Round `50` (`rodada_50`) is reserved for "Seleção do Campeonato" within the existing `1..50` rule bounds.
8. Private voting tokens (`eleitoresTokens`), extra voter definitions (`eleitoresExtras`), and annulment audit history (`anulacoesVoto`) are stored exclusively in `/votacao_privada/main` (`allow get/list/create/update/delete: if isDirecao()`), and are NEVER exposed in `/clube_publico/main` (`revelacoesRodada` only persists aggregated round winners).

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
13. Guest (`eleitorTipo: "convidado"`) submitting `goleiroId` or `linhaIds` in `/votos_selecao/{token}`.
14. Non-admin attempting to `list` `/eleitores_votacao` or `/votos_selecao`, or attempting `update`/`delete` on `/votos_selecao/{token}` to change a submitted vote.
15. Voter submitting `/votos_selecao/{token}` after `encerraEmTs` or when `aberta == false`.
16. Non-admin reading or writing `/votacao_privada/main` to enumerate voter tokens.
