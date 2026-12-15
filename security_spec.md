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
17. Non-Direção user (or Direção member not in `DIRETORIA_IDS`) attempting `get`, `list`, `create`, `update`, or `delete` on `/notas_baba/{notaDocId}`.
18. Direção user attempting to write `/notas_baba/{notaDocId}` with mismatched doc ID, out-of-range score (`< 0` or `> 10`), non-integer score, `> 120` keys, or extra shadow fields.
19. Guest (`eleitorTipo: "convidado"`) submitting `notas` on `/votacoes_rodada/{rodadaId}/votos/{votoId}` or `/votos_selecao/{votoId}`.
20. Captain submitting `notas` with `> 40` keys or score outside `0..5` on `/votacoes_rodada/{rodadaId}/votos/{votoId}`.
21. Non-Direção user (visitor, associate, or anonymous voter) attempting `create`, `update`, or `delete` on `/notas_resumo/{anoId}`.
22. Direção user attempting to write `/notas_resumo/{anoId}` with an extra shadow field (anything outside `['ano', 'atualizadoEm', 'medias']`).
23. Direção user attempting to write `/notas_resumo/{anoId}` with `medias.size() > 300`.
24. Direção user attempting to write `/notas_resumo/{anoId}` where `anoId != string(int(ano))` or changing `ano` on update.

## 3. Notas dos Jogadores (Baba 0–10 e Capitães 0–5)
1. `/notas_baba/{notaDocId}` (`notaDocId == "${ano}_${votanteId}"`) is strictly restricted (`get`, `list`, `create`, `update`, `delete`) to `isDirecaoAutorizada()`, requires `votanteId` in `DIRETORIA_IDS`, enforces integer scores `0..10`, caps map size at `120`, and keeps `ano`/`votanteId` immutable on update.
2. `notas_baba` is never written to `/clube_publico/main` or exported in public backups.
3. Optional captain ratings (`notas`, integer `0..5`, max `40` entries) in `/votacoes_rodada/{rodadaId}/votos/{votoId}` and `/votos_selecao/{votoId}` are allowed only for `eleitorTipo in ['capitao', 'presidente']` and strictly forbidden for `convidado`.
4. `/notas_resumo/{anoId}` stores only aggregated averages (`ano`, `atualizadoEm`, `medias` map capped at `300` entries) without voter identities or individual votes; writes/deletes are strictly restricted to `isDirecaoAutorizada()`, and app UI subscribes to `notas_resumo` only for logged-in `associado` or `direcao` (never `visitante`), hiding other official associates' ratings from non-Direção users.
