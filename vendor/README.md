# vendor/

`asafarim-auth-runtime-0.3.1.tgz` is `pnpm pack` of `packages/auth-runtime` from
AliSafari-IT/asafarim-os at commit `84b609b01eb5f6eccb99dcee4874a6db4f9f25bf`
(sha256 `f3b4db929f3e0333061a9805db1a00f8ca163aad34ab9274c2cbebb45169bb03`).

It is a pre-release packed artifact that proves Testora works with the package
before a registry release exists. It is not a release. When the package is published,
`apps/testora/package.json` switches to the registry version and this file is removed.

`asafarim-app-auth-0.2.0.tgz` and `asafarim-smtp-0.1.0.tgz` are `pnpm pack` of `packages/app-auth` and
`packages/smtp` from AliSafari-IT/asafarim-os at commit `a78c6c279507cd1a933dd0864eb84c141d627c10` (the merge of
PR #480, app-auth 0.2.0 with the #475 review fixes; packed from its head `bd69549`, whose `packages/app-auth` and
`packages/smtp` are identical)
(sha256 `3a896dcb5177f5b23f452924a4a7accd194ce150bf091a808098162fadb0fb0b` and
`472f81ce5952da9eb0be17a441239170999ae93d120039b3f3df81033c4072b4`). Testora uses app-auth only with
`TESTORA_AUTH_MODE=app-auth` (qa.testora.cloud). `@asafarim/smtp` is mapped to its tarball by an override in
`pnpm-workspace.yaml`, because app-auth depends on it by name. Same rule: pre-release artifacts, replaced by registry
versions when they exist. If #480 changes before it merges, these are re-packed from its merge commit.

`asafarim-env-banner-0.1.0.tgz` is `pnpm pack` of `packages/env-banner` from AliSafari-IT/asafarim-os at commit
`2777d05e5dc0b41a50f9034df7a255bb0c62a3f4` (PR #487, Knowledge's QA strip)
(sha256 `e56c7aae7c15a072afa79618e81c05b1b802c2443d605f27e818c6b94d726bc2`). The amber "QA copy" strip on
qa.testora.cloud, shown only with `ASAFARIM_ENVIRONMENT=qa` (infra/testora-qa). Same rule: a pre-release artifact,
replaced by the registry version when it exists; re-packed from #487's merge commit if the package changes first.

`asafarim-email-templates-0.1.0.tgz` is `pnpm pack` of `packages/email-templates` from AliSafari-IT/asafarim-os at
commit `e07534fd4f9ca728707250e97d3598d044c04e84` (the merge of PR #512)
(sha256 `2a195100bb7ab5a5d0c240b2a4bec3eca6348a24128aab28370c67868179f061`, byte-identical to the tarball IGS Pharma
vendors). The staff-editable automatic e-mails of ResuMatch (`apps/resumatch/lib/systemEmail`, edited at
`/admin/emails`) and Testora (`apps/testora/src/lib/system-email`, edited at `/settings/emails`).
Same rule: a pre-release artifact, replaced by the registry version when it exists.

`asafarim-gdpr-be-0.1.0.tgz` is `pnpm pack` of AliSafari-IT/asafarim-gdpr-be at commit `6c9be5190f1aeeae8e2f822438a2a53de6c4c3ec`
(sha256 `b479f563321be316bcda2173466b33dcbb980846309f76000c6a7832efe29455`). The privacy notice, cookie policy and cookie consent of
`apps/web` and `apps/edumatch` (`content/gdpr.ts` in each). Same rule: a pre-release artifact, replaced by the registry version when it exists.

`asafarim-app-auth-0.6.0.tgz` and `asafarim-access-control-0.1.0.tgz` are `pnpm pack` of `packages/app-auth` and
`packages/access-control` from the public repository AliSafari-IT/asafarim-packages at commit
`a6b129a1ef652327b4faafe96d55c49563436608` (Apache 2.0, with `LICENSE` and `NOTICE` inside)
(sha256 `2dcf53cdec9d26559bc182990f5b0ac66ecd0d8b1836aa4597fef60f53f506d3` and
`42552b0ba46cff4d31e7c77828be4381be7047ef478ee240586e59c5fcd4d7c3`). ResuMatch's own accounts and approval
(`apps/resumatch/lib/accounts`), used only with `RESUMATCH_AUTH_MODE=app-auth`. Testora stays on 0.2.0. Same rule:
replaced by the registry versions when they exist.

`asafarim-app-dock-0.2.0.tgz` is `pnpm pack` of `packages/app-dock` from the public repository
AliSafari-IT/asafarim-packages at commit `b6056b921557cd080102eb491eb128d05fd4330f` (Apache 2.0, with `LICENSE` and `NOTICE` inside)
(sha256 `927d8416aadc21bf52070aa5237de302ab10e66d150a75382488f9ebbdc53172`). The app dock of `apps/web` (`content/dock.tsx`). Same rule: a pre-release artifact,
replaced by the registry version when it exists.
